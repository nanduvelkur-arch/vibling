import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addDays, addMonths, startOfMonth, weekday } from '../domain/dates';
import { dollarsIn } from '../domain/cashflow';
import type { MoneyGoal, MoneyLeak, PaySchedule, PlainDate, Profile } from '../domain/types';
import { useStore } from '../state/store';
import { I } from './icons';

/**
 * First-run onboarding: who you are, then four quick questions that tune the Advisor and the dashboard.
 * There are no accounts: the profile is saved in this browser with the list (and moves with backups and
 * Quick transfer). Anyone can skip straight to the app.
 */
export type OnbStep = 0 | 1 | 2;

const GOALS: { v: MoneyGoal; l: string; d: string; icon: ReactNode }[] = [
  { v: 'subs', l: 'Cancel forgotten subscriptions & trials', d: 'Catch things before they charge', icon: <I.Hourglass /> },
  { v: 'bills', l: 'Lower my monthly bills', d: 'Find what to cut or negotiate', icon: <I.Trend /> },
  { v: 'cashflow', l: 'Track cash flow & save more', d: 'See what’s left each month', icon: <I.Piggy /> },
  { v: 'household', l: 'Manage shared household costs', d: 'Split what you share', icon: <I.Users /> },
];
const PAYS: { v: PaySchedule; l: string }[] = [
  { v: 'week', l: 'Weekly' }, { v: 'biweek', l: 'Every 2 weeks' }, { v: 'month', l: 'Monthly' }, { v: 'irregular', l: 'Irregular / freelance' },
];
const LEAKS: { v: MoneyLeak; l: string; icon: ReactNode }[] = [
  { v: 'trials', l: 'Free trials turning into charges', icon: <I.Hourglass /> },
  { v: 'streaming', l: 'Too many streaming & app subscriptions', icon: <I.Monitor /> },
  { v: 'telecom', l: 'High internet & phone bills', icon: <I.Wifi /> },
  { v: 'impulse', l: 'Impulse spending', icon: <I.Card /> },
];

export const blankProfile = (): Profile => ({
  firstName: '', lastName: '', email: '', goal: '', goalOther: '', pay: '', leak: '', leakOther: '', household: 'solo', partnerName: '', createdAt: new Date().toISOString(),
});
export const fullName = (p: Profile | null) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');
export const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(w => [...w][0] ?? '').join('').toUpperCase() || 'V';
export function greeting(now = new Date()) { const h = now.getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

/** A sensible first guess at the next payday for a schedule: the coming Friday, or the 1st of next month. */
export function guessPayday(pay: PaySchedule | '', today: PlainDate): PlainDate | undefined {
  if (pay === 'week' || pay === 'biweek') return addDays(today, ((5 - weekday(today)) + 7) % 7 || 7);
  if (pay === 'month') return addMonths(startOfMonth(today), 1);
  return undefined;
}

export function Onboarding({ start = 0, onClose, onDone }: { start?: OnbStep; onClose: () => void; onDone: (next: 'add' | 'advisor' | 'list') => void }) {
  const { data, dispatch, today } = useStore();
  const [step, setStep] = useState<OnbStep | 3>(start);
  const [withEmail, setWithEmail] = useState(true);
  const [p, setP] = useState<Profile>(() => data.profile ?? blankProfile());
  const [q, setQ] = useState(0);
  const [income, setIncome] = useState(data.money.income ? String(data.money.income) : '');
  const [err, setErr] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP(x => ({ ...x, [k]: v }));
  const save = (next: Profile, onboarded = true) => dispatch({ type: 'profile', profile: next, onboarded });

  // Focus the first field of each step; keep Tab inside; Escape leaves (saving what's done so far).
  useEffect(() => {
    const el = ref.current;
    el?.querySelector<HTMLElement>('[data-autofocus]')?.focus() ?? el?.querySelector<HTMLElement>('button,input')?.focus();
  }, [step, q]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  const leave = () => { if (!data.onboarded) dispatch({ type: 'profile', profile: data.profile, onboarded: true }); onClose(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
    if (e.key === 'Tab') {
      const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not([disabled]),input,a[href]')].filter(n => n.offsetParent !== null);
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z?.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); }
    }
  };

  const name = fullName(p) || 'Your name';
  const submitProfile = () => {
    if (!p.firstName.trim()) { setErr('Add your first name (it’s only shown to you).'); return; }
    if (withEmail && p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) { setErr('That email doesn’t look quite right.'); return; }
    const next = { ...p, firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: withEmail ? p.email.trim() : '' };
    setP(next); setErr(''); save(next, data.onboarded); setStep(2); setQ(0);
  };
  const finish = (last: Profile) => {
    const next = { ...last, nextPayday: last.nextPayday ?? guessPayday(last.pay, today) };
    save(next, true);
    const inc = dollarsIn(income);
    if (inc && !data.money.income) dispatch({ type: 'money', money: { ...data.money, income: inc } });
    if (next.household === 'partner') dispatch({ type: 'prefs', prefs: { householdView: 'household' } });
    setP(next); setStep(3);
  };
  const answer = (patch: Partial<Profile>, advance = true) => {
    const next = { ...p, ...patch };
    setP(next);
    if (!advance) return;
    if (q < 3) setTimeout(() => setQ(q + 1), 160); else finish(next);
  };

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-labelledby="onb-title" onKeyDown={onKey}>
      <div ref={ref} className={`onb-card${step === 2 ? ' wide' : ''}`}>
        {step === 0 && <>
          <div className="onb-logo"><span className="brand-mark"><I.Logo /></span></div>
          <h1 id="onb-title">Welcome to Vibling</h1>
          <p className="onb-lede">Never pay for a trial or subscription you forgot about. Set up your profile in under a minute.</p>
          <div className="onb-actions">
            <button type="button" className="btn btn-primary btn-lg" data-autofocus onClick={() => { setWithEmail(true); setStep(1); }}><I.Mail />Continue with email</button>
            <button type="button" className="btn btn-lg" onClick={() => { setWithEmail(false); setStep(1); }}><I.User />Set up without email</button>
          </div>
          <div className="onb-or"><span>or</span></div>
          <button type="button" className="linklike onb-skip" onClick={leave}>Continue locally without a profile</button>
          <p className="onb-fine"><I.Lock />No accounts and no passwords. Your profile and list stay in this browser. Move them with a backup or Quick transfer.</p>
        </>}

        {step === 1 && <form noValidate onSubmit={e => { e.preventDefault(); submitProfile(); }}>
          <Progress at={0} />
          <h1 id="onb-title">{p.firstName.trim() ? `Nice to meet you, ${p.firstName.trim()}` : 'About you'}</h1>
          <p className="onb-lede">This is how Vibling greets you. It’s only shown on your devices.</p>
          <div className="onb-preview" aria-hidden="true">
            <span className="avatar">{initialsOf(name)}</span><span className="onb-preview-name">{name}</span>
          </div>
          <div className="onb-grid">
            <label className="field"><span>First name</span>
              <input className="input" data-autofocus autoComplete="given-name" maxLength={30} value={p.firstName} placeholder="Nandu" onChange={e => set('firstName', e.target.value)} /></label>
            <label className="field"><span>Last name or initial</span>
              <input className="input" autoComplete="family-name" maxLength={30} value={p.lastName} placeholder="V" onChange={e => set('lastName', e.target.value)} /></label>
          </div>
          {withEmail && <label className="field"><span>Email <span className="muted">(optional)</span></span>
            <input className="input" type="email" autoComplete="email" maxLength={120} value={p.email} placeholder="you@example.com" onChange={e => set('email', e.target.value)} />
            <small className="hint">Saved only on this device. It labels your backups and fills in the feedback form. Vibling doesn’t send email.</small></label>}
          {err && <p className="err" role="alert">{err}</p>}
          <div className="onb-foot">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(0)}><I.Left />Back</button>
            <button type="submit" className="btn btn-primary">Continue<I.Right /></button>
          </div>
        </form>}

        {step === 2 && <div>
          <Progress at={1} />
          <div className="onb-chat">
            <span className="onb-bot" aria-hidden="true"><I.Sparkle /></span>
            <p id="onb-title" className="bubble">{q === 0 ? <>Hi {p.firstName || 'there'}! Four quick questions so your Advisor focuses on what matters to you.</> : ['', 'Got it. When do you get paid?', 'Where does money slip away most?', 'Last one: is this just for you?'][q]}</p>
          </div>
          <div className="onb-q">
            <div className="onb-qhead"><b>{['What’s your main money goal?', 'Income and pay schedule', 'Biggest money leak', 'Just you, or a household?'][q]}</b><span className="muted tnum">{q + 1} of 4</span></div>
            {q === 0 && <Pills value={p.goal} options={GOALS} onPick={v => answer({ goal: v, goalOther: '' })} other={p.goalOther} onOther={t => answer({ goal: '', goalOther: t }, false)} otherLabel="Something else" />}
            {q === 1 && <>
              <Pills value={p.pay} options={PAYS} onPick={v => answer({ pay: v, nextPayday: guessPayday(v, today) }, false)} cols />
              <div className="onb-grid">
                <label className="field"><span>Monthly take-home pay <span className="muted">(optional)</span></span>
                  <input className="input tnum" inputMode="decimal" value={income} placeholder="$4,200" onChange={e => setIncome(e.target.value)} />
                  <small className="hint">After tax. Fills in Cash flow so “left over” works right away.</small></label>
                {p.pay && p.pay !== 'irregular' && <label className="field"><span>Next payday</span>
                  <input className="input" type="date" value={p.nextPayday ?? ''} onChange={e => set('nextPayday', (e.target.value || undefined) as PlainDate | undefined)} /></label>}
              </div>
              {income && !dollarsIn(income) && <p className="err">Type an amount like 4200 or $4,200.</p>}
            </>}
            {q === 2 && <Pills value={p.leak} options={LEAKS} onPick={v => answer({ leak: v, leakOther: '' })} other={p.leakOther} onOther={t => answer({ leak: '', leakOther: t }, false)} otherLabel="Something else" />}
            {q === 3 && <>
              <Pills value={p.household}
                options={[{ v: 'solo', l: 'Just me', icon: <I.User /> }, { v: 'partner', l: 'Sharing with a partner or spouse', icon: <I.Users /> }]}
                onPick={v => answer({ household: v as Profile['household'] }, v === 'solo')} />
              {p.household === 'partner' && <label className="field"><span>Partner’s first name <span className="muted">(optional)</span></span>
                <input className="input" maxLength={30} value={p.partnerName} placeholder="Sam" onChange={e => set('partnerName', e.target.value)} />
                <small className="hint">Adds a Shared tag and a My view / Household view switch.</small></label>}
            </>}
          </div>
          <div className="onb-foot">
            <button type="button" className="btn btn-ghost" onClick={() => (q ? setQ(q - 1) : setStep(1))}><I.Left />Back</button>
            <span className="grow" />
            {q < 3 && <button type="button" className="linklike" onClick={() => setQ(q + 1)}>Skip</button>}
            {(q === 1 || (q === 3 && p.household === 'partner') || (q === 0 && p.goalOther) || (q === 2 && p.leakOther)) &&
              <button type="button" className="btn btn-primary" disabled={q === 1 && !!income && !dollarsIn(income)} onClick={() => (q < 3 ? setQ(q + 1) : finish(p))}>{q < 3 ? 'Continue' : 'Finish'}<I.Right /></button>}
            {q === 3 && p.household !== 'partner' && <button type="button" className="linklike" onClick={() => finish(p)}>Skip and finish</button>}
          </div>
        </div>}

        {step === 3 && <Done p={p} onDone={onDone} />}
      </div>
    </div>
  );
}

function Progress({ at }: { at: number }) {
  return <ol className="onb-steps" aria-label={`Step ${at + 2} of 3`}>{['Sign in', 'Profile', 'Advisor'].map((l, i) => <li key={l} className={i <= at + 1 ? 'on' : ''}>{l}</li>)}</ol>;
}

function Pills<T extends string>({ value, options, onPick, other, onOther, otherLabel, cols }: {
  value: T | ''; options: { v: T; l: string; d?: string; icon?: ReactNode }[]; onPick: (v: T) => void;
  other?: string; onOther?: (t: string) => void; otherLabel?: string; cols?: boolean;
}) {
  const [typing, setTyping] = useState(!!other);
  return (
    <div className={`opts${cols ? ' cols' : ''}`} role="radiogroup"
      onKeyDown={e => { const n = Number(e.key); if (n >= 1 && n <= options.length && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); onPick(options[n - 1]!.v); } }}>
      {options.map((o, i) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className="opt" data-autofocus={i === 0 ? true : undefined} onClick={() => { setTyping(false); onPick(o.v); }}>
          {o.icon && <span className="opt-ico">{o.icon}</span>}
          <span className="opt-txt"><span>{o.l}</span>{o.d && <small>{o.d}</small>}</span>
          <kbd className="kbd">{i + 1}</kbd>
        </button>
      ))}
      {onOther && (typing
        ? <input className="input opt-other" autoFocus maxLength={80} value={other ?? ''} placeholder="Tell us in a few words" onChange={e => onOther(e.target.value)} />
        : <button type="button" className="opt opt-ghost" onClick={() => setTyping(true)}><span className="opt-ico"><I.Edit /></span><span className="opt-txt"><span>{otherLabel}</span></span></button>)}
    </div>
  );
}

const NEXT: Record<MoneyGoal | '', string[]> = {
  subs: ['Add your free trials first. Vibling warns you before each cancel-by date.', 'Press R any time to review what’s coming up and flag things to cancel.'],
  bills: ['Add your bills, then ask the Advisor for a bill-negotiation script.', 'Review flags the priciest ones first.'],
  cashflow: ['Cash flow now knows your pay. Add regular costs to see what’s left over.', 'Ask the Advisor what’s safe to move into savings.'],
  household: ['Mark shared costs as you add them, then switch between My view and Household view.', 'The Advisor can total what you share each month.'],
  '': ['Add a few payments, and the Advisor will start spotting savings.', 'Press R to review charges, and A to ask the Advisor.'],
};

function Done({ p, onDone }: { p: Profile; onDone: (next: 'add' | 'advisor' | 'list') => void }) {
  const chips = [
    GOALS.find(g => g.v === p.goal)?.l ?? p.goalOther,
    PAYS.find(x => x.v === p.pay)?.l && `Paid ${PAYS.find(x => x.v === p.pay)!.l.toLowerCase()}`,
    LEAKS.find(g => g.v === p.leak)?.l ?? p.leakOther,
    p.household === 'partner' ? `Shared with ${p.partnerName || 'a partner'}` : 'Just me',
  ].filter(Boolean) as string[];
  return (
    <div className="onb-done">
      <div className="onb-check" aria-hidden="true"><I.Check /></div>
      <h1 id="onb-title">You’re all set{p.firstName ? `, ${p.firstName}` : ''}</h1>
      <p className="onb-lede">Your Advisor is tuned to this. Change it any time in Settings.</p>
      <div className="onb-chips">{chips.map(c => <span key={c} className="chip">{c}</span>)}</div>
      <ul className="onb-next">{NEXT[p.goal].map(t => <li key={t}><I.Check />{t}</li>)}</ul>
      <div className="onb-actions row">
        <button type="button" className="btn btn-primary btn-lg" data-autofocus onClick={() => onDone('add')}><I.Plus />Add my first payment</button>
        <button type="button" className="btn btn-lg" onClick={() => onDone('advisor')}><I.Sparkle />Ask the Advisor</button>
      </div>
      <button type="button" className="linklike onb-skip" onClick={() => onDone('list')}>Go to my payments</button>
    </div>
  );
}
