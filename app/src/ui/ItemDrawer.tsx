import { useMemo, useState } from 'react';
import { addDays, addMonths, compare, isPlainDate } from '../domain/dates';
import { LOAN_TYPES, dollarsIn, newMoneyId, rateIn, type LoanType } from '../domain/cashflow';
import type { Service } from '../domain/services';
import { CURRENCIES, formatMoney, parseMoney, toInput } from '../domain/money';
import { CADENCE_PRESETS, cadenceLabel, firstChargeFrom, monthlyEquivalent } from '../domain/recurrence';
import { phaseOf } from '../domain/selectors';
import type { Cadence, CadenceUnit, ItemType, PaymentItem, PlainDate } from '../domain/types';
import { newId } from '../domain/validate';
import { useStore } from '../state/store';
import { Drawer, Seg, Switch, useFmt } from './common';
import { I } from './icons';
import { Monogram } from './Monogram';

const CATEGORIES = ['Streaming', 'Music', 'Software', 'Design', 'Education', 'News', 'Gaming', 'Health', 'Utilities', 'Phone & internet', 'Insurance', 'Rent', 'Loans', 'Shopping', 'Other'];
const REMINDER_CHOICES = [7, 3, 2, 1, 0];
/** One-tap trial lengths: most free trials are one of these. */
const TRIAL_LENGTHS: [string, (start: PlainDate) => PlainDate][] = [
  ['7 days', d => addDays(d, 7)], ['14 days', d => addDays(d, 14)], ['30 days', d => addDays(d, 30)], ['1 month', d => addMonths(d, 1)], ['1 year', d => addMonths(d, 12)],
];
export const reminderLabel = (d: number) => (d === 0 ? 'Morning of' : d === 1 ? 'Morning before' : `${d} days before`);

const TYPE_COPY: Record<ItemType, { label: string; title: string }> = {
  trial: { label: 'Free trial', title: 'free trial' },
  subscription: { label: 'Subscription', title: 'subscription' },
  bill: { label: 'Bill', title: 'bill' },
};

interface Form {
  type: ItemType; title: string; category: string; amount: string; currency: string;
  preset: string; customEvery: string; customUnit: CadenceUnit;
  startDate: string; dueDate: string; trialEndsAt: string; cancelByDate: string; cancelByAuto: boolean;
  autoRenew: boolean; reminders: number[]; customReminder: string; url: string; notes: string;
  shared: boolean; tax: boolean;
}

function presetOf(c: Cadence): string {
  return CADENCE_PRESETS.find(p => p.cadence.unit === c.unit && p.cadence.every === c.every)?.id ?? 'custom';
}

function toForm(item: PaymentItem | null, type: ItemType, today: PlainDate, currency: string, defaults: number[], prefill?: Service): Form {
  if (item) {
    return {
      type: item.type, title: item.title, category: item.category, amount: toInput(item.amount, item.currency), currency: item.currency,
      preset: presetOf(item.cadence), customEvery: String(item.cadence.every), customUnit: item.cadence.unit === 'once' ? 'month' : item.cadence.unit,
      startDate: item.startDate, dueDate: item.dueDate, trialEndsAt: item.trialEndsAt ?? item.dueDate,
      cancelByDate: item.cancelByDate ?? '', cancelByAuto: !item.cancelByDate || (item.trialEndsAt ? item.cancelByDate === addDays(item.trialEndsAt, -1) : true),
      autoRenew: item.autoRenew, reminders: [...item.reminderOffsets], customReminder: '', url: item.url ?? '', notes: item.notes,
      shared: !!item.shared, tax: !!item.taxDeductible,
    };
  }
  // A new item starts blank: no guessed end or charge dates. Cancel-by fills in once the trial end is picked.
  return {
    type, title: prefill?.name ?? '', category: prefill?.category ?? '', amount: prefill?.amount ?? '', currency,
    preset: prefill?.yearly ? 'yearly' : 'monthly', customEvery: '2', customUnit: 'month',
    startDate: today, dueDate: prefill ? addMonths(today, prefill.yearly ? 12 : 1) : '', trialEndsAt: '', cancelByDate: '', cancelByAuto: true,
    autoRenew: type !== 'bill', reminders: [...defaults], customReminder: '', url: prefill?.url ?? '', notes: '',
    shared: false, tax: false,
  };
}

function cadenceOf(f: Form): Cadence {
  if (f.preset === 'custom') {
    const every = Math.min(120, Math.max(1, Math.round(Number(f.customEvery) || 1)));
    return { unit: f.customUnit, every };
  }
  return CADENCE_PRESETS.find(p => p.id === f.preset)!.cadence;
}

export function ItemDrawer({ item, initialType = 'subscription', prefill, startAsLoan = false, onClose }: { item: PaymentItem | null; initialType?: ItemType; prefill?: Service; startAsLoan?: boolean; onClose: () => void }) {
  const { data, today, dispatch, act, toast } = useStore();
  const fmt = useFmt();
  const [f, setF] = useState<Form>(() => toForm(item, initialType, today, data.workspace.defaultCurrency, data.prefs.defaultReminders, prefill));
  // "Loan" is a fourth choice when adding: loans and cards live in Cash flow, so it saves there.
  const [loanMode, setLoanMode] = useState(startAsLoan && !item);
  const [tried, setTried] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(prev => {
    const next = { ...prev, [k]: v };
    // Keep the cancel-by date one day before the trial ends until the user sets it themselves.
    if (k === 'trialEndsAt' && prev.cancelByAuto && isPlainDate(v)) next.cancelByDate = addDays(v as PlainDate, -1);
    if (k === 'cancelByDate') next.cancelByAuto = false;
    if (k === 'type' && v === 'bill' && !item) next.autoRenew = false;
    if (k === 'type' && v !== 'bill' && !item) next.autoRenew = true;
    return next;
  });

  const isTrial = f.type === 'trial';
  const cadence = cadenceOf(f);
  const amount = parseMoney(f.amount, f.currency);

  // Validation: computed every render, shown once the user has tried to save.
  const errors = useMemo(() => {
    const e: Partial<Record<keyof Form, string>> = {};
    if (!f.title.trim()) e.title = 'Give it a name, like “Netflix” or “Electricity”.';
    if (amount === null) e.amount = 'Enter an amount, like 12.99.';
    if (!isPlainDate(f.startDate)) e.startDate = 'Pick a start date.';
    if (isTrial) {
      if (!isPlainDate(f.trialEndsAt)) e.trialEndsAt = 'Pick the day the trial ends.';
      else if (isPlainDate(f.startDate) && compare(f.trialEndsAt as PlainDate, f.startDate as PlainDate) <= 0) e.trialEndsAt = 'The trial has to end after it starts.';
      if (!isPlainDate(f.cancelByDate)) e.cancelByDate = 'Pick the last day you can cancel.';
      else if (isPlainDate(f.trialEndsAt) && compare(f.cancelByDate as PlainDate, f.trialEndsAt as PlainDate) >= 0) e.cancelByDate = 'Cancel-by has to be before the trial ends.';
    } else if (!isPlainDate(f.dueDate)) e.dueDate = 'Pick the next charge date.';
    if (f.url && !/^https?:\/\/\S+$/i.test(f.url.trim())) e.url = 'Links start with https://';
    return e;
  }, [f, amount, isTrial]);
  const err = (k: keyof Form) => (tried ? errors[k] : undefined);

  function build(): PaymentItem | null {
    setTried(true);
    if (Object.keys(errors).length) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return null;
    }
    const now = new Date().toISOString();
    const next: PaymentItem = {
      ...(item ?? { id: newId(), status: 'active', savedMonthlyAmount: 0, createdAt: now }),
      type: f.type, title: f.title.trim(), category: f.category.trim(), amount: amount!, currency: f.currency,
      cadence, startDate: f.startDate as PlainDate,
      dueDate: (isTrial ? f.trialEndsAt : f.dueDate) as PlainDate,
      reminderOffsets: [...new Set(f.reminders)].sort((a, b) => b - a),
      autoRenew: isTrial ? true : f.autoRenew,
      notes: f.notes.trim(), updatedAt: now,
    };
    if (isTrial) { next.trialEndsAt = f.trialEndsAt as PlainDate; next.cancelByDate = f.cancelByDate as PlainDate; }
    else { delete next.trialEndsAt; delete next.cancelByDate; }
    if (f.url.trim()) next.url = f.url.trim(); else delete next.url;
    delete next.sample; // once edited, it's the user's own
    if (f.shared) next.shared = true; else delete next.shared;
    if (f.tax) next.taxDeductible = true; else delete next.taxDeductible;
    if (next.splits && next.splits.reduce((a, x) => a + x.amount, 0) !== next.amount) delete next.splits; // the price changed: the old split no longer adds up
    // If the schedule changed, paid-through history no longer lines up with it.
    if (item && (item.dueDate !== next.dueDate || item.cadence.unit !== next.cadence.unit || item.cadence.every !== next.cadence.every)) delete next.paidThrough;
    return next;
  }

  function save(addAnother = false) {
    const next = build();
    if (!next) return;
    dispatch({ type: item ? 'update' : 'add', item: next });
    toast(item ? `Saved ${next.title}` : `Added ${next.title}`);
    if (addAnother) { setF(toForm(null, f.type, today, f.currency, data.prefs.defaultReminders)); setTried(false); document.querySelector<HTMLInputElement>('#f-title')?.focus(); }
    else onClose();
  }

  // Plain-words summary of what will happen, so the user can check the dates before saving.
  const summary = useMemo(() => {
    if (amount === null) return null;
    const price = formatMoney(amount, f.currency);
    const every = cadence.unit === 'once' ? 'once' : cadenceLabel(cadence).toLowerCase();
    const key = (isTrial ? f.cancelByDate : f.dueDate) as PlainDate;
    if (!isPlainDate(key)) return null;
    const reminders = [...new Set(f.reminders)].sort((a, b) => b - a).map(d => addDays(key, -d)).filter(d => compare(d, today) >= 0);
    const remText = reminders.length ? <>We’ll remind you {reminders.map((d, i) => <span key={d}>{i ? (i === reminders.length - 1 ? ' and ' : ', ') : ''}<b>{fmt.date(d, { weekday: true })}</b></span>)}.</> : <>No reminders before that date.</>;
    if (isTrial && isPlainDate(f.trialEndsAt)) {
      return <>Cancel by <b>{fmt.date(key, { weekday: true })}</b> to pay nothing. If you keep it, <b>{price}</b> is charged on {fmt.date(f.trialEndsAt as PlainDate)}{cadence.unit === 'once' ? '' : `, then ${every}`}. {remText}</>;
    }
    const nextCharge = f.autoRenew ? firstChargeFrom(key, cadence, today) ?? key : key;
    const monthly = monthlyEquivalent(amount, cadence);
    return <>Next charge <b>{price}</b> on <b>{fmt.date(nextCharge, { weekday: true })}</b>{cadence.unit !== 'once' && <>, {every}{cadence.unit !== 'month' || cadence.every !== 1 ? <> (about <b>{formatMoney(monthly, f.currency)}</b> a month)</> : null}</>}. {remText}</>;
  }, [amount, cadence, f, isTrial, today, fmt]);

  const phase = item ? phaseOf(item, today, data.prefs.warnDays) : null;
  const existingCats = [...new Set([...CATEGORIES, ...data.items.map(i => i.category).filter(Boolean)])];

  const lifecycle = item && (
    <div className="acts" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
      <span className="muted" style={{ flex: 1 }}>Status: <b style={{ color: 'var(--text)' }}>{item.status === 'active' ? 'Active' : item.status === 'cancelled' ? 'Cancelled' : 'Paid'}</b></span>
      {item.status === 'active' && phase === 'converted' && <button type="button" className="btn btn-sm" onClick={() => { act({ type: 'keepTrial', id: item.id }, `${item.title} is now a subscription`); onClose(); }}><I.Repeat />Keep as subscription</button>}
      {item.status === 'active' && (!item.autoRenew || item.cadence.unit === 'once') && <button type="button" className="btn btn-sm" onClick={() => { act({ type: 'markPaid', id: item.id, today }, `Marked ${item.title} paid`); onClose(); }}><I.Check />Mark paid</button>}
      {item.status === 'active' && <button type="button" className="btn btn-sm btn-danger" onClick={() => { act({ type: 'cancel', id: item.id, today }, `Cancelled ${item.title}`); onClose(); }}><I.Ban />{isTrial && phase !== 'converted' ? 'I cancelled this trial' : 'I cancelled this'}</button>}
      {item.status !== 'active' && <button type="button" className="btn btn-sm" onClick={() => { act({ type: 'reactivate', id: item.id }, `${item.title} is active again`); onClose(); }}><I.Undo />Make active again</button>}
    </div>
  );

  const typeSeg = (
    <Seg<ItemType | 'loan'> label="Type" full value={loanMode ? 'loan' : f.type} onChange={v => { if (v === 'loan') setLoanMode(true); else { setLoanMode(false); set('type', v); } }}
      options={[{ v: 'trial', l: <><I.Hourglass width={15} height={15} />Free trial</> }, { v: 'subscription', l: <><I.Repeat width={15} height={15} />Subscription</> }, { v: 'bill', l: <><I.Card width={15} height={15} />Bill</> },
        ...(item ? [] : [{ v: 'loan' as const, l: <><I.Bank width={15} height={15} />Loan</> }])]} />
  );
  if (loanMode) return <LoanDrawer typeSeg={typeSeg} onClose={onClose} />;

  return (
    <Drawer
      title={item ? `Edit ${item.title}` : `Add a ${TYPE_COPY[f.type].title}`}
      subtitle={item ? undefined : 'Takes about 20 seconds. You can change anything later.'}
      onClose={onClose}
      onSubmit={() => save()}
      footer={<>
        {item && <button type="button" className="btn btn-ghost btn-danger" onClick={() => { act({ type: 'delete', id: item.id }, `Deleted ${item.title}`); onClose(); }}><I.Trash />Delete</button>}
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {!item && <button type="button" className="btn" onClick={() => save(true)}>Save &amp; add another</button>}
        <button type="submit" className="btn btn-primary">{item ? 'Save changes' : 'Add'}</button>
      </>}
    >
      {lifecycle}
      {typeSeg}
      {prefill && !item && <p className="hint prefill-hint"><I.Info width={14} height={14} />Typical price for {prefill.name}, next charge a month from today. Change either to match yours.</p>}

      <label className="field">
        <span>Name</span>
        <div className="name-row">
          <Monogram name={f.title.trim() || '?'} size={38} className={f.title.trim() ? '' : 'empty'} />
          <input id="f-title" data-autofocus className="input" value={f.title} maxLength={80} placeholder="Netflix, Spotify, Rent…" aria-invalid={!!err('title')} onChange={e => set('title', e.target.value)} />
        </div>
        {err('title') && <span className="error">{err('title')}</span>}
      </label>

      <div className="row2">
        <label className="field">
          <span>{isTrial ? 'Price after the trial' : 'Amount'}</span>
          <div className="row-amt">
            <input className="input tnum" inputMode="decimal" value={f.amount} aria-invalid={!!err('amount')} onChange={e => set('amount', e.target.value)} />
            <select className="select" aria-label="Currency" value={f.currency} onChange={e => set('currency', e.target.value)}>
              {[...new Set([...CURRENCIES, f.currency])].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          {err('amount') && <span className="error">{err('amount')}</span>}
        </label>
        <label className="field">
          <span>Category</span>
          <input className="input" list="cats" value={f.category} maxLength={40} onChange={e => set('category', e.target.value)} />
          <datalist id="cats">{existingCats.map(c => <option key={c} value={c} />)}</datalist>
        </label>
      </div>

      <div className="field">
        <span className="label">{isTrial ? 'Then charges' : 'Billing cycle'}</span>
        <div className="row2">
          <select className="select" aria-label="Billing cycle" value={f.preset} onChange={e => set('preset', e.target.value)}>
            {CADENCE_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            <option value="custom">Custom…</option>
          </select>
          {f.preset === 'custom' && (
            <div className="row-amt" style={{ gridTemplateColumns: '70px 1fr' }}>
              <input className="input tnum" inputMode="numeric" aria-label="Every how many" value={f.customEvery} onChange={e => set('customEvery', e.target.value.replace(/\D/g, '').slice(0, 3))} />
              <select className="select" aria-label="Unit" value={f.customUnit} onChange={e => set('customUnit', e.target.value as CadenceUnit)}>
                <option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {isTrial ? (
        <>
          <div className="row2">
            <label className="field"><span>Trial started</span>
              <input type="date" className="input" value={f.startDate} aria-invalid={!!err('startDate')} onChange={e => set('startDate', e.target.value)} />
              {err('startDate') && <span className="error">{err('startDate')}</span>}
            </label>
            <label className="field"><span>Trial ends (first charge)</span>
              <input type="date" className="input" value={f.trialEndsAt} aria-invalid={!!err('trialEndsAt')} onChange={e => set('trialEndsAt', e.target.value)} />
              {err('trialEndsAt') && <span className="error">{err('trialEndsAt')}</span>}
            </label>
          </div>
          {isPlainDate(f.startDate) && (
            <div className="chips quick-len" role="group" aria-label="Trial length">
              <span className="chip-lead">Trial length</span>
              {TRIAL_LENGTHS.map(([label, end]) => { const d = end(f.startDate as PlainDate); return (
                <button type="button" key={label} className="chip" aria-pressed={f.trialEndsAt === d} onClick={() => set('trialEndsAt', d)}>{label}</button>); })}
            </div>
          )}
          <label className="field"><span>Last day to cancel</span>
            <input type="date" className="input" value={f.cancelByDate} aria-invalid={!!err('cancelByDate')} onChange={e => set('cancelByDate', e.target.value)} />
            {err('cancelByDate') ? <span className="error">{err('cancelByDate')}</span> : <span className="hint">{f.cancelByAuto ? 'Set to the day before the trial ends, so you’re never charged by a time-zone surprise. Some services need more notice; check their terms.' : 'Your own date. Reminders count back from this day.'}</span>}
          </label>
          {isPlainDate(f.trialEndsAt) && (
            <div className="chips quick-len" role="group" aria-label="How early to cancel">
              <span className="chip-lead">Cancel</span>
              {[1, 2, 3].map(n => { const d = addDays(f.trialEndsAt as PlainDate, -n); return (
                <button type="button" key={n} className="chip" aria-pressed={f.cancelByDate === d} onClick={() => setF(prev => ({ ...prev, cancelByDate: d, cancelByAuto: n === 1 }))}>{n === 1 ? '24 h before' : n === 2 ? '48 h before' : '3 days before'}</button>); })}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="row2">
            <label className="field"><span>Started</span>
              <input type="date" className="input" value={f.startDate} aria-invalid={!!err('startDate')} onChange={e => set('startDate', e.target.value)} />
            </label>
            <label className="field"><span>{cadence.unit === 'once' ? 'Due date' : 'Next charge'}</span>
              <input type="date" className="input" value={f.dueDate} aria-invalid={!!err('dueDate')} onChange={e => set('dueDate', e.target.value)} />
              {err('dueDate') && <span className="error">{err('dueDate')}</span>}
            </label>
          </div>
          <Switch label={f.autoRenew ? 'Charges automatically' : 'I pay it myself'} checked={f.autoRenew} onChange={v => set('autoRenew', v)}
            hint={f.autoRenew ? 'The date rolls forward on its own each cycle.' : 'Stays due (and shows as overdue) until you mark it paid.'} />
        </>
      )}

      <div className="field">
        <span className="label">Remind me {isTrial ? 'before the cancel-by date' : 'before it’s due'}</span>
        <div className="chips">
          {[...new Set([...REMINDER_CHOICES, ...f.reminders])].sort((a, b) => b - a).map(d => (
            <button type="button" key={d} className="chip" aria-pressed={f.reminders.includes(d)}
              onClick={() => set('reminders', f.reminders.includes(d) ? f.reminders.filter(x => x !== d) : [...f.reminders, d])}>
              {f.reminders.includes(d) && <I.Check width={13} height={13} />}{reminderLabel(d)}
            </button>
          ))}
          <span className="chip static" style={{ paddingRight: 4 }}>
            <input aria-label="Custom days before" inputMode="numeric" placeholder="Days" value={f.customReminder} style={{ width: 40, border: 0, background: 'transparent', outline: 'none' }}
              onChange={e => set('customReminder', e.target.value.replace(/\D/g, '').slice(0, 2))}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.nextSibling as HTMLButtonElement)?.click(); } }} />
            <button type="button" className="btn btn-sm btn-ghost" style={{ height: 22 }} disabled={!f.customReminder}
              onClick={() => { const n = Math.min(60, Number(f.customReminder)); setF(p => ({ ...p, reminders: [...new Set([...p.reminders, n])], customReminder: '' })); }}>Add</button>
          </span>
        </div>
        <span className="hint">Reminders show here in Vibling and are included when you add items to your calendar, at {data.prefs.reminderHour % 12 || 12}:00 {data.prefs.reminderHour < 12 ? 'am' : 'pm'}.</span>
      </div>

      {summary && <div className="summary" aria-live="polite"><I.Info /><div>{summary}</div></div>}

      <div className="section-title">Optional</div>
      <label className="field"><span>Link to manage or cancel</span>
        <input className="input" type="url" inputMode="url" value={f.url} placeholder="https://" aria-invalid={!!err('url')} onChange={e => set('url', e.target.value)} />
        {err('url') && <span className="error">{err('url')}</span>}
      </label>
      <label className="field"><span>Notes</span>
        <textarea className="textarea" value={f.notes} maxLength={1000} onChange={e => set('notes', e.target.value)} />
      </label>
      {data.profile?.household === 'partner' && <Switch label={`Shared${data.profile.partnerName ? ` with ${data.profile.partnerName}` : ' with my partner'}`} checked={f.shared} onChange={v => set('shared', v)}
        hint="Shows in Household view; hidden from My view." />}
      <Switch label="Tax-deductible" checked={f.tax} onChange={v => set('tax', v)} hint="Work software, business tools… totals show in the Advisor." />
    </Drawer>
  );
}

/* ---------- adding a loan or card (it lives in Cash flow) ---------- */
function LoanDrawer({ typeSeg, onClose }: { typeSeg: React.ReactNode; onClose: () => void }) {
  const { data, dispatch, toast } = useStore();
  const [name, setName] = useState('');
  const [type, setType] = useState<LoanType>('card');
  const [bal, setBal] = useState('');
  const [apr, setApr] = useState('');
  const [pay, setPay] = useState('');
  const [tried, setTried] = useState(false);
  const b = dollarsIn(bal), a = rateIn(apr || '0'), p = dollarsIn(pay);
  const interest = b != null && a != null ? b * a / 1200 : null;
  const bad = { bal: b == null || b <= 0, apr: a == null, pay: p == null };
  const save = () => {
    setTried(true);
    if (bad.bal || bad.apr || bad.pay) return;
    const n = (name.trim() || LOAN_TYPES[type]).slice(0, 40);
    dispatch({ type: 'money', money: { ...data.money, loans: [...data.money.loans, { id: newMoneyId(), name: n, type, balance: b!, apr: a!, payment: p! }] } });
    toast(`Added ${n}. See it in Cash flow.`);
    onClose();
  };
  return (
    <Drawer title="Add a loan or card" subtitle="Cash flow shows when it’s paid off and how to finish sooner." onClose={onClose} onSubmit={save}
      footer={<><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">Add loan</button></>}>
      {typeSeg}
      <div className="row2">
        <label className="field"><span>Kind</span>
          <select className="select" value={type} onChange={e => setType(e.target.value as LoanType)}>
            {(Object.keys(LOAN_TYPES) as LoanType[]).map(k => <option key={k} value={k}>{LOAN_TYPES[k]}</option>)}
          </select>
        </label>
        <label className="field"><span>Name <span className="muted">(optional)</span></span>
          <input data-autofocus className="input" maxLength={40} placeholder={LOAN_TYPES[type]} value={name} onChange={e => setName(e.target.value)} />
        </label>
      </div>
      <div className="row2">
        <label className="field"><span>Amount owed</span>
          <input className="input tnum" inputMode="decimal" value={bal} aria-invalid={tried && bad.bal} onChange={e => setBal(e.target.value)} />
          {tried && bad.bal && <span className="error">Enter what you owe, like 2400.</span>}
        </label>
        <label className="field"><span>Interest rate (APR %)</span>
          <input className="input tnum" inputMode="decimal" value={apr} placeholder="0" aria-invalid={tried && bad.apr} onChange={e => setApr(e.target.value)} />
          {tried && bad.apr && <span className="error">A rate from 0 to 999.</span>}
        </label>
      </div>
      <label className="field"><span>Monthly payment</span>
        <input className="input tnum" inputMode="decimal" value={pay} aria-invalid={tried && bad.pay} onChange={e => setPay(e.target.value)} />
        {tried && bad.pay ? <span className="error">Enter what you pay each month, like 120.</span>
          : interest != null && interest > 0 ? <span className="hint">About {interest.toLocaleString(undefined, { style: 'currency', currency: data.workspace.defaultCurrency })} of this month’s payment goes to interest{p != null && p > 0 && p <= interest ? ', so this payment never pays it off' : ''}.</span> : null}
      </label>
    </Drawer>
  );
}
