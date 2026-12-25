import { useEffect, useMemo, useRef, useState } from 'react';
import { diffDays } from '../domain/dates';
import { formatMoney, parseMoney, toInput } from '../domain/money';
import { cadenceLabel, monthlyEquivalent } from '../domain/recurrence';
import { allCategories, reviewQueue } from '../domain/rules';
import { keyDateOf } from '../domain/selectors';
import type { PaymentItem, Split } from '../domain/types';
import { useStore } from '../state/store';
import { Amount } from './Amount';
import { Dialog, useFmt } from './common';
import { I } from './icons';
import { Monogram } from './Monogram';

/**
 * Quick review: step through upcoming charges one at a time. Keep & categorize, split one charge across
 * categories, mark tax-deductible, mark shared, or flag to cancel. Keys: Enter/K keep, S split, T tax, F flag,
 * H shared, 1–9 pick a category, ← back, → skip.
 */
interface Draft { category: string; splits: Split[] | null; tax: boolean; flag: boolean; shared: boolean }
const draftOf = (i: PaymentItem): Draft => ({ category: i.category, splits: i.splits ? i.splits.map(s => ({ ...s })) : null, tax: !!i.taxDeductible, flag: !!i.flagged, shared: !!i.shared });

export function ReviewDialog({ onClose, onRules }: { onClose: () => void; onRules: () => void }) {
  const { data, today, dispatch } = useStore();
  const fmt = useFmt();
  const partner = data.profile?.household === 'partner';
  // Snapshot the queue when opened, so items don't jump around while you work through them.
  const [ids] = useState(() => reviewQueue(data.items, today).map(i => i.id));
  const [at, setAt] = useState(0);
  const [stats, setStats] = useState({ kept: 0, flagged: 0, tax: 0, split: 0, flaggedCents: 0 });
  const item = data.items.find(i => i.id === ids[at]);
  const [draft, setDraft] = useState<Draft | null>(() => (item ? draftOf(item) : null));
  const cats = useMemo(() => allCategories(data.categories, data.items).slice(0, 9), [data.categories, data.items]);
  const go = (n: number) => { const next = data.items.find(i => i.id === ids[n]); setAt(n); setDraft(next ? draftOf(next) : null); };

  const splitTotal = draft?.splits?.reduce((s, x) => s + x.amount, 0) ?? 0;
  const splitOk = !draft?.splits || (draft.splits.length > 1 && draft.splits.every(s => s.category.trim() && s.amount > 0) && splitTotal === item?.amount);
  const keep = () => {
    if (!item || !draft || !splitOk) return;
    const key = keyDateOf(item, today) ?? undefined;
    const splits = draft.splits?.map(s => ({ category: s.category.trim(), amount: s.amount }));
    dispatch({ type: 'patch', id: item.id, patch: {
      category: splits ? splits[0]!.category : draft.category.trim(), splits, taxDeductible: draft.tax || undefined,
      flagged: draft.flag || undefined, shared: partner ? draft.shared || undefined : item.shared, reviewedFor: key,
    } });
    setStats(s => ({ kept: s.kept + 1, flagged: s.flagged + (draft.flag ? 1 : 0), tax: s.tax + (draft.tax ? 1 : 0), split: s.split + (splits ? 1 : 0),
      flaggedCents: s.flaggedCents + (draft.flag ? monthlyEquivalent(item.amount, item.cadence) : 0) }));
    go(at + 1);
  };
  const toggleSplit = () => {
    if (!item || !draft) return;
    if (draft.splits) { setDraft({ ...draft, splits: null }); return; }
    const half = Math.round(item.amount / 2);
    setDraft({ ...draft, splits: [{ category: draft.category || cats[0] || 'Groceries', amount: half }, { category: '', amount: item.amount - half }] });
  };
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); keep(); return; }
    if (typing || !draft) return;
    const k = e.key.toLowerCase();
    const n = Number(e.key);
    if (k === 'k') keep();
    else if (k === 's') toggleSplit();
    else if (k === 't') set({ tax: !draft.tax });
    else if (k === 'f') set({ flag: !draft.flag });
    else if (k === 'h' && partner) set({ shared: !draft.shared });
    else if (e.key === 'ArrowRight' || k === 'l') go(Math.min(ids.length, at + 1));
    else if ((e.key === 'ArrowLeft' || k === 'j') && at > 0) go(at - 1);
    else if (n >= 1 && n <= cats.length && !draft.splits) set({ category: cats[n - 1]! });
    else return;
    e.preventDefault();
  };

  // Listen on the window, so the keys keep working after clicking a button in the footer.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  // The card is replaced on each step: keep focus inside the dialog (on the card, or Done at the end).
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>('.dialog [data-autofocus]')?.focus();
  }, [at]);

  if (!ids.length) return (
    <Dialog title="Review charges" onClose={onClose} footer={<><span className="grow" /><button type="button" className="btn btn-primary" data-autofocus onClick={onClose}>Done</button></>}>
      <div className="rv-empty"><div className="onb-check" aria-hidden="true"><I.Check /></div><h3>All caught up</h3><p className="muted">Nothing new to review. Charges come back here when their next date rolls round.</p></div>
    </Dialog>
  );

  if (!item || !draft) return (
    <Dialog title="Review done" onClose={onClose} footer={<><button type="button" className="btn" onClick={() => { onClose(); onRules(); }}><I.Wand />Categories & rules</button><span className="grow" />
      <button type="button" className="btn btn-primary" data-autofocus onClick={onClose}>Done</button></>}>
      <div className="rv-empty">
        <div className="onb-check" aria-hidden="true"><I.Check /></div>
        <h3>All caught up</h3>
        <dl className="adv-rows rv-sum">
          <div><dt>Reviewed</dt><dd className="tnum">{stats.kept} of {ids.length}</dd></div>
          {stats.split > 0 && <div><dt>Split across categories</dt><dd className="tnum">{stats.split}</dd></div>}
          {stats.tax > 0 && <div><dt>Marked tax-deductible</dt><dd className="tnum">{stats.tax}</dd></div>}
          {stats.flagged > 0 && <div><dt>Flagged to cancel</dt><dd className="tnum pos">{stats.flagged} · {formatMoney(stats.flaggedCents, data.workspace.defaultCurrency)}/mo</dd></div>}
        </dl>
        {stats.flagged > 0 && <p className="muted">Flagged items show a red flag in your list. Cancel them, then tap “I cancelled this” to count the savings.</p>}
      </div>
    </Dialog>
  );

  const key = keyDateOf(item, today);
  const trial = item.type === 'trial' && item.trialEndsAt && item.trialEndsAt > today;
  const days = key ? diffDays(today, key) : null;
  return (
    <Dialog title="Review charges" subtitle={<span className="tnum">{at + 1} of {ids.length}</span>} onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" disabled={at === 0} onClick={() => go(at - 1)} title="Back (←)"><I.Left />Back</button>
        <span className="grow" />
        <button type="button" className="btn btn-ghost" onClick={() => go(at + 1)} title="Skip (→)">Skip</button>
        <button type="button" className="btn btn-primary" disabled={!splitOk} onClick={keep} title="Keep and go to the next one (Enter)"><I.Check />{draft.flag ? 'Flag & next' : 'Keep & next'}<span className="kbd">↵</span></button>
      </>}>
      <div className="review">
        <div className="rv-progress" aria-hidden="true"><i style={{ width: `${(at / ids.length) * 100}%` }} /></div>
        <div className={`rv-card${draft.flag ? ' flagged' : ''}`} tabIndex={-1} data-autofocus>
          <Monogram name={item.title} size={48} />
          <div className="rv-main">
            <h3>{item.title}</h3>
            <p className="muted">{cadenceLabel(item.cadence)}{key && <> · {trial ? 'cancel by' : 'next charge'} <b className="tnum">{fmt.date(key, { weekday: true })}</b> {days !== null && days >= 0 && <span className="tnum">({days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`})</span>}</>}</p>
          </div>
          <div className="rv-amt"><Amount cents={item.amount} currency={item.currency} /></div>
        </div>

        {!draft.splits ? (
          <div className="field">
            <span>Category</span>
            <div className="rv-cats">
              {cats.map((c, i) => <button key={c} type="button" className={`chip chip-btn${draft.category.toLowerCase() === c.toLowerCase() ? ' on' : ''}`} onClick={() => set({ category: c })}><kbd>{i + 1}</kbd>{c}</button>)}
              <input className="input rv-newcat" list="rv-cats" placeholder={cats.length ? 'Other…' : 'e.g. Entertainment'} value={cats.some(c => c.toLowerCase() === draft.category.toLowerCase()) ? '' : draft.category} maxLength={40}
                onChange={e => set({ category: e.target.value })} aria-label="Type a category" />
            </div>
          </div>
        ) : (
          <div className="field rv-split">
            <span>Split {formatMoney(item.amount, item.currency)} across categories</span>
            {draft.splits.map((s, i) => (
              <div key={i} className="rv-split-row">
                <input className="input" list="rv-cats" placeholder="Category" value={s.category} maxLength={40} autoFocus={i === 1}
                  onChange={e => set({ splits: draft.splits!.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)) })} aria-label={`Split ${i + 1} category`} />
                <input className="input tnum" inputMode="decimal" defaultValue={toInput(s.amount, item.currency)} aria-label={`Split ${i + 1} amount`}
                  onChange={e => { const c = parseMoney(e.target.value, item.currency); set({ splits: draft.splits!.map((x, j) => (j === i ? { ...x, amount: c ?? 0 } : x)) }); }} />
                {draft.splits!.length > 2 && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove this split" onClick={() => set({ splits: draft.splits!.filter((_, j) => j !== i) })}><I.X /></button>}
              </div>
            ))}
            <div className="rv-split-foot">
              {draft.splits.length < 6 && <button type="button" className="linklike" onClick={() => set({ splits: [...draft.splits!, { category: '', amount: Math.max(0, item.amount - splitTotal) }] })}>+ Add a category</button>}
              <span className={`tnum ${splitTotal === item.amount ? 'muted' : 'err'}`}>{splitTotal === item.amount ? 'Adds up' : `${splitTotal < item.amount ? 'Left to split' : 'Over by'} ${formatMoney(Math.abs(item.amount - splitTotal), item.currency)}`}</span>
            </div>
          </div>
        )}
        <datalist id="rv-cats">{allCategories(data.categories, data.items).map(c => <option key={c} value={c} />)}</datalist>

        <div className="rv-toggles" role="group" aria-label="Mark this charge">
          <button type="button" className={`rv-tog${draft.splits ? ' on' : ''}`} aria-pressed={!!draft.splits} onClick={toggleSplit}><I.Split />Split<kbd>S</kbd></button>
          <button type="button" className={`rv-tog${draft.tax ? ' on' : ''}`} aria-pressed={draft.tax} onClick={() => set({ tax: !draft.tax })}><I.Receipt />Tax-deductible<kbd>T</kbd></button>
          {partner && <button type="button" className={`rv-tog${draft.shared ? ' on' : ''}`} aria-pressed={draft.shared} onClick={() => set({ shared: !draft.shared })}><I.Users />Shared<kbd>H</kbd></button>}
          <button type="button" className={`rv-tog danger${draft.flag ? ' on' : ''}`} aria-pressed={draft.flag} onClick={() => set({ flag: !draft.flag })}><I.Flag />Flag to cancel<kbd>F</kbd></button>
        </div>
        <p className="rv-keys muted" aria-hidden="true"><kbd>↵</kbd> keep · <kbd>←</kbd><kbd>→</kbd> back / skip · <kbd>Esc</kbd> stop</p>
        {item.notes && <p className="muted rv-notes">{item.notes}</p>}
      </div>
    </Dialog>
  );
}
