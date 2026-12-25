import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { addDays, compare, isPlainDate, todayLocal } from '../domain/dates';
import { monthlyEquivalent, nextDue } from '../domain/recurrence';
import { LEGACY_KEY, fromLegacy } from '../domain/legacy';
import { sampleItems } from '../domain/sample';
import { notify } from './device';
import { celebrate } from './celebrate';
import type { Money } from '../domain/cashflow';
import { normalizeMoney } from '../domain/cashflow';
import type { AppData, Category, PaymentItem, PlainDate, Preferences, Profile, Rule, Workspace } from '../domain/types';
import { applyRule } from '../domain/rules';
import { emptyData, normalizeData } from '../domain/validate';

/**
 * App state: one reducer over a single serialisable `AppData` object, saved to
 * localStorage after every change. Keeping everything in one plain object makes
 * persistence, export/import, undo and cross-tab sync each a few lines.
 */

export const STORAGE_KEY = 'vibling.next.v1';
/** The profile is also kept under its own key, so other parts of the site (and a future sync) can read it alone. */
export const PROFILE_KEY = 'vibling_user_profile';

export type Action =
  | { type: 'add'; item: PaymentItem }
  | { type: 'update'; item: PaymentItem }
  | { type: 'delete'; id: string }
  | { type: 'cancel'; id: string; today: PlainDate }
  | { type: 'reactivate'; id: string }
  | { type: 'markPaid'; id: string; today: PlainDate }
  | { type: 'keepTrial'; id: string }
  | { type: 'loadSample'; today: PlainDate }
  | { type: 'removeSample' }
  | { type: 'clearAll' }
  | { type: 'import'; items: PaymentItem[]; mode: 'merge' | 'replace' }
  | { type: 'prefs'; prefs: Partial<Preferences> }
  | { type: 'money'; money: Money }
  | { type: 'workspace'; workspace: Partial<Workspace> }
  | { type: 'notified'; keys: string[] }
  | { type: 'replaceAll'; data: AppData }
  | { type: 'patch'; id: string; patch: Partial<PaymentItem> }
  | { type: 'profile'; profile: Profile | null; onboarded?: boolean }
  | { type: 'categories'; categories: Category[] }
  | { type: 'rules'; rules: Rule[] }
  | { type: 'applyRules' };

const stamp = <T extends PaymentItem>(i: T): T => ({ ...i, updatedAt: new Date().toISOString() });

function mapItem(s: AppData, id: string, f: (i: PaymentItem) => PaymentItem): AppData {
  return { ...s, items: s.items.map(i => (i.id === id ? stamp(f(i)) : i)) };
}

export function reducer(s: AppData, a: Action): AppData {
  switch (a.type) {
    case 'add': return { ...s, items: [...s.items, applyRule(a.item, s.rules, true)] };
    case 'patch': return mapItem(s, a.id, i => {
      const out = { ...i, ...a.patch };
      for (const k of Object.keys(a.patch) as (keyof PaymentItem)[]) if (a.patch[k] === undefined) delete out[k];
      return out;
    });
    case 'profile': {
      const p = a.profile;
      const name = p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '';
      return { ...s, profile: p, onboarded: a.onboarded ?? s.onboarded, workspace: p ? { ...s.workspace, displayName: name.slice(0, 40) || s.workspace.displayName } : s.workspace };
    }
    case 'categories': return { ...s, categories: a.categories };
    case 'rules': return { ...s, rules: a.rules };
    case 'applyRules': return { ...s, items: s.items.map(i => { const n = applyRule(i, s.rules); return n === i ? i : stamp(n); }) };
    case 'update': return mapItem(s, a.item.id, () => a.item);
    case 'delete': return { ...s, items: s.items.filter(i => i.id !== a.id) };
    case 'cancel':
      // Lock in the monthly amount at cancellation, so later price edits don't
      // rewrite history. A trial's saving is the price it would have converted to.
      return mapItem(s, a.id, i => ({ ...i, status: 'cancelled', cancelledAt: a.today, savedMonthlyAmount: monthlyEquivalent(i.amount, i.cadence) }));
    case 'reactivate':
      return mapItem(s, a.id, ({ cancelledAt: _c, paidAt: _p, ...i }) => ({ ...i, status: 'active', savedMonthlyAmount: 0 }));
    case 'markPaid':
      return mapItem(s, a.id, i => {
        if (i.cadence.unit === 'once') return { ...i, status: 'paid', paidAt: a.today };
        // Recurring: record this charge as paid; the next due date moves to the one after it.
        const due = nextDue(i, a.today);
        return due ? { ...i, paidThrough: due } : i;
      });
    case 'keepTrial':
      // A trial that converted becomes an ordinary subscription anchored on its first charge.
      return mapItem(s, a.id, ({ trialEndsAt, cancelByDate: _c, ...i }) => ({ ...i, type: 'subscription', dueDate: trialEndsAt ?? i.dueDate }));
    case 'loadSample':
      return { ...s, seeded: true, items: [...s.items.filter(i => !i.sample), ...sampleItems(a.today)] };
    case 'removeSample': return { ...s, seeded: true, items: s.items.filter(i => !i.sample) };
    case 'clearAll': return { ...s, seeded: true, items: [], notified: [] };
    case 'import': {
      if (a.mode === 'replace') return { ...s, items: a.items };
      const byId = new Map(s.items.map(i => [i.id, i]));
      for (const i of a.items) byId.set(i.id, i); // same id = update in place, so re-importing never duplicates
      return { ...s, items: [...byId.values()] };
    }
    case 'prefs': return { ...s, prefs: { ...s.prefs, ...a.prefs } };
    case 'money': return { ...s, money: a.money };
    case 'workspace': return { ...s, workspace: { ...s.workspace, ...a.workspace } };
    case 'notified': return { ...s, notified: [...s.notified, ...a.keys].slice(-500) };
    case 'replaceAll': return a.data;
  }
}

/** "Today", re-read every minute so the app rolls over at local midnight. `?today=2026-12-30` pins it for demos and tests. */
function useToday(): PlainDate {
  const pinned = new URLSearchParams(location.search).get('today');
  const fixed = isPlainDate(pinned) ? pinned : null;
  const [today, setToday] = useState<PlainDate>(() => fixed ?? todayLocal());
  useEffect(() => {
    if (fixed) return;
    const t = setInterval(() => setToday(prev => { const now = todayLocal(); return now === prev ? prev : now; }), 60_000);
    return () => clearInterval(t);
  }, [fixed]);
  return today;
}

/** The classic site's Cash flow numbers, unless they were its examples. */
function legacyMoney(): Money {
  try {
    const v = JSON.parse(localStorage.getItem('trialTracker.v1.money') || 'null');
    if (v && typeof v === 'object' && !v.isSample) return normalizeMoney(v);
  } catch { /* nothing usable */ }
  return normalizeMoney(null);
}

function load(today: PlainDate): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const d = normalizeData(parsed, today);
      // Example items were added automatically on first visits before; take them out once.
      // (Examples loaded on purpose later stay: this runs only for data saved before the change.)
      if (!parsed?.examplesCleared) d.items = d.items.filter(i => !i.sample);
      // Cash flow arrived after some people had saved data: bring over the classic site's numbers once.
      if (parsed?.money === undefined) d.money = legacyMoney();
      return d;
    }
  } catch { /* corrupt or blocked storage: start fresh rather than crash */ }
  const d = { ...emptyData(), money: legacyMoney() };
  // First visit after the classic site: bring its list over (it stays untouched at /classic/).
  try {
    const legacy = fromLegacy(JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null'), today);
    if (legacy.length) return { ...d, seeded: true, items: legacy };
  } catch { /* nothing usable to carry over */ }
  // First visit: start with an empty list. "Show sample data" (empty state, Help, Admin) loads examples on request.
  return { ...d, seeded: true };
}

interface Store {
  data: AppData;
  today: PlainDate;
  dispatch: (a: Action) => void;
  /** Dispatch and offer an Undo in a toast. */
  act: (a: Action, message: string) => void;
  toasts: Toast[];
  toast: (message: string, undo?: () => void) => void;
  dismissToast: (id: number) => void;
  storageOk: boolean;
}

export interface Toast { id: number; message: string; undo?: () => void }

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const today = useToday();
  const [data, dispatch] = useReducer(reducer, today, load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [storageOk, setStorageOk] = useState(true);
  const fromOtherTab = useRef(false);

  // Persist after every change (skipping changes that just arrived from another tab).
  useEffect(() => {
    if (fromOtherTab.current) { fromOtherTab.current = false; return; }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, examplesCleared: true }));
      if (data.profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(data.profile)); else localStorage.removeItem(PROFILE_KEY);
      setStorageOk(true);
    } catch { setStorageOk(false); }
  }, [data]);

  // Keep several open tabs in step.
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try { fromOtherTab.current = true; dispatch({ type: 'replaceAll', data: normalizeData(JSON.parse(e.newValue), today) }); } catch { /* ignore */ }
    };
    addEventListener('storage', on);
    return () => removeEventListener('storage', on);
  }, [today]);

  // Theme + density live on <html> so CSS tokens switch everywhere at once.
  useEffect(() => {
    const el = document.documentElement;
    if (data.prefs.theme === 'system') delete el.dataset.theme; else el.dataset.theme = data.prefs.theme;
    el.dataset.density = data.prefs.density;
  }, [data.prefs.theme, data.prefs.density]);

  const nextId = useRef(1);
  const dismissToast = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);
  const toast = useCallback((message: string, undo?: () => void) => {
    const id = nextId.current++;
    setToasts(t => [...t.slice(-2), { id, message, undo }]);
    setTimeout(() => dismissToast(id), undo ? 6000 : 3500);
  }, [dismissToast]);

  const dataRef = useRef(data);
  dataRef.current = data;
  const act = useCallback((a: Action, message: string) => {
    const before = dataRef.current;
    dispatch(a);
    const undo = () => dispatch({ type: 'replaceAll', data: before });
    // Cancelling something is the win Vibling exists for: celebrate it (with its own Undo) instead of a plain toast.
    if (a.type === 'cancel') celebrate(a.id, undo);
    else toast(message, undo);
  }, [toast]);

  const value = useMemo(() => ({ data, today, dispatch, act, toasts, toast, dismissToast, storageOk }), [data, today, act, toasts, toast, dismissToast, storageOk]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Items in the current view: everything, or (household mode, My view) only items that aren't shared. */
export function useViewItems(): PaymentItem[] {
  const { data } = useStore();
  const partner = data.profile?.household === 'partner';
  const view = data.prefs.householdView;
  return useMemo(() => (partner && view === 'mine' ? data.items.filter(i => !i.shared) : data.items), [data.items, partner, view]);
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/**
 * Browser notifications for reminders, while Vibling is open in a tab.
 * For each upcoming key date and each reminder offset, fire once on the reminder
 * day at or after the reminder hour. Calendar-file alarms are the reliable way to
 * be reminded when the app is closed; this is a bonus.
 */
export function useReminderNotifications() {
  const { data, today, dispatch } = useStore();
  useEffect(() => {
    if (!data.prefs.browserNotifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const check = () => {
      if (new Date().getHours() < data.prefs.reminderHour) return;
      const fired: string[] = [];
      for (const item of data.items) {
        if (item.status !== 'active') continue;
        const isTrial = item.type === 'trial' && item.trialEndsAt && compare(today, item.trialEndsAt) < 0;
        const key = isTrial ? (item.cancelByDate ?? addDays(item.trialEndsAt!, -1)) : nextDue(item, today);
        if (!key) continue;
        for (const off of item.reminderOffsets) {
          const id = `${item.id}:${key}:${off}`;
          if (addDays(key, -off) !== today || data.notified.includes(id)) continue;
          const when = off === 0 ? 'today' : off === 1 ? 'tomorrow' : `in ${off} days`;
          void notify(isTrial ? `Cancel ${item.title} ${when}` : `${item.title} is due ${when}`, {
            body: isTrial ? 'Last day to cancel before the free trial turns into a paid plan.' : 'Open Vibling to see the details.',
            tag: id,
          });
          fired.push(id);
        }
      }
      if (fired.length) dispatch({ type: 'notified', keys: fired });
    };
    check();
    const t = setInterval(check, 5 * 60_000);
    return () => clearInterval(t);
  }, [data.items, data.notified, data.prefs.browserNotifications, data.prefs.reminderHour, today, dispatch]);
}
