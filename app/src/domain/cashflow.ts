/**
 * Cash flow: income, other money in and out, loans with a payoff planner, savings goals,
 * and how the tracked payments fit in. Ported from the classic site so saved numbers carry over.
 *
 * Unlike PaymentItem amounts (integer cents), cash flow amounts are dollars with two decimals,
 * as the classic site stored them. Everything here is plain functions over plain data.
 */
import { addMonths, compare, endOfMonth, startOfMonth } from './dates';
import { monthlyEquivalent } from './recurrence';
import { eventsBetween } from './selectors';
import type { PaymentItem, PlainDate } from './types';

export type FlowPer = 'week' | 'biweek' | 'twice' | 'month' | 'year';
export interface Flow { id: string; name: string; dir: 'in' | 'out'; amt: number; unit: 'usd' | 'share'; per: FlowPer; raw: string }
export type LoanType = 'student' | 'car' | 'card' | 'home' | 'personal' | 'other';
export interface Loan { id: string; name: string; type: LoanType; balance: number; apr: number; payment: number }
export interface Goal { id: string; name: string; target: number; saved: number; monthly: number }
export type AssetKind = 'cash' | 'savings' | 'invest' | 'retire' | 'property' | 'other';
export interface Asset { id: string; name: string; kind: AssetKind; value: number }
/** Net worth at the end of a month ("2026-12"), recorded whenever assets or loans change. */
export interface WorthPoint { m: string; a: number; d: number }
export interface Money { income: number; flows: Flow[]; loans: Loan[]; goals: Goal[]; assets: Asset[]; worth: WorthPoint[]; cushion: number }

export const LOAN_TYPES: Record<LoanType, string> = { student: 'Student loan', car: 'Car loan', card: 'Credit card', home: 'Mortgage', personal: 'Personal loan', other: 'Other' };
export const FLOW_PER: Record<FlowPer, number> = { week: 52 / 12, biweek: 26 / 12, twice: 2, month: 1, year: 1 / 12 };
export const FLOW_PER_NAME: Record<FlowPer, string> = { week: 'every week', biweek: 'every 2 weeks', twice: 'twice a month', month: 'every month', year: 'every year' };

export const ASSET_KINDS: Record<AssetKind, string> = { cash: 'Checking / cash', savings: 'Savings', invest: 'Investments', retire: 'Retirement', property: 'Home or car', other: 'Other' };
export const emptyMoney = (): Money => ({ income: 0, flows: [], loans: [], goals: [], assets: [], worth: [], cushion: 1 });
const uid = () => Math.random().toString(36).slice(2, 10);
const num = (v: unknown, lo = 0, hi = 1e9): number | null => {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

/** Anything money-shaped (including the classic site's saved numbers) into a valid Money. */
export function normalizeMoney(v: unknown): Money {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const o = emptyMoney();
  o.income = num(r.income) ?? 0;
  const arr = (x: unknown, max: number) => (Array.isArray(x) ? x.slice(0, max) : []) as Record<string, unknown>[];
  for (const f of arr(r.flows, 50)) {
    if (!f || typeof f !== 'object') continue;
    const unit = f.unit === 'share' ? 'share' : 'usd';
    const a = unit === 'share' ? Math.round(Number(f.amt) * 1e6) / 1e6 : num(f.amt, 0, 1e7);
    if (a == null || !(a > 0) || (unit === 'share' && a > 1)) continue;
    o.flows.push({ id: String(f.id || uid()), name: String(f.name || 'Money').slice(0, 40), dir: f.dir === 'in' ? 'in' : 'out', amt: a, unit,
      per: (String(f.per) in FLOW_PER ? f.per : 'month') as FlowPer, raw: String(f.raw ?? '').slice(0, 24) });
  }
  for (const l of arr(r.loans, 30)) {
    if (!l || typeof l !== 'object') continue;
    const b = num(l.balance), a = num(l.apr, 0, 999), p = num(l.payment);
    if (b == null || a == null || p == null) continue;
    o.loans.push({ id: String(l.id || uid()), name: String(l.name || 'Loan').slice(0, 40), type: (String(l.type) in LOAN_TYPES ? l.type : 'other') as LoanType, balance: b, apr: a, payment: p });
  }
  for (const g of arr(r.goals, 30)) {
    if (!g || typeof g !== 'object') continue;
    const t = num(g.target);
    if (t == null) continue;
    o.goals.push({ id: String(g.id || uid()), name: String(g.name || 'Goal').slice(0, 40), target: t, saved: num(g.saved) ?? 0, monthly: num(g.monthly) ?? 0 });
  }
  for (const a of arr(r.assets, 40)) {
    if (!a || typeof a !== 'object') continue;
    const v = num(a.value);
    if (v == null) continue;
    o.assets.push({ id: String(a.id || uid()), name: String(a.name || 'Account').slice(0, 40), kind: (String(a.kind) in ASSET_KINDS ? a.kind : 'other') as AssetKind, value: v });
  }
  for (const w of arr(r.worth, 120)) {
    if (!w || typeof w !== 'object' || !/^\d{4}-\d{2}$/.test(String(w.m))) continue;
    const a = num(w.a), d = num(w.d);
    if (a != null && d != null) o.worth.push({ m: String(w.m), a, d });
  }
  o.worth.sort((x, y) => (x.m < y.m ? -1 : 1));
  o.cushion = num(r.cushion, 0, 12) ?? 1;
  return o;
}
export const newMoneyId = uid;

/* ---------- net worth: what you have minus what you owe, with one point per month ---------- */
export const assetsTotal = (m: Money) => m.assets.reduce((s, a) => s + a.value, 0);
export const debtsTotal = (m: Money) => m.loans.reduce((s, l) => s + l.balance, 0);
/** Record this month's net worth (replacing an earlier point for the same month). Call after assets or loans change. */
export function withWorthPoint(m: Money, today: PlainDate): Money {
  if (!m.assets.length && !m.loans.length && !m.worth.length) return m;
  const key = today.slice(0, 7), a = assetsTotal(m), d = debtsTotal(m);
  const last = m.worth[m.worth.length - 1];
  if (last && last.m === key && last.a === a && last.d === d) return m;
  return { ...m, worth: [...m.worth.filter(w => w.m !== key), { m: key, a, d }].sort((x, y) => (x.m < y.m ? -1 : 1)).slice(-60) };
}

/* ---------- the monthly picture used by Cash flow and the Advisor (dollars) ---------- */
export function monthlyPicture(items: PaymentItem[], m: Money, currency: string) {
  const regular = regularPayments(items, currency);
  const subs = regular.filter(r => r.item.type === 'subscription').reduce((s, r) => s + r.monthly, 0);
  const bills = regular.filter(r => r.item.type === 'bill').reduce((s, r) => s + r.monthly, 0);
  const loanPay = m.loans.reduce((s, l) => s + (l.balance > 0 ? l.payment : 0), 0);
  const saving = m.goals.reduce((s, g) => s + (g.saved < g.target ? g.monthly : 0), 0);
  const FT = flowTotals(m);
  const other = FT.outTot, committed = subs + bills + loanPay + saving + other, inc = FT.totalIn;
  return { regular, subs, bills, loanPay, saving, FT, other, committed, inc, left: inc - committed, owed: debtsTotal(m) };
}

/**
 * How much can go to savings without risking an overdraft.
 * - Each month: what's left after regular costs, minus a small buffer (10% of regular costs, at least $25) for price
 *   rises and surprises. Rounded down to $5.
 * - Right now: checking/cash, minus what's due before the next payday, minus a cushion of `cushion` months of
 *   regular costs that stays in checking. Rounded down to $5.
 */
export function safeToSave(p: { left: number; committed: number; cash: number; dueBeforePay: number; cushion: number }) {
  const buffer = Math.max(25, p.committed * 0.1);
  const cushion = p.committed * p.cushion;
  const down5 = (n: number) => Math.max(0, Math.floor(n / 5) * 5);
  return { monthly: down5(p.left - buffer), now: down5(p.cash - p.dueBeforePay - cushion), buffer, cushion };
}

/* ---------- amounts as people type them: 45, 45.50, $1,200, -30, +30, (30), 12 1/2, 3/4, 15% ---------- */
export interface Parsed { v: number; sign: -1 | 0 | 1; kind: 'dec' | 'frac' | 'mixed' | 'pct' }
export function parseAmount(raw: string): Parsed | null {
  let t = String(raw ?? '').trim().toLowerCase().replace(/[$,]/g, '')
    .replace(/\b(dollars?|usd|bucks|of (my |your |the )?(income|money in|pay|paycheck))\b/g, '').replace(/\s+/g, ' ').trim();
  let sign: Parsed['sign'] = 0;
  if (/^\(.*\)$/.test(t)) { sign = -1; t = t.slice(1, -1).trim(); }
  if (/^[-\u2212\u2013]/.test(t)) { sign = -1; t = t.slice(1).trim(); } else if (t[0] === '+') { sign = 1; t = t.slice(1).trim(); }
  let m: RegExpMatchArray | null, v: number, kind: Parsed['kind'];
  if ((m = t.match(/^(.+?)\s*(%|percent|pct)$/))) {
    const q = parseAmount(m[1]!);
    if (!q || q.sign || q.kind === 'pct') return null;
    v = q.v / 100; kind = 'pct';
  } else if ((m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/))) {
    if (!+m[3]!) return null;
    v = +m[1]! + +m[2]! / +m[3]!; kind = 'mixed';
  } else if ((m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/))) {
    if (!+m[2]!) return null;
    v = +m[1]! / +m[2]!; kind = 'frac';
  } else if ((m = t.match(/^(\d+(?:\.\d*)?|\.\d+)$/))) {
    v = +m[1]!; kind = 'dec';
  } else return null;
  return Number.isFinite(v) ? { v, sign, kind } : null;
}
/** A plain, non-negative dollar amount (no percentages). */
export const dollarsIn = (v: string, lo = 0, hi = 1e9) => { const p = parseAmount(v); return !p || p.kind === 'pct' || p.sign < 0 ? null : num(p.v, lo, hi); };
/** An interest rate: "5.5", "5.5%" or "22 9/10". */
export const rateIn = (v: string) => { const p = parseAmount(v); return !p || p.sign < 0 ? null : num(p.kind === 'pct' ? p.v * 100 : p.v, 0, 999); };
export const pctText = (a: number) => `${Math.round(a * 1000) / 10}%`;
export const shareText = (f: Pick<Flow, 'raw' | 'amt'>) => (/\//.test(f.raw) ? `${f.raw.replace(/\s*\/\s*/g, '/')} (${pctText(f.amt)})` : pctText(f.amt));

/** Read the amount field of the money in/out form. */
export function readFlowAmount(raw: string, unit: Flow['unit']): { amt: number; kind: Parsed['kind']; raw: string } | { err: string } {
  const text = raw.trim(), p = parseAmount(text);
  if (!p) return { err: text ? 'Type an amount like 45.50, 12 1/2, 3/4 or 15%.' : 'Enter an amount.' };
  let amt: number;
  if (unit === 'share') {
    amt = p.kind === 'dec' ? (p.v <= 1 ? p.v : p.v / 100) : p.v;
    if (!(amt > 0) || amt > 1) return { err: 'A share of money in must be more than 0% and no more than 100%.' };
    amt = Math.round(amt * 1e6) / 1e6;
  } else {
    if (p.kind === 'pct') return { err: 'Percentages are a share of money in. Choose “Share of money in”.' };
    amt = Math.round(p.v * 100) / 100;
    if (!(amt > 0) || amt > 1e7) return { err: 'Enter an amount above $0.' };
  }
  const clean = text.replace(/^[-+\u2212\u2013(]\s*/, '').replace(/\)$/, '')
    .replace(/\s*\b(dollars?|usd|bucks|of (my |your |the )?(income|money in|pay|paycheck))\b/gi, '').trim().slice(0, 24);
  return { amt, kind: p.kind, raw: clean };
}

/* ---------- other money in and out. A share is of the money in that's in dollars (pay plus dollar entries), so nothing counts itself ---------- */
export interface FlowRow extends Flow { mo: number }
export function flowTotals(m: Money, skipId?: string) {
  const L = m.flows.filter(f => f.id !== skipId), usd = (f: Flow) => f.amt * (FLOW_PER[f.per] ?? 1);
  const baseIn = m.income + L.filter(f => f.dir === 'in' && f.unit === 'usd').reduce((s, f) => s + usd(f), 0);
  const items: FlowRow[] = L.map(f => ({ ...f, mo: f.unit === 'share' ? f.amt * baseIn : usd(f) }));
  const inTot = items.filter(f => f.dir === 'in').reduce((s, f) => s + f.mo, 0);
  const outTot = items.filter(f => f.dir === 'out').reduce((s, f) => s + f.mo, 0);
  return { items, baseIn, inTot, outTot, net: inTot - outTot, totalIn: m.income + inTot };
}

/* ---------- debt payoff, month by month. Extra money goes to the highest rate first; a paid-off loan's payment rolls into the next ---------- */
export interface Payoff { months: number; interest: number; series: number[]; done: Record<string, number>; never: boolean }
export function simulate(loans: Loan[], extra: number, max = 600): Payoff {
  const L = loans.filter(l => l.balance > 0).map(l => ({ ...l, b: l.balance }));
  const series = [L.reduce((s, l) => s + l.b, 0)];
  let interest = 0, m = 0;
  const done: Record<string, number> = {};
  while (L.some(l => l.b > 0.005) && m < max) {
    m++;
    let pool = extra;
    for (const l of L) if (l.b > 0.005) { const i = l.b * l.apr / 1200; l.b += i; interest += i; }
    for (const l of L) {
      if (l.b > 0.005) { const p = Math.min(l.payment, l.b); l.b -= p; if (extra > 0) pool += l.payment - p; }
      else if (extra > 0) pool += l.payment;
    }
    if (pool > 0) for (const l of L.filter(x => x.b > 0.005).sort((a, b) => b.apr - a.apr || a.b - b.b)) {
      const p = Math.min(pool, l.b); l.b -= p; pool -= p; if (pool <= 0) break;
    }
    for (const l of L) if (l.b <= 0.005 && !done[l.id]) done[l.id] = m;
    series.push(Math.max(0, L.reduce((s, l) => s + Math.max(0, l.b), 0)));
  }
  return { months: m, interest, series, done, never: m >= max };
}
/** The payment doesn't cover the interest (or there's no payment), so the balance never shrinks. */
export const isStuck = (l: Loan) => l.balance > 0 && (l.apr > 0 ? l.payment <= l.balance * l.apr / 1200 + 0.005 : l.payment <= 0);

/* ---------- tracked payments in monthly terms ---------- */
export type Cat = 'subs' | 'bills' | 'loans' | 'save' | 'other' | 'once' | 'left';
export const CAT_NAME: Record<Cat, string> = { subs: 'Subscriptions', bills: 'Bills', loans: 'Loan payments', save: 'Savings', other: 'Other money out', once: 'One-time', left: 'Left over' };

export interface Regular { item: PaymentItem; monthly: number }
/** Active recurring subscriptions and bills in `currency`, as monthly dollars. */
export function regularPayments(items: PaymentItem[], currency: string): Regular[] {
  return items
    .filter(i => i.status === 'active' && i.type !== 'trial' && i.cadence.unit !== 'once' && i.amount > 0 && i.currency === currency)
    .map(item => ({ item, monthly: monthlyEquivalent(item.amount, item.cadence) / 100 }));
}

/* ---------- the year ahead: scheduled charges per calendar month, this month and the next 11 ---------- */
export interface MonthBucket { start: PlainDate; subs: number; bills: number; loans: number; once: number; items: [string, number][] }
export function yearAhead(items: PaymentItem[], m: Money, base: Payoff, today: PlainDate, currency: string): MonthBucket[] {
  const first = startOfMonth(today);
  const out: MonthBucket[] = Array.from({ length: 12 }, (_, i) => ({ start: addMonths(first, i), subs: 0, bills: 0, loans: 0, once: 0, items: [] }));
  const last = endOfMonth(out[11]!.start);
  const mine = items.filter(i => i.currency === currency && i.type !== 'trial');
  for (const e of eventsBetween(mine, today, last, today)) {
    if (e.kind !== 'payment' || !e.amount) continue;
    const idx = out.findIndex((b, i) => compare(e.date, b.start) >= 0 && (i === 11 || compare(e.date, out[i + 1]!.start) < 0));
    if (idx < 0) continue;
    const b = out[idx]!, v = e.amount / 100;
    if (e.item.cadence.unit === 'once') b.once += v;
    else if (e.item.type === 'subscription') b.subs += v;
    else b.bills += v;
    b.items.push([e.item.title, v]);
  }
  for (const l of m.loans) {
    if (l.balance <= 0) continue;
    const end = base.done[l.id] || (base.never ? 99 : 0);
    for (let k = 0; k < 12; k++) if (k < end) { out[k]!.loans += l.payment; if (k === 0) out[k]!.items.push([l.name, l.payment]); }
  }
  return out;
}

/* ---------- wording helpers ---------- */
export function duration(months: number): string {
  if (!(months <= 1200)) return 'over 100 years';
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;
  if (months % 12 === 0) return `${months / 12} year${months === 12 ? '' : 's'}`;
  const y = Math.floor(months / 12), r = months % 12;
  return `${y} year${y === 1 ? '' : 's'} and ${r} month${r === 1 ? '' : 's'}`;
}
export function monthsFromNow(months: number, today: PlainDate): string {
  if (!(months <= 1200)) return 'a very long way off';
  const d = addMonths(startOfMonth(today), months);
  const [y, mo] = d.split('-').map(Number);
  return new Date(y!, mo! - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
export const percentOf = (a: number, b: number) => (b > 0 ? Math.round(a / b * 100) : 0);
export function niceMax(v: number): number {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
