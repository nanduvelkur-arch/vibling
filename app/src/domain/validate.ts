import { addDays, isPlainDate } from './dates';
import { emptyMoney, normalizeMoney } from './cashflow';
import type { AppData, Cadence, CadenceUnit, ItemStatus, ItemType, PaymentItem, PlainDate, Preferences, Workspace } from './types';

/**
 * Defensive loading. Everything read from localStorage or an imported file is
 * untrusted: it may be from an older version, hand-edited, or truncated. Each
 * field is checked and replaced with a sensible default rather than letting a
 * bad value crash the app later.
 */

export const DEFAULT_PREFS: Preferences = {
  kpis: { due7: true, monthly: true, trials: true, saved: true },
  defaultFilter: 'all',
  defaultCalendarView: 'month',
  dateFormat: 'short',
  density: 'comfortable',
  theme: 'system',
  weekStartsOn: 0,
  warnDays: 3,
  defaultReminders: [1, 0],
  reminderHour: 9,
  showComingUp: true,
  browserNotifications: false,
};

export const DEFAULT_WORKSPACE: Workspace = { displayName: '', plan: 'free', role: 'owner', defaultCurrency: 'USD' };

export function emptyData(): AppData {
  return { version: 1, items: [], prefs: structuredClone(DEFAULT_PREFS), workspace: { ...DEFAULT_WORKSPACE }, seeded: false, notified: [], money: emptyMoney() };
}

const TYPES: ItemType[] = ['trial', 'subscription', 'bill'];
const UNITS: CadenceUnit[] = ['once', 'week', 'month', 'year'];
const STATUSES: ItemStatus[] = ['active', 'cancelled', 'paid'];

const str = (v: unknown, max: number, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
const date = (v: unknown): PlainDate | undefined => (isPlainDate(v) ? v : undefined);
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeCadence(v: unknown): Cadence {
  const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { unit: pick(c.unit, UNITS, 'month'), every: int(c.every, 1, 120, 1) };
}

export function normalizeReminders(v: unknown): number[] {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;|\s]+/) : [];
  return [...new Set(arr.map(x => int(x, 0, 60, -1)).filter(n => n >= 0))].sort((a, b) => b - a).slice(0, 6);
}

/** Turn anything item-shaped into a valid PaymentItem, or null if it's unusable (no title or no date). */
export function normalizeItem(raw: unknown, today: PlainDate): PaymentItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title, 80).trim();
  if (!title) return null;
  const type = pick(r.type, TYPES, 'subscription');
  const trialEndsAt = type === 'trial' ? date(r.trialEndsAt) ?? date(r.dueDate) : undefined;
  const dueDate = date(r.dueDate) ?? trialEndsAt ?? date(r.startDate);
  if (!dueDate) return null;
  const now = new Date().toISOString();
  const status = pick(r.status, STATUSES, 'active');
  const item: PaymentItem = {
    id: str(r.id, 64).trim() || newId(),
    type,
    title,
    category: str(r.category, 40).trim(),
    amount: int(r.amount, 0, 1e11, 0),
    currency: /^[A-Z]{3}$/.test(String(r.currency)) ? String(r.currency) : 'USD',
    cadence: normalizeCadence(r.cadence),
    startDate: date(r.startDate) ?? today,
    dueDate,
    status,
    reminderOffsets: r.reminderOffsets === undefined ? [...DEFAULT_PREFS.defaultReminders] : normalizeReminders(r.reminderOffsets),
    autoRenew: typeof r.autoRenew === 'boolean' ? r.autoRenew : type !== 'bill',
    notes: str(r.notes, 1000),
    savedMonthlyAmount: int(r.savedMonthlyAmount, 0, 1e11, 0),
    createdAt: str(r.createdAt, 40) || now,
    updatedAt: str(r.updatedAt, 40) || now,
  };
  if (type === 'trial') {
    item.trialEndsAt = trialEndsAt!;
    const cb = date(r.cancelByDate);
    item.cancelByDate = cb && cb < trialEndsAt! ? cb : addDays(trialEndsAt!, -1);
    item.autoRenew = true; // trials always convert on their own: that's the whole risk
  }
  const url = str(r.url, 500).trim();
  if (/^https?:\/\/\S+$/i.test(url)) item.url = url;
  const pt = date(r.paidThrough); if (pt) item.paidThrough = pt;
  const ca = date(r.cancelledAt); if (ca && status === 'cancelled') item.cancelledAt = ca;
  const pa = date(r.paidAt); if (pa && status === 'paid') item.paidAt = pa;
  if (status === 'cancelled' && !item.cancelledAt) item.cancelledAt = today;
  if (r.sample === true) item.sample = true;
  return item;
}

export function normalizePrefs(v: unknown): Preferences {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const k = (p.kpis && typeof p.kpis === 'object' ? p.kpis : {}) as Record<string, unknown>;
  const d = DEFAULT_PREFS;
  return {
    kpis: { due7: k.due7 !== false, monthly: k.monthly !== false, trials: k.trials !== false, saved: k.saved !== false },
    defaultFilter: pick(p.defaultFilter, ['all', 'trial', 'subscription', 'bill', 'done'] as const, d.defaultFilter),
    defaultCalendarView: pick(p.defaultCalendarView, ['month', 'agenda'] as const, d.defaultCalendarView),
    dateFormat: pick(p.dateFormat, ['short', 'day-first', 'iso'] as const, d.dateFormat),
    density: pick(p.density, ['comfortable', 'compact'] as const, d.density),
    theme: pick(p.theme, ['system', 'light', 'dark'] as const, d.theme),
    weekStartsOn: p.weekStartsOn === 1 ? 1 : 0,
    warnDays: int(p.warnDays, 0, 30, d.warnDays),
    defaultReminders: p.defaultReminders === undefined ? [...d.defaultReminders] : normalizeReminders(p.defaultReminders),
    reminderHour: int(p.reminderHour, 0, 23, d.reminderHour),
    showComingUp: p.showComingUp !== false,
    browserNotifications: p.browserNotifications === true,
  };
}

export function normalizeWorkspace(v: unknown): Workspace {
  const w = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    displayName: str(w.displayName, 40).trim() || DEFAULT_WORKSPACE.displayName,
    plan: pick(w.plan, ['free', 'personal', 'family'] as const, 'free'),
    role: pick(w.role, ['owner', 'member'] as const, 'owner'),
    defaultCurrency: /^[A-Z]{3}$/.test(String(w.defaultCurrency)) ? String(w.defaultCurrency) : 'USD',
  };
}

/** Load the whole app state from parsed JSON (or anything else), keeping every valid item. */
export function normalizeData(raw: unknown, today: PlainDate): AppData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const items = (Array.isArray(r.items) ? r.items : [])
    .map(x => normalizeItem(x, today))
    .filter((x): x is PaymentItem => !!x && !seen.has(x.id) && !!seen.add(x.id))
    .slice(0, 2000);
  return {
    version: 1,
    items,
    prefs: normalizePrefs(r.prefs),
    workspace: normalizeWorkspace(r.workspace),
    seeded: r.seeded === true,
    notified: Array.isArray(r.notified) ? r.notified.filter((x): x is string => typeof x === 'string').slice(-500) : [],
    money: normalizeMoney(r.money),
  };
}
