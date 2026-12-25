import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CAT_NAME, FLOW_PER, FLOW_PER_NAME, LOAN_TYPES, dollarsIn, duration, flowTotals, isStuck, monthsFromNow, newMoneyId, niceMax,
  parseAmount, pctText, percentOf, rateIn, readFlowAmount, monthlyPicture, regularPayments, shareText, withWorthPoint, simulate, yearAhead,
  type Cat, type Flow, type FlowPer, type Goal, type Loan, type LoanType, type Money, type Payoff,
  ASSET_KINDS, assetsTotal, debtsTotal, type Asset, type AssetKind,
} from '../domain/cashflow';
import { safeNumbers } from '../domain/advisor';
import { budgetRows } from '../domain/rules';
import { formatMoney } from '../domain/money';
import { useUi } from '../state/ui';
import { I } from '../ui/icons';
import { useStore } from '../state/store';
import { Dialog, useFmt } from '../ui/common';
import { Amount } from '../ui/Amount';

/* ---------- formatting ---------- */
function useMoneyFmt() {
  const { data } = useStore();
  const cur = data.workspace.defaultCurrency;
  return useMemo(() => {
    const f0 = new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 0 });
    const f2 = new Intl.NumberFormat(undefined, { style: 'currency', currency: cur });
    const m = (n: number) => (Math.abs(n) >= 1000 ? f0 : f2).format(n || 0);
    const r = (n: number) => f0.format(Math.round(n || 0));
    const sg = (n: number) => (n < 0 ? '−' : '+') + m(Math.abs(n));
    return { m, r, sg, cur, symbol: f2.formatToParts(0).find(p => p.type === 'currency')?.value ?? '$' };
  }, [cur]);
}
type Fmt = ReturnType<typeof useMoneyFmt>;
const COLOR: Record<Cat, string> = { subs: 'var(--s-subs)', bills: 'var(--s-bills)', loans: 'var(--s-loans)', save: 'var(--s-save)', other: 'var(--s-other)', once: 'var(--s-once)', left: 'var(--s-left)' };
const and = (a: string[]) => a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

/* ---------- tooltip shared by the charts ---------- */
interface Tip { x: number; y: number; body: ReactNode }
function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bind = (body: ReactNode) => ({
    tabIndex: 0,
    onPointerMove: (e: React.PointerEvent) => setTip({ x: e.clientX, y: e.clientY, body }),
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setTip({ x: r.left + r.width / 2, y: r.bottom, body }); },
    onBlur: () => setTip(null),
  });
  return { tip, setTip, bind };
}
function TipBox({ tip }: { tip: Tip | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useEffect(() => {
    if (!tip || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    let L = tip.x + 14, T = tip.y + 14;
    if (L + r.width > innerWidth - 8) L = tip.x - r.width - 14;
    if (T + r.height > innerHeight - 8) T = tip.y - r.height - 14;
    setPos({ left: Math.max(8, L), top: Math.max(8, T) });
  }, [tip]);
  if (!tip) return null;
  return <div ref={ref} className="cf-tip" role="tooltip" style={pos}>{tip.body}</div>;
}
const TipRow = ({ cat, label, value }: { cat?: Cat; label: string; value: string }) =>
  <div className="cf-tr">{cat ? <i style={{ background: COLOR[cat] }} /> : <i className="none" />}<span>{label}</span><b>{value}</b></div>;

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="cf-table"><summary>Show as a table</summary>
      <div className="cf-tscroll"><table className="breakdown">
        <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => j ? <td key={j} className="n">{c}</td> : <th key={j} scope="row">{c}</th>)}</tr>)}</tbody>
      </table></div>
    </details>
  );
}
const Legend = ({ cats }: { cats: Cat[] }) => <div className="cf-legend">{cats.map(k => <span key={k}><i style={{ background: COLOR[k] }} />{CAT_NAME[k]}</span>)}</div>;

/* ---------- the page ---------- */
export function CashFlowPage() {
  const { data, dispatch, toast, today } = useStore();
  const money = data.money;
  const f = useMoneyFmt();
  const { tip, setTip, bind } = useTip();
  const [extra, setExtra] = useState(0);
  const [flowEdit, setFlowEdit] = useState<Flow | 'new' | null>(null);
  const [loanEdit, setLoanEdit] = useState<Loan | 'new' | null>(null);
  const [goalEdit, setGoalEdit] = useState<Goal | 'new' | null>(null);
  const [assetEdit, setAssetEdit] = useState<Asset | 'new' | null>(null);
  const save = (next: Money) => dispatch({ type: 'money', money: withWorthPoint(next, today) });

  const pic = useMemo(() => monthlyPicture(data.items, money, f.cur), [data.items, money, f.cur]);
  const { subs, bills, loanPay, saving, FT, other, committed, inc, left, owed } = pic;
  const base = useMemo(() => simulate(money.loans, 0), [money.loans]);
  const fast = useMemo(() => (extra > 0 ? simulate(money.loans, extra) : base), [money.loans, extra, base]);

  const nIn = FT.items.filter(x => x.dir === 'in').length;
  const A = (n: number) => <Amount major={n} currency={f.cur} />;
  const tiles: [string, ReactNode, string, boolean?][] = [
    ['Money in', inc ? A(inc) : 'Not set', inc ? (nIn ? (money.income ? `pay + ${nIn} more` : `from ${nIn} entr${nIn > 1 ? 'ies' : 'y'}`) + ' a month' : 'each month') : 'Enter it above'],
    ['Regular money out', A(committed), inc ? `${percentOf(committed, inc)}% of what comes in` : 'bills, subscriptions, loans, savings'],
    ['Left over', inc ? A(left) : '—', inc ? (left < 0 ? 'You’re short each month' : 'food, fun, anything else') : 'needs your income', !!inc && left < 0],
    ['You owe in total', A(owed), money.loans.length ? `${money.loans.length} ${money.loans.length > 1 ? 'loans and cards' : 'loan or card'}` : 'No loans added'],
  ];

  const parts = ([['subs', subs], ['bills', bills], ['loans', loanPay], ['save', saving], ['other', other]] as [Cat, number][]).filter(p => p[1] > 0.004);
  if (inc > committed) parts.push(['left', left]);
  const whole = Math.max(inc, committed);

  return (
    <div className="cashflow" onScroll={() => setTip(null)}>
      <div className="page-head">
        <div><h1>Cash flow</h1><p className="sub">Money in, money out, what you owe and what you’re saving, explained in plain words and charts. Your numbers stay on this device.</p></div>
      </div>

      <section className="card cf-hero">
        <IncomeField income={money.income} symbol={f.symbol} onChange={v => save({ ...money, income: v })} />
        <div className="cf-tiles">
          {tiles.map(([a, b, c, neg]) => <div key={a} className={`cf-tile${neg ? ' neg' : ''}`}><span>{a}</span><b>{b}</b><small>{c}</small></div>)}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Other money in and out</h2><button type="button" className="btn btn-primary btn-sm" onClick={() => setFlowEdit('new')}>+ Add money in or out</button></div>
        <div className="card-body cf-stack">
          <p className="muted">Side jobs, gifts, groceries, gas, rent: anything that isn’t in My payments. Amounts can be <b>45.50</b>, <b>12 1/2</b>, <b>3/4</b> or <b>15%</b> (a share of your money in). Start with <b>−</b> for money out or <b>+</b> for money in.</p>
          {!FT.items.length ? <p className="cf-empty">Nothing added yet. Press “+ Add money in or out”.</p> : <>
            <ul className="cf-list">
              {FT.items.map(x => (
                <li key={x.id}><button type="button" className="cf-item" aria-label={`Edit ${x.name}`} onClick={() => setFlowEdit(money.flows.find(y => y.id === x.id) ?? null)}>
                  <span className="t"><b>{x.name}</b><small><span className={`cf-dir ${x.dir}`}>{x.dir === 'in' ? 'In' : 'Out'}</span> {x.unit === 'share' ? `${shareText(x)} of money in` : `${f.m(x.amt)} ${FLOW_PER_NAME[x.per]}`}</small></span>
                  <span className="v"><b>{f.sg(x.dir === 'in' ? x.mo : -x.mo)}</b><small>a month</small></span>
                </button></li>
              ))}
            </ul>
            <dl className="cf-totals"><div><dt>Money in</dt><dd>{f.sg(FT.inTot)}</dd></div><div><dt>Money out</dt><dd>{f.sg(-FT.outTot)}</dd></div><div><dt>Net each month</dt><dd>{f.sg(FT.net)}</dd></div></dl>
            <Table head={['Name', 'In or out', 'As entered', 'Per month']} rows={FT.items.map(x => [x.name, x.dir === 'in' ? 'Money in' : 'Money out', x.unit === 'share' ? `${shareText(x)} of money in` : `${f.m(x.amt)} ${FLOW_PER_NAME[x.per]}`, f.sg(x.dir === 'in' ? x.mo : -x.mo)])} />
          </>}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Where each month’s money goes</h2></div>
        <div className="card-body cf-stack">
          {!whole ? <Ghost kind="split" text="Add what comes in each month (at the top) and a few payments, and this shows where every dollar goes."
            action={<a className="btn btn-sm" href="#/payments">Add payments</a>} /> : <>
            <div className="cf-split" role="img" aria-label={parts.map(([k, v]) => `${CAT_NAME[k]} ${f.m(v)}`).join(', ')}>
              {parts.map(([k, v]) => <span key={k} style={{ flexGrow: v, background: COLOR[k] }} {...bind(<TipRow cat={k} label={CAT_NAME[k]} value={f.m(v) + (inc ? ` · ${percentOf(v, inc)}%` : '')} />)} />)}
            </div>
            {inc > 0 && left < 0 && <p className="cf-warn"><b>Over by {f.m(-left)} a month.</b> Your regular costs are more than what comes in.</p>}
            <ul className="cf-key">{parts.map(([k, v]) => <li key={k}><i style={{ background: COLOR[k] }} /><span>{CAT_NAME[k]}</span><b>{f.m(v)}</b>{inc > 0 && <small>{percentOf(v, inc)}%</small>}</li>)}</ul>
            <Table head={['Part', 'Per month', 'Share of income']} rows={parts.map(([k, v]) => [CAT_NAME[k], f.m(v), inc ? `${percentOf(v, inc)}%` : '—'])} />
          </>}
        </div>
      </section>

      <section className="card cf-words">
        <div className="card-head"><h2>In plain words</h2></div>
        <div className="card-body"><ul>{plainWords({ f, inc, committed, subs, bills, loanPay, saving, other, left, owed, base, FT, money, data, today }).map((w, i) => <li key={i}>{w}</li>)}</ul></div>
      </section>

      <YearSection f={f} money={money} base={base} bind={bind} />
      <TopCosts f={f} bind={bind} />
      <Budgets f={f} />

      <section className="card">
        <div className="card-head"><h2>Loans and debts</h2><button type="button" className="btn btn-primary btn-sm" onClick={() => setLoanEdit('new')}>+ Add a loan or card</button></div>
        <div className="card-body cf-stack">
          {!money.loans.length ? <Ghost kind="line" text="No loans or cards. If you owe money, add it to see the day you’ll be debt-free, and how much sooner an extra payment gets you there."/> : <>
            <ul className="cf-list">
              {money.loans.map(l => {
                const one = simulate([l], 0), interestNow = l.balance * l.apr / 1200;
                return (
                  <li key={l.id}><button type="button" className="cf-item" aria-label={`Edit ${l.name}`} onClick={() => setLoanEdit(l)}>
                    <span className="t"><b>{l.name}</b><small>{LOAN_TYPES[l.type]} · {l.apr}% APR</small></span>
                    <span className="v"><b>{f.m(l.balance)}</b><small>{f.m(l.payment)}/mo</small></span>
                    <span className="foot">{l.balance <= 0 ? 'Paid off' : isStuck(l)
                      ? <em className="bad">{l.payment <= 0 ? 'No monthly payment set, so it’s never paid off' : `Never paid off at this payment: interest is ${f.m(interestNow)} a month`}</em>
                      : `Paid off in ${duration(one.months)} (${monthsFromNow(one.months, today)}) · ${f.r(one.interest)} interest · ${percentOf(interestNow, l.payment)}% of this month’s payment is interest`}</span>
                  </button></li>
                );
              })}
            </ul>
            {money.loans.some(l => l.balance > 0) && <Payoff f={f} money={money} base={base} fast={fast} extra={extra} setExtra={setExtra} setTip={setTip} />}
          </>}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Savings goals</h2><button type="button" className="btn btn-primary btn-sm" onClick={() => setGoalEdit('new')}>+ Add a goal</button></div>
        <div className="card-body">
          {!money.goals.length ? <Ghost kind="goals" text="No savings goals yet. Add one, like an emergency fund or a new laptop, and see when you’ll get there."/> :
            <ul className="cf-list">
              {money.goals.map(g => {
                const p = Math.min(100, percentOf(g.saved, g.target)), need = Math.max(0, g.target - g.saved), mo = g.monthly > 0 ? Math.ceil(need / g.monthly) : 0;
                return (
                  <li key={g.id}><button type="button" className="cf-item" aria-label={`Edit ${g.name}`} onClick={() => setGoalEdit(g)}>
                    <span className="t"><b>{g.name}</b><small>{f.r(g.saved)} of {f.r(g.target)}</small></span>
                    <span className="v"><b>{p}%</b><small>{g.monthly ? `${f.m(g.monthly)}/mo` : 'no monthly amount'}</small></span>
                    <span className="cf-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={`${g.name} progress`}><i style={{ width: `${p}%` }} /></span>
                    <span className="foot">{need <= 0 ? 'Goal reached.' : mo > 600 ? `${f.r(need)} to go · over 50 years at this rate` : mo ? `${f.r(need)} to go · about ${duration(mo)}, around ${monthsFromNow(mo, today)}` : `${f.r(need)} to go`}</span>
                  </button></li>
                );
              })}
            </ul>}
        </div>
      </section>

      <SafeToSave f={f} money={money} onSave={(next, msg) => { save(next); if (msg) toast(msg); }} />
      <NetWorth f={f} money={money} onEdit={setAssetEdit} bind={bind} />

      <section className="card">
        <div className="card-head"><h2>Words worth knowing</h2></div>
        <div className="card-body faq">
          <details><summary>APR (interest rate)</summary><div>The yearly cost of borrowing, as a percentage. A $1,000 balance at 24% APR costs about $20 a month in interest (24% ÷ 12 = 2% a month). The higher the APR, the more of each payment goes to interest instead of what you owe.</div></details>
          <details><summary>Why pay the highest rate first?</summary><div>Every extra dollar you put on a debt saves you that debt’s interest rate. Putting it on the highest rate saves the most. This is called the avalanche method. Paying the smallest balance first (the snowball method) costs a little more but gives quicker wins; both beat paying only the minimum.</div></details>
          <details><summary>Minimum payment</summary><div>The least a lender accepts each month. On credit cards it’s often just a little more than the interest, so paying only the minimum can take years and cost a lot. Vibling warns you when a payment doesn’t cover the interest at all.</div></details>
          <details><summary>The 50/30/20 guide</summary><div>A simple starting point: about half of take-home pay for needs (rent, bills, loan payments), 30% for wants (subscriptions, eating out, fun) and 20% for savings and paying down debt early. It’s a guide, not a rule.</div></details>
          <details><summary>Emergency fund</summary><div>Money set aside for surprises like a car repair or a lost job. A common goal is three to six months of your must-pay costs, kept somewhere easy to reach.</div></details>
          <details><summary>Subscription creep</summary><div>Small monthly charges that add up without you noticing. A $9.99 plan is about $120 a year. Vibling shows each one as a yearly cost so you can decide what’s worth it.</div></details>
        </div>
      </section>
      <p className="muted cf-note">Vibling gives general information to help you understand your money. It isn’t financial advice.</p>

      <TipBox tip={tip} />
      {flowEdit && <FlowDialog f={f} money={money} flow={flowEdit === 'new' ? null : flowEdit} onClose={() => setFlowEdit(null)} onSave={(next, name) => { save(next); if (name) toast(`${name} saved`); }} />}
      {loanEdit && <LoanDialog loan={loanEdit === 'new' ? null : loanEdit} onClose={() => setLoanEdit(null)}
        onSave={l => { save({ ...money, loans: upsert(money.loans, l) }); toast(`${l.name} saved`); }}
        onDelete={id => save({ ...money, loans: money.loans.filter(x => x.id !== id) })} />}
      {assetEdit && <AssetDialog asset={assetEdit === 'new' ? null : assetEdit} onClose={() => setAssetEdit(null)}
        onSave={a => { save({ ...money, assets: upsert(money.assets, a) }); toast(`${a.name} saved`); }}
        onDelete={id => save({ ...money, assets: money.assets.filter(x => x.id !== id) })} />}
      {goalEdit && <GoalDialog goal={goalEdit === 'new' ? null : goalEdit} onClose={() => setGoalEdit(null)}
        onSave={g => { save({ ...money, goals: upsert(money.goals, g) }); toast(`${g.name} saved`); }}
        onDelete={id => save({ ...money, goals: money.goals.filter(x => x.id !== id) })} />}
    </div>
  );
}
const upsert = <T extends { id: string }>(list: T[], x: T) => list.some(y => y.id === x.id) ? list.map(y => (y.id === x.id ? x : y)) : [...list, x];

/* ---------- income ---------- */
function IncomeField({ income, symbol, onChange }: { income: number; symbol: string; onChange: (v: number) => void }) {
  const [text, setText] = useState(income ? String(income) : '');
  const [bad, setBad] = useState(false);
  useEffect(() => { if (document.activeElement?.id !== 'cf-income') setText(income ? String(income) : ''); }, [income]);
  const commit = (raw: string) => {
    const v = raw.trim() ? dollarsIn(raw, 0, 1e8) : 0;
    if (v == null) { setBad(true); return; }
    setBad(false); onChange(v);
  };
  return (
    <label className="cf-income" htmlFor="cf-income">
      <span className="cf-income-label">Money coming in each month, after tax</span>
      <span className="cf-income-input"><b>{symbol}</b>
        <input id="cf-income" type="text" inputMode="decimal" autoComplete="off" spellCheck={false} placeholder="0" value={text} aria-invalid={bad}
          onChange={e => { setText(e.target.value); const v = dollarsIn(e.target.value, 0, 1e8); if (v != null || !e.target.value.trim()) { setBad(false); onChange(v ?? 0); } }}
          onBlur={e => commit(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }} />
      </span>
      <small className={bad ? 'error' : 'muted'}>{bad ? 'Type an amount like 3400, 3,400.50 or 3400 1/2.' : 'Your main pay, after tax. Add other money in below.'}</small>
    </label>
  );
}

/* ---------- plain words ---------- */
function plainWords(p: {
  f: Fmt; inc: number; committed: number; subs: number; bills: number; loanPay: number; saving: number; other: number; left: number; owed: number;
  base: Payoff; FT: ReturnType<typeof flowTotals>; money: Money; data: ReturnType<typeof useStore>['data']; today: string;
}): ReactNode[] {
  const { f, inc, committed, subs, bills, loanPay, saving, other, left, owed, base, FT, money, data } = p;
  const today = p.today as Parameters<typeof monthsFromNow>[1];
  const W: ReactNode[] = [];
  if (inc) {
    const spent = and(([[subs, 'subscriptions'], [bills, 'bills'], [loanPay, 'loan payments'], [saving, 'savings'], [other, 'other costs']] as [number, string][]).filter(x => x[0] > 0).map(x => `${f.m(x[0])} on ${x[1]}`)) || 'nothing yet';
    W.push(<>You bring in <b>{f.m(inc)}</b> a month. <b>{f.m(committed)}</b> ({percentOf(committed, inc)}%) is spoken for before you buy anything: {spent}.</>);
    W.push(left >= 0 ? <>That leaves <b>{f.m(left)}</b> a month for food, fun and everything else.</>
      : <>You’re spending <b>{f.m(-left)} more</b> each month than you bring in. Start with the biggest costs below{subs ? `: your subscriptions alone are ${f.m(subs * 12)} a year` : ''}.</>);
    const fixed = percentOf(subs + bills + loanPay, inc);
    W.push(fixed > 50 ? <>Bills, subscriptions and loans take <b>{fixed}%</b> of your income. A common guide (50/30/20) keeps must-pay costs near half, so there’s room to cut.</>
      : <>Bills, subscriptions and loans take <b>{fixed}%</b> of your income, within the common 50/30/20 guide of about half.</>);
    if (saving) W.push(<>You put <b>{saving / inc < 0.01 ? 'less than 1' : percentOf(saving, inc)}%</b> toward savings goals{percentOf(saving, inc) >= 20 ? ', which meets the 20% guide. Nice.' : '. The 50/30/20 guide suggests aiming for about 20% (savings plus extra debt payments).'}</>);
  } else W.push('Enter what comes in each month at the top, and Vibling will explain where it goes.');
  if (FT.items.length) {
    const big = [...FT.items].filter(x => x.dir === 'out').sort((a, b) => b.mo - a.mo)[0];
    W.push(<>Your other money in adds <b>{f.m(FT.inTot)}</b> a month and other money out takes <b>{f.m(FT.outTot)}</b>, so together they {FT.net >= 0 ? 'add' : 'take away'} <b>{f.m(Math.abs(FT.net))}</b> a month.{big ? ` The biggest is ${big.name} at ${f.m(big.mo)} a month (${f.r(big.mo * 12)} a year).` : ''}{!FT.baseIn && FT.items.some(x => x.unit === 'share') ? ' Shares of money in count once you add your income.' : ''}</>);
  }
  const reg = regularPayments(data.items, f.cur).filter(r => r.item.type === 'subscription').sort((a, b) => b.monthly - a.monthly);
  if (subs && reg[0]) W.push(<>Subscriptions cost <b>{f.m(subs)}</b> a month, which is <b>{f.r(subs * 12)} a year</b>. The biggest is {reg[0].item.title} at {f.m(reg[0].monthly)} a month.</>);
  const trials = data.items.filter(i => i.type === 'trial' && i.status === 'active' && i.amount > 0 && i.currency === f.cur);
  if (trials.length) {
    const trialMo = trials.reduce((s, t) => s + (t.cadence.unit === 'once' ? 0 : t.amount / 100 * (t.cadence.unit === 'year' ? 1 / 12 / t.cadence.every : t.cadence.unit === 'week' ? 52 / 12 / t.cadence.every : 1 / t.cadence.every)), 0);
    W.push(<>You have {trials.length} free trial{trials.length > 1 ? 's' : ''} running. Keeping {trials.length > 1 ? 'them all' : 'it'} would add <b>{f.m(trialMo)}</b> a month. My payments warns you before each one charges.</>);
  }
  if (money.loans.length) {
    const hi = [...money.loans].sort((a, b) => b.apr - a.apr)[0]!, st = money.loans.filter(isStuck);
    const noPay = st.filter(l => l.payment <= 0), grow = st.filter(l => l.payment > 0);
    if (noPay.length) W.push(<><b>Watch out:</b> {and(noPay.map(l => l.name))} {noPay.length > 1 ? 'have' : 'has'} no monthly payment, so {noPay.length > 1 ? 'they’re' : 'it’s'} never paid off. Tap {noPay.length > 1 ? 'each one' : 'it'} below and add what you pay each month.</>);
    if (grow.length) W.push(<><b>Watch out:</b> the payment on {and(grow.map(l => l.name))} doesn’t cover the interest, so the balance grows instead of shrinking. Pay more than {and(grow.map(l => f.m(l.balance * l.apr / 1200)))} a month to start paying it down.</>);
    if (!st.length) {
      if (owed <= 0) W.push('Every loan and card you’ve added is paid off. Nice work.');
      else W.push(<>You owe <b>{f.m(owed)}</b>. At your current payments you’ll be debt-free in <b>{duration(base.months)}</b> ({monthsFromNow(base.months, today)}){base.interest < 0.5 ? ', with no interest to pay.' : <> and pay about <b>{f.r(base.interest)}</b> in interest along the way.</>}</>);
    }
    if (hi.apr > 0 && hi.balance > 0 && (money.loans.length > 1 || hi.apr >= 10)) W.push(`${hi.name} has the highest rate (${hi.apr}% APR), so extra money goes furthest there. Every $100 on it saves about ${f.m(hi.apr)} a year in interest.`);
  }
  for (const g of money.goals.slice(0, 3)) {
    const need = g.target - g.saved;
    if (need <= 0) W.push(<>You’ve reached your <b>{g.name}</b> goal of {f.r(g.target)}.</>);
    else if (g.monthly > 0) {
      const mo = Math.ceil(need / g.monthly);
      W.push(mo > 600 ? <>At {f.m(g.monthly)} a month, your <b>{g.name}</b> goal ({f.r(g.target)}) would take over 50 years. Try adding more each month.</>
        : <>At {f.m(g.monthly)} a month, your <b>{g.name}</b> goal ({f.r(g.target)}) is {duration(mo)} away, around {monthsFromNow(mo, today)}.</>);
    } else W.push(<>Your <b>{g.name}</b> goal needs {f.r(need)} more. Add a monthly amount to see when you’ll get there.</>);
  }
  return W;
}

/* ---------- the next 12 months ---------- */
type Bind = ReturnType<typeof useTip>['bind'];
function monthLabel(d: string, long = false) {
  const [y, m] = d.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
}
function YearSection({ f, money, base, bind }: { f: Fmt; money: Money; base: Payoff; bind: Bind }) {
  const { data, today } = useStore();
  const Y = useMemo(() => yearAhead(data.items, money, base, today, f.cur), [data.items, money, base, today, f.cur]);
  const keys: Cat[] = ['once', 'subs', 'bills', 'loans'];
  const val = (b: (typeof Y)[number], k: Cat) => (b as unknown as Record<string, number>)[k] ?? 0;
  const tot = Y.map(b => keys.reduce((s, k) => s + val(b, k), 0)), all = tot.reduce((a, b) => a + b, 0), max = niceMax(Math.max(...tot));
  const used = keys.filter(k => Y.some(b => val(b, k) > 0));
  let words: ReactNode = null;
  if (all) {
    const hi = tot.indexOf(Math.max(...tot)), avg = all / 12, big = Y[hi]!.items.filter(x => x[1] >= avg * 0.25).sort((a, b) => b[1] - a[1])[0];
    words = <>Over the next 12 months you have <b>{f.r(all)}</b> in scheduled payments, about {f.m(avg)} a month. The heaviest month is <b>{monthLabel(Y[hi]!.start, true).split(' ')[0]}</b> at {f.m(tot[hi]!)}{big && tot[hi]! > avg * 1.15 ? `, mostly because of ${big[0]} (${f.m(big[1])})` : ''}.</>;
  }
  return (
    <section className="card">
      <div className="card-head"><h2>The next 12 months</h2><span className="muted cf-small">Scheduled payments only</span></div>
      <div className="card-body cf-stack">
        {!all ? <Ghost kind="cols" text="Add subscriptions, bills or loans to see the next 12 months, month by month." action={<a className="btn btn-sm" href="#/payments">Add payments</a>} /> : <>
          <Legend cats={used} />
          <div className="cf-cols" role="img" aria-label="Scheduled payments for each of the next 12 months">
            <div className="cf-axis">{[0, max / 2, max].map(t => <span key={t} style={{ bottom: `${t / max * 100}%` }}>{f.r(t)}</span>)}</div>
            <div className="cf-plot">
              {[0, max / 2, max].map(t => <i key={t} className="grid" style={{ bottom: `${t / max * 100}%` }} />)}
              {Y.map((b, i) => (
                <div key={b.start} className="cf-col" {...bind(<>
                  <b>{monthLabel(b.start, true)}</b>
                  {[...used].reverse().filter(k => val(b, k) > 0).map(k => <TipRow key={k} cat={k} label={CAT_NAME[k]} value={f.m(val(b, k))} />)}
                  <div className="cf-tr tot"><span>Total</span><b>{f.m(tot[i]!)}</b></div>
                </>)}>
                  <div className="stack" style={{ height: `${tot[i]! / max * 100}%` }}>{used.filter(k => val(b, k) > 0).map(k => <span key={k} style={{ flexGrow: val(b, k), background: COLOR[k] }} />)}</div>
                  <small>{monthLabel(b.start)}</small>
                </div>
              ))}
            </div>
          </div>
          <Table head={['Month', ...used.map(k => CAT_NAME[k]), 'Total']} rows={Y.map((b, i) => [monthLabel(b.start, true), ...used.map(k => f.m(val(b, k))), f.m(tot[i]!)])} />
          <p className="cf-expl">{words}</p>
        </>}
      </div>
    </section>
  );
}

/* ---------- biggest regular costs ---------- */
function TopCosts({ f, bind }: { f: Fmt; bind: Bind }) {
  const { data } = useStore();
  const rec = regularPayments(data.items, f.cur).sort((a, b) => b.monthly - a.monthly), top = rec.slice(0, 8), max = top[0]?.monthly || 0;
  const used: Cat[] = [...new Set(top.map(t => (t.item.type === 'subscription' ? 'subs' : 'bills') as Cat))].sort(a => (a === 'subs' ? -1 : 1));
  const subsList = rec.filter(t => t.item.type === 'subscription'), y = subsList.slice(0, 3).reduce((s, t) => s + t.monthly * 12, 0);
  return (
    <section className="card">
      <div className="card-head"><h2>Your biggest regular costs</h2><a className="btn btn-sm" href="#/payments">Manage payments</a></div>
      <div className="card-body cf-stack">
        {!top.length ? <Ghost kind="bars" text="Your biggest regular costs, ranked, show here once you add subscriptions or bills." /> : <>
          <Legend cats={used} />
          <ul className="cf-bars">
            {top.map(t => {
              const k: Cat = t.item.type === 'subscription' ? 'subs' : 'bills';
              return (
                <li key={t.item.id} {...bind(<><TipRow cat={k} label={t.item.title} value={`${f.m(t.monthly)} a month`} /><TipRow label="Per year" value={f.r(t.monthly * 12)} /></>)}>
                  <span className="lab">{t.item.title}</span>
                  <span className="bar"><i style={{ width: `${Math.max(2, t.monthly / max * 100)}%`, background: COLOR[k] }} /></span>
                  <b>{f.m(t.monthly)}<small>/mo</small></b>
                </li>
              );
            })}
          </ul>
          <Table head={['Payment', 'Type', 'Per month', 'Per year']} rows={top.map(t => [t.item.title, t.item.type === 'subscription' ? 'Subscription' : 'Bill', f.m(t.monthly), f.r(t.monthly * 12)])} />
          <p className="cf-expl">{subsList.length
            ? <>Shown as monthly amounts, so yearly plans compare fairly. Cancelling your top {Math.min(3, subsList.length)} subscription{subsList.length > 1 ? 's' : ''} would free up <b>{f.r(y)} a year</b>.</>
            : 'Shown as monthly amounts, so yearly bills compare fairly.'}</p>
        </>}
      </div>
    </section>
  );
}

/* ---------- pay it off faster ---------- */
function Payoff({ f, money, base, fast, extra, setExtra, setTip }: { f: Fmt; money: Money; base: Payoff; fast: Payoff; extra: number; setExtra: (n: number) => void; setTip: (t: Tip | null) => void }) {
  const { today } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const hi = [...money.loans].filter(l => l.balance > 0).sort((a, b) => b.apr - a.apr)[0];
  const H = 230, P = { l: 58, r: 16, t: 14, b: 28 }, show = extra > 0;
  const n = Math.min(Math.max(base.series.length, fast.series.length), base.never ? 121 : 601);
  const A = base.series.slice(0, n), B = show ? fast.series.slice(0, n) : null;
  const ymax = niceMax(Math.max(...A, ...(B ?? [0])));
  const x = (i: number) => P.l + (W - P.l - P.r) * i / Math.max(1, n - 1), y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / ymax);
  const path = (s: number[]) => s.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const step = n > 36 ? 12 : n > 12 ? 6 : 3, xt: number[] = []; for (let i = 0; i < n; i += step) xt.push(i);
  const label = (s: number[], txt: string, cls: string, dy = 0) => { const i = s.length - 1; return <text x={Math.min(x(i) + 6, W - P.r)} y={y(s[i]!) - 8 + dy} className={cls} textAnchor={x(i) > W - 120 ? 'end' : 'start'}>{txt}</text>; };
  const close = B && Math.abs(x(B.length - 1) - x(A.length - 1)) < 150 && Math.abs(y(B[B.length - 1]!) - y(A[A.length - 1]!)) < 18;
  const at = (i: number) => (i === 0 ? 'Now' : `In ${duration(i)}`);
  let words: ReactNode;
  if (!extra) words = base.never ? 'At these payments, at least one balance never reaches zero. Slide the extra amount to see what it takes.'
    : `Slide to see what an extra amount each month does. It goes to ${hi?.name ?? 'the highest rate'} first, and when a loan is paid off, its payment rolls into the next.`;
  else if (fast.never) words = `Even with ${f.r(extra)} extra a month, a balance keeps growing. Raise the payment on the loan marked in red.`;
  else {
    const sooner = base.never ? null : base.months - fast.months, saved = base.interest - fast.interest;
    words = <>With <b>{f.r(extra)} more a month</b> (put toward {hi?.name ?? 'the highest rate'} first), you’d be debt-free in <b>{duration(fast.months)}</b>, around {monthsFromNow(fast.months, today)}{sooner != null && sooner > 0 ? <>: <b>{duration(sooner)} sooner</b>, saving about <b>{f.r(saved)}</b> in interest</> : ''}.</>;
  }
  return (
    <div className="cf-payoff">
      <h3>Pay it off faster</h3>
      <label className="cf-slider"><span>Extra each month</span><input type="range" min={0} max={1000} step={10} value={extra} onChange={e => setExtra(+e.target.value)} /><output>{f.r(extra)}</output></label>
      <div ref={box} className="cf-line">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Total owed over time${show ? ', now and with extra payments' : ''}`}
          onPointerMove={e => {
            const r = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - P.l) / (W - P.l - P.r) * (n - 1))));
            setHover(i);
            setTip({ x: e.clientX, y: e.clientY, body: <><b>{at(i)} ({monthsFromNow(i, today)})</b><div className="cf-tr"><i className="ln now" /><span>Payments now</span><b>{f.m(A[i] ?? 0)}</b></div>{B && <div className="cf-tr"><i className="ln fast" /><span>With extra</span><b>{f.m(B[i] ?? 0)}</b></div>}</> });
          }}
          onPointerLeave={() => { setHover(null); setTip(null); }}>
          {[0, ymax / 2, ymax].map(t => <g key={t}><line className="gl" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} /><text className="ax" x={P.l - 8} y={y(t) + 4} textAnchor="end">{f.r(t)}</text></g>)}
          {xt.map(i => <text key={i} className="ax" x={x(i)} y={H - 8} textAnchor="middle">{i === 0 ? 'Now' : i % 12 === 0 ? `${i / 12}y` : `${i}m`}</text>)}
          <path className="ln now" d={path(A)} />
          {B && <path className="ln fast" d={path(B)} />}
          {label(A, base.never ? 'Payments now (never paid off)' : 'Payments now', 'lbl now')}
          {B && label(B, `With ${f.r(extra)} extra`, 'lbl fast', close ? -18 : 0)}
          {hover != null && <><line className="xh" x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} /><circle className="dot now" r={4} cx={x(hover)} cy={y(A[hover] ?? 0)} />{B && <circle className="dot fast" r={4} cx={x(hover)} cy={y(B[hover] ?? 0)} />}</>}
        </svg>
      </div>
      <Table head={['After', 'Payments now', ...(B ? ['With extra'] : [])]} rows={[...new Set([...xt, n - 1])].map(i => [i === 0 ? 'Now' : duration(i), f.m(A[i] ?? 0), ...(B ? [f.m(B[i] ?? 0)] : [])])} />
      <p className="cf-expl">{words}</p>
    </div>
  );
}

/* ---------- dialogs ---------- */
function FlowDialog({ f, money, flow, onClose, onSave }: { f: Fmt; money: Money; flow: Flow | null; onClose: () => void; onSave: (m: Money, name: string) => void }) {
  const [dir, setDir] = useState<Flow['dir']>(flow?.dir ?? 'out');
  const [name, setName] = useState(flow?.name ?? '');
  const [amt, setAmt] = useState(flow ? (flow.raw || (flow.unit === 'share' ? pctText(flow.amt) : String(flow.amt))) : '');
  const [unit, setUnit] = useState<Flow['unit']>(flow?.unit ?? 'usd');
  const [per, setPer] = useState<FlowPer>(flow?.per ?? 'month');
  const [auto, setAuto] = useState(false);
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);
  const r = readFlowAmount(amt, unit), sg = dir === 'in' ? '+' : '−';
  let preview: ReactNode = '';
  if ('err' in r) preview = amt.trim() ? <span className="error">{r.err}</span> : '';
  else if (unit === 'share') {
    const base = flowTotals(money, flow?.id).baseIn, as = r.kind === 'frac' || r.kind === 'mixed' ? `${r.raw.replace(/\s*\/\s*/g, '/')} = ${pctText(r.amt)}` : pctText(r.amt);
    preview = base ? <>= <b>{sg}{f.m(r.amt * base)}</b> a month ({as} of your {f.m(base)} money in)</> : `${as} of your money in. Add your pay at the top to see it in dollars.`;
  } else preview = <>= <b>{sg}{f.m(r.amt * FLOW_PER[per])}</b> a month{per !== 'month' ? ` (${f.m(r.amt)} ${FLOW_PER_NAME[per]})` : ''}</>;
  const onAmt = (v: string) => {
    setAmt(v);
    const p = parseAmount(v);
    if (!p) return;
    if (p.sign < 0) setDir('out'); else if (p.sign > 0) setDir('in');
    if (p.kind === 'pct' || (p.kind === 'frac' && p.v <= 1)) { if (unit !== 'share') { setUnit('share'); setAuto(true); } }
    else if (auto && (p.kind === 'mixed' || (p.kind === 'dec' && p.v > 1))) { setUnit('usd'); setAuto(false); }
  };
  const submit = (more: boolean) => {
    if ('err' in r) { setMsg(r.err); return; }
    if (!flow && money.flows.length >= 50) { setMsg('You can add up to 50. Combine some, like “Groceries” for all food shopping.'); return; }
    const item: Flow = { id: flow?.id ?? newMoneyId(), name: (name.trim() || (dir === 'in' ? 'Money in' : 'Money out')).slice(0, 40), dir, amt: r.amt, unit, per: unit === 'share' ? 'month' : per, raw: r.raw };
    onSave({ ...money, flows: upsert(money.flows, item) }, item.name);
    if (more) { setName(''); setAmt(''); setUnit('usd'); setPer('month'); setAuto(false); setMsg(`Saved ${item.name}. Add the next one.`); document.getElementById('cf-flow-name')?.focus(); }
    else onClose();
  };
  return (
    <Dialog title={`${flow ? 'Edit' : 'Add'} money ${dir === 'in' ? 'in' : 'out'}`} onClose={onClose} onSubmit={() => submit(false)}
      footer={<>
        {flow && <button type="button" className="btn btn-danger" onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 4000); return; } onSave({ ...money, flows: money.flows.filter(x => x.id !== flow.id) }, ''); onClose(); }}>{armed ? 'Press again to delete' : 'Delete'}</button>}
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {!flow && <button type="button" className="btn" onClick={() => submit(true)}>Save and add another</button>}
        <button type="submit" className="btn btn-primary">Save</button>
      </>}>
      <div className="seg full" role="group" aria-label="Money in or out">
        <button type="button" aria-pressed={dir === 'in'} onClick={() => setDir('in')}>+ Money in</button>
        <button type="button" aria-pressed={dir === 'out'} onClick={() => setDir('out')}>− Money out</button>
      </div>
      <label className="field"><span>Name</span><input id="cf-flow-name" data-autofocus className="input" maxLength={40} autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="row2">
        <label className="field"><span>Amount</span><input className="input tnum" type="text" autoComplete="off" spellCheck={false} value={amt} onChange={e => onAmt(e.target.value)} aria-invalid={!!amt.trim() && 'err' in r} />
          <span className="hint">45.50, 12 1/2, 1/3 or 15%</span></label>
        <label className="field"><span>Counts as</span><select className="select" value={unit} onChange={e => { setUnit(e.target.value as Flow['unit']); setAuto(false); }}><option value="usd">Dollars</option><option value="share">Share of money in</option></select></label>
      </div>
      {unit === 'usd' && <label className="field"><span>How often</span><select className="select" value={per} onChange={e => setPer(e.target.value as FlowPer)}>{(Object.keys(FLOW_PER_NAME) as FlowPer[]).map(k => <option key={k} value={k}>{FLOW_PER_NAME[k][0]!.toUpperCase() + FLOW_PER_NAME[k].slice(1)}</option>)}</select></label>}
      <p className="cf-preview" aria-live="polite">{preview}</p>
      {msg && <p className="hint" role="status">{msg}</p>}
    </Dialog>
  );
}

function LoanDialog({ loan, onClose, onSave, onDelete }: { loan: Loan | null; onClose: () => void; onSave: (l: Loan) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(loan?.name ?? '');
  const [type, setType] = useState<LoanType>(loan?.type ?? 'student');
  const [bal, setBal] = useState(loan ? String(loan.balance) : '');
  const [apr, setApr] = useState(loan ? String(loan.apr) : '');
  const [pay, setPay] = useState(loan ? String(loan.payment) : '');
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);
  const submit = () => {
    const n = name.trim() || LOAN_TYPES[type];
    const b = dollarsIn(bal), a = rateIn(apr), p = dollarsIn(pay);
    if (b == null || a == null || p == null) { setMsg('Fill in the amount owed, the rate (0 if none, up to 999%) and the monthly payment.'); return; }
    onSave({ id: loan?.id ?? newMoneyId(), name: n.slice(0, 40), type, balance: b, apr: a, payment: p }); onClose();
  };
  return (
    <Dialog title={loan ? 'Edit a loan or card' : 'Add a loan or card'} onClose={onClose} onSubmit={submit}
      footer={<>{loan && <button type="button" className="btn btn-danger" onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 4000); return; } onDelete(loan.id); onClose(); }}>{armed ? 'Press again to delete' : 'Delete'}</button>}
        <span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">Save</button></>}>
      <label className="field"><span>Name</span><input data-autofocus className="input" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="field"><span>Type</span><select className="select" value={type} onChange={e => { const t = e.target.value as LoanType; if (!name.trim() || Object.values(LOAN_TYPES).includes(name)) setName(LOAN_TYPES[t]); setType(t); }}>
        {(Object.keys(LOAN_TYPES) as LoanType[]).map(k => <option key={k} value={k}>{LOAN_TYPES[k]}</option>)}</select></label>
      <div className="row2">
        <label className="field"><span>Amount owed</span><input className="input tnum" inputMode="decimal" value={bal} onChange={e => setBal(e.target.value)} /></label>
        <label className="field"><span>Interest rate (APR %)</span><input className="input tnum" inputMode="decimal" value={apr} onChange={e => setApr(e.target.value)} /></label>
      </div>
      <label className="field"><span>Monthly payment</span><input className="input tnum" inputMode="decimal" value={pay} onChange={e => setPay(e.target.value)} /></label>
      {msg && <p className="error" role="status">{msg}</p>}
    </Dialog>
  );
}

function GoalDialog({ goal, onClose, onSave, onDelete }: { goal: Goal | null; onClose: () => void; onSave: (g: Goal) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [saved, setSaved] = useState(goal ? String(goal.saved) : '');
  const [monthly, setMonthly] = useState(goal ? String(goal.monthly) : '');
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);
  const submit = () => {
    if (!name.trim()) { setMsg('Give it a name.'); return; }
    const t = dollarsIn(target), s = dollarsIn(saved || '0'), m = dollarsIn(monthly || '0');
    if (!t) { setMsg('Enter how much the goal is.'); return; }
    if (s == null || m == null) { setMsg('Check the amounts.'); return; }
    onSave({ id: goal?.id ?? newMoneyId(), name: name.trim().slice(0, 40), target: t, saved: s, monthly: m }); onClose();
  };
  return (
    <Dialog title={goal ? 'Edit a savings goal' : 'Add a savings goal'} onClose={onClose} onSubmit={submit}
      footer={<>{goal && <button type="button" className="btn btn-danger" onClick={() => { if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 4000); return; } onDelete(goal.id); onClose(); }}>{armed ? 'Press again to delete' : 'Delete'}</button>}
        <span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">Save</button></>}>
      <label className="field"><span>Name</span><input data-autofocus className="input" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="row2">
        <label className="field"><span>Goal</span><input className="input tnum" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} /></label>
        <label className="field"><span>Saved so far</span><input className="input tnum" inputMode="decimal" value={saved} onChange={e => setSaved(e.target.value)} /></label>
      </div>
      <label className="field"><span>Adding each month</span><input className="input tnum" inputMode="decimal" value={monthly} onChange={e => setMonthly(e.target.value)} /></label>
      {msg && <p className="error" role="status">{msg}</p>}
    </Dialog>
  );
}

/* ---------- empty charts: a faded picture of what will appear, with the one step that fills it ---------- */
const GHOST_COLS = [52, 58, 55, 61, 57, 64, 60, 66, 63, 58, 62, 68];
function Ghost({ kind, text, action }: { kind: 'split' | 'cols' | 'bars' | 'line' | 'goals'; text: string; action?: ReactNode }) {
  return (
    <div className={`cf-ghost cf-ghost-${kind}`}>
      <div className="cf-ghost-art" aria-hidden="true">
        {kind === 'split' && <><div className="g-split">{[34, 22, 14, 10, 20].map((w, i) => <i key={i} style={{ flexGrow: w }} />)}</div>
          <div className="g-key">{[0, 1, 2, 3].map(i => <i key={i} />)}</div></>}
        {kind === 'cols' && <div className="g-cols">{GHOST_COLS.map((h, i) => <i key={i} style={{ height: `${h}%` }}><b style={{ height: `${38 + (i % 3) * 6}%` }} /></i>)}</div>}
        {kind === 'bars' && <div className="g-bars">{[92, 70, 54, 40, 26].map(w => <i key={w}><b style={{ width: `${w}%` }} /></i>)}</div>}
        {kind === 'line' && <svg className="g-line" viewBox="0 0 300 90" preserveAspectRatio="none"><path d="M0 12 C 90 20, 160 50, 300 86" /><path className="fast" d="M0 12 C 60 26, 110 62, 200 86" /></svg>}
        {kind === 'goals' && <div className="g-goals">{[72, 35].map(w => <i key={w}><b style={{ width: `${w}%` }} /></i>)}</div>}
      </div>
      <div className="cf-ghost-cta"><p>{text}</p>{action}</div>
    </div>
  );
}

/* ---------- net worth: what you have minus what you owe, month by month ---------- */
function NetWorth({ f, money, onEdit, bind }: { f: Fmt; money: Money; onEdit: (a: Asset | 'new') => void; bind: Bind }) {
  const a = assetsTotal(money), d = debtsTotal(money), net = a - d;
  const pts = money.worth.map(w => ({ m: w.m, v: w.a - w.d, a: w.a, d: w.d }));
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el); return () => ro.disconnect();
  }, [pts.length > 1]);
  const first = pts[0], change = first && pts.length > 1 ? net - first.v : 0;
  const H = 170, P = { l: 58, r: 16, t: 12, b: 26 };
  const lo = Math.min(0, ...pts.map(p => p.v)), hi = niceMax(Math.max(1, ...pts.map(p => p.v)));
  const x = (i: number) => P.l + (W - P.l - P.r) * i / Math.max(1, pts.length - 1), y = (v: number) => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo || 1));
  const ml = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleString(undefined, { month: 'short', year: '2-digit' });
  return (
    <section className="card nw">
      <div className="card-head"><h2>Net worth</h2><button type="button" className="btn btn-primary btn-sm" onClick={() => onEdit('new')}>+ Add an account</button></div>
      <div className="card-body cf-stack">
        <div className="nw-head">
          <div className="nw-big"><span>Net worth</span><b className={net < 0 ? 'neg' : ''}><Amount major={net} currency={f.cur} /></b>
            {pts.length > 1 && <small className={change >= 0 ? 'pos' : 'neg'}>{change >= 0 ? '▲' : '▼'} {f.m(Math.abs(change))} since {ml(first!.m)}</small>}</div>
          <dl className="nw-split"><div><dt>What you have</dt><dd className="tnum">{f.m(a)}</dd></div><div><dt>What you owe</dt><dd className="tnum">− {f.m(d)}</dd></div></dl>
        </div>
        {pts.length > 1 ? (
          <div ref={box} className="cf-line">
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Net worth by month, from ${f.m(first!.v)} to ${f.m(net)}`}
              onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - r.left - P.l) / (W - P.l - P.r) * (pts.length - 1))))); }}
              onPointerLeave={() => setHover(null)}>
              {[lo, (lo + hi) / 2, hi].map(t => <g key={t}><line className="gl" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} /><text className="ax" x={P.l - 8} y={y(t) + 4} textAnchor="end">{f.r(t)}</text></g>)}
              {pts.map((p, i) => (i === 0 || i === pts.length - 1 || pts.length <= 8) && <text key={p.m} className="ax" x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}>{ml(p.m)}</text>)}
              <path className="ln nwl" d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')} />
              {pts.map((p, i) => <circle key={p.m} className="dot nwl" r={hover === i ? 5 : 4} cx={x(i)} cy={y(p.v)} {...bind(<><b>{ml(p.m)}</b><TipRow label="Have" value={f.m(p.a)} /><TipRow label="Owe" value={f.m(p.d)} /><TipRow label="Net worth" value={f.m(p.v)} /></>)} />)}
              {hover != null && <line className="xh" x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} />}
            </svg>
          </div>
        ) : <p className="muted">{money.assets.length || money.loans.length ? 'Vibling saves your net worth once a month when you update it here, so the chart grows from next month.' : 'Add checking, savings, investments or a home. Loans and cards from below count as what you owe.'}</p>}
        {money.assets.length > 0 && <ul className="cf-list">{money.assets.map(x => (
          <li key={x.id}><button type="button" className="cf-item" aria-label={`Edit ${x.name}`} onClick={() => onEdit(x)}>
            <span className="t"><b>{x.name}</b><small>{ASSET_KINDS[x.kind]}</small></span><span className="v"><b>{f.m(x.value)}</b></span>
          </button></li>))}</ul>}
        {pts.length > 1 && <Table head={['Month', 'Have', 'Owe', 'Net worth']} rows={pts.map(p => [ml(p.m), f.m(p.a), f.m(p.d), f.m(p.v)])} />}
      </div>
    </section>
  );
}

function AssetDialog({ asset, onClose, onSave, onDelete }: { asset: Asset | null; onClose: () => void; onSave: (a: Asset) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(asset?.name ?? '');
  const [kind, setKind] = useState<AssetKind>(asset?.kind ?? 'cash');
  const [value, setValue] = useState(asset ? String(asset.value) : '');
  const v = dollarsIn(value, 0, 1e9);
  const ok = name.trim() && v != null;
  return (
    <Dialog title={asset ? `Edit ${asset.name}` : 'Add an account'} onClose={onClose} onSubmit={() => { if (ok) { onSave({ id: asset?.id ?? newMoneyId(), name: name.trim(), kind, value: v! }); onClose(); } }}
      footer={<>{asset && <button type="button" className="btn btn-danger" onClick={() => { onDelete(asset.id); onClose(); }}>Delete</button>}<span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={!ok}>Save</button></>}>
      <label className="field"><span>Name</span><input className="input" data-autofocus maxLength={40} value={name} placeholder="Everyday checking" onChange={e => setName(e.target.value)} /></label>
      <label className="field"><span>Type</span><select className="select" value={kind} onChange={e => setKind(e.target.value as AssetKind)}>{Object.entries(ASSET_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="field"><span>Current value</span><input className="input tnum" inputMode="decimal" value={value} placeholder="2,500" onChange={e => setValue(e.target.value)} />
        <small className="hint">{kind === 'cash' ? 'Checking and cash count toward “safe to move today”.' : 'An estimate is fine. Update it whenever you like.'}</small></label>
    </Dialog>
  );
}

/* ---------- safe to save ---------- */
function SafeToSave({ f, money, onSave }: { f: Fmt; money: Money; onSave: (m: Money, msg: string) => void }) {
  const { data, today } = useStore();
  const s = useMemo(() => safeNumbers(data, today), [data, today]);
  const fmtD = useFmt();
  const goal = money.goals.find(g => g.saved < g.target);
  return (
    <section className="card sts">
      <div className="card-head"><h2>Safe to save</h2></div>
      <div className="card-body cf-stack">
        {!s.pic.inc ? <p className="muted">Add your monthly take-home pay at the top, and this works out how much can go to savings without risking an overdraft.</p> : <>
          <div className="sts-grid">
            <div className="sts-tile"><span>Each month</span><b><Amount major={s.monthly} currency={f.cur} /></b>
              <small>{f.m(s.pic.left)} left over − {f.m(s.buffer)} wiggle room</small></div>
            <div className="sts-tile"><span>Right now, from checking</span><b>{s.hasCash ? <Amount major={s.now} currency={f.cur} /> : '—'}</b>
              <small>{s.hasCash ? `${f.m(s.cash)} − ${f.m(s.dueBeforePay)} due by ${fmtD.date(s.pay)} − ${f.m(s.cushion)} cushion` : 'Add a checking account under Net worth'}</small></div>
          </div>
          <label className="cf-slider"><span>Cushion to keep in checking</span>
            <input type="range" min={0} max={6} step={0.5} value={money.cushion} onChange={e => onSave({ ...money, cushion: +e.target.value }, '')} />
            <output className="tnum">{money.cushion} mo</output></label>
          <p className="cf-expl">The cushion is {money.cushion} month{money.cushion === 1 ? '' : 's'} of regular costs ({f.m(s.cushion)}) that stays put for surprises. Wiggle room is 10% of regular costs (at least $25) for price rises. “Left over” only knows what you’ve entered: add groceries, gas and other spending under “Other money in and out” for a truer number.</p>
          {s.monthly > 0 && (goal
            ? <button type="button" className="btn btn-primary" onClick={() => onSave({ ...money, goals: money.goals.map(g => (g.id === goal.id ? { ...g, monthly: g.monthly + s.monthly } : g)) }, `Added ${f.m(s.monthly)}/mo to ${goal.name}`)}>
              <I.Piggy />Add {f.m(s.monthly)}/mo to “{goal.name}”</button>
            : <button type="button" className="btn btn-primary" onClick={() => onSave({ ...money, goals: [...money.goals, { id: newMoneyId(), name: 'High-yield savings', target: Math.max(1000, Math.round(s.pic.committed * 3 / 100) * 100), saved: 0, monthly: s.monthly }] }, 'Savings goal added')}>
              <I.Piggy />Start a high-yield savings goal at {f.m(s.monthly)}/mo</button>)}
        </>}
      </div>
    </section>
  );
}

/* ---------- category budgets ---------- */
function Budgets({ f }: { f: Fmt }) {
  const { data } = useStore();
  const { open } = useUi();
  const rows = budgetRows(data.categories, data.items.filter(i => i.currency === f.cur), f.cur).filter(r => r.cap > 0);
  if (!data.categories.length && !data.rules.length) return null;
  return (
    <section className="card">
      <div className="card-head"><h2>Category budgets</h2><button type="button" className="btn btn-sm" onClick={() => open({ kind: 'rules' })}><I.Wand />Categories & rules</button></div>
      <div className="card-body">
        {!rows.length ? <p className="muted">No caps set yet. Add a monthly cap to a category to see it here.</p> :
          <ul className="budget-list">{rows.map(r => (
            <li key={r.name} className={r.over ? 'over' : ''}>
              <div className="bl-top"><b>{r.name}</b><span className="tnum muted">{formatMoney(r.spent, f.cur)} of {formatMoney(r.cap, f.cur)}{r.over && <b className="neg"> · over by {formatMoney(r.spent - r.cap, f.cur)}</b>}</span></div>
              <div className="bar" role="meter" aria-valuemin={0} aria-valuemax={r.cap} aria-valuenow={r.spent} aria-label={`${r.name}: ${Math.round(r.pct * 100)}% of the monthly cap`}><i style={{ width: `${Math.min(100, r.pct * 100)}%` }} /></div>
            </li>))}</ul>}
      </div>
    </section>
  );
}
