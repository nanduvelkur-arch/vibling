import { describe, expect, it } from 'vitest';
import { addDays, addMonths, diffDays, isPlainDate, monthGrid, todayLocal } from './dates';
import { buildIcs, alarmTrigger, escText, fold, googleEventUrl, itemEvents, rrule } from './ics';
import { formatMoney, parseMoney } from './money';
import { chargesBetween, monthlyEquivalent, nextDue } from './recurrence';
import { computeKpis, eventsBetween, filterItems, phaseOf } from './selectors';
import { csvToRawItems, toCsv } from './csv';
import { normalizeData, normalizeItem } from './validate';
import { sampleItems } from './sample';
import { fromLegacy } from './legacy';
import type { PaymentItem, PlainDate } from './types';

const D = (s: string) => s as PlainDate;

function item(over: Record<string, unknown>): PaymentItem {
  return normalizeItem({ title: 'Test', amount: 1000, currency: 'USD', cadence: { unit: 'month', every: 1 }, dueDate: '2026-12-25', ...over }, D('2026-12-21'))!;
}

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isPlainDate('2026-02-28')).toBe(true);
    expect(isPlainDate('2026-02-29')).toBe(false);
    expect(isPlainDate('2028-02-29')).toBe(true);
    expect(isPlainDate('2026-13-01')).toBe(false);
  });
  it('adds days across month and year boundaries', () => {
    expect(addDays(D('2026-12-29'), 5)).toBe('2027-01-03');
    expect(addDays(D('2027-01-02'), -3)).toBe('2026-12-30');
    expect(diffDays(D('2026-12-21'), D('2027-01-04'))).toBe(14);
  });
  it('clamps month ends without drifting', () => {
    expect(addMonths(D('2027-01-31'), 1)).toBe('2027-02-28');
    expect(addMonths(D('2028-01-31'), 1)).toBe('2028-02-29');
    expect(addMonths(D('2026-12-31'), 2, 31)).toBe('2027-02-28');
    expect(addMonths(D('2027-02-28'), 1, 31)).toBe('2027-03-31');
    expect(addMonths(D('2026-11-15'), 2)).toBe('2027-01-15');
    expect(addMonths(D('2027-01-15'), -2)).toBe('2026-11-15');
  });
  it('builds a 42-day grid starting on the chosen weekday', () => {
    const sun = monthGrid(D('2027-01-10'), 0);
    expect(sun).toHaveLength(42);
    expect(sun[0]).toBe('2026-12-27'); // Jan 1 2027 is a Friday
    expect(monthGrid(D('2027-01-10'), 1)[0]).toBe('2026-12-28');
  });
  it('reads today from the local wall clock', () => {
    expect(todayLocal(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('recurrence', () => {
  it('keeps end-of-month anchors on the last day', () => {
    expect(chargesBetween(D('2026-12-31'), { unit: 'month', every: 1 }, D('2026-12-01'), D('2027-04-30')))
      .toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('handles quarterly, weekly and yearly', () => {
    expect(chargesBetween(D('2026-11-30'), { unit: 'month', every: 3 }, D('2026-12-01'), D('2027-12-31')))
      .toEqual(['2027-02-28', '2027-05-30', '2027-08-30', '2027-11-30']);
    expect(chargesBetween(D('2026-12-28'), { unit: 'week', every: 1 }, D('2026-12-21'), D('2027-01-12')))
      .toEqual(['2026-12-28', '2027-01-04', '2027-01-11']);
    expect(chargesBetween(D('2028-02-29'), { unit: 'year', every: 1 }, D('2028-01-01'), D('2030-12-31')))
      .toEqual(['2028-02-29', '2029-02-28', '2030-02-28']);
  });
  it('never returns charges before the anchor and skips ahead efficiently', () => {
    expect(chargesBetween(D('2027-01-15'), { unit: 'month', every: 1 }, D('2026-12-01'), D('2027-01-31'))).toEqual(['2027-01-15']);
    expect(chargesBetween(D('2001-01-31'), { unit: 'month', every: 1 }, D('2027-02-01'), D('2027-02-28'))).toEqual(['2027-02-28']);
  });
  it('rolls auto-renew items forward and holds manual ones until paid', () => {
    const auto = item({ dueDate: '2026-10-05', autoRenew: true });
    expect(nextDue(auto, D('2026-12-21'))).toBe('2027-01-05');
    const manual = item({ type: 'bill', dueDate: '2026-11-30', autoRenew: false, paidThrough: '2026-11-30' });
    expect(nextDue(manual, D('2027-01-03'))).toBe('2026-12-30');
    expect(phaseOf(manual, D('2027-01-03'), 3)).toBe('overdue');
  });
  it('computes monthly equivalents', () => {
    expect(monthlyEquivalent(12000, { unit: 'year', every: 1 })).toBe(1000);
    expect(monthlyEquivalent(1000, { unit: 'week', every: 1 })).toBe(4333);
    expect(monthlyEquivalent(30000, { unit: 'month', every: 3 })).toBe(10000);
    expect(monthlyEquivalent(5000, { unit: 'once', every: 1 })).toBe(0);
  });
});

describe('selectors', () => {
  const today = D('2026-12-29');
  const trial = item({ type: 'trial', title: 'Trial', amount: 1599, trialEndsAt: '2027-01-02', cancelByDate: '2027-01-01', dueDate: '2027-01-02' });
  const sub = item({ type: 'subscription', title: 'Sub', amount: 1000, dueDate: '2026-12-31' });
  const yearly = item({ type: 'subscription', title: 'Yearly', amount: 12000, cadence: { unit: 'year', every: 1 }, dueDate: '2027-06-01' });
  const bill = item({ type: 'bill', title: 'Bill', amount: 5000, autoRenew: false, dueDate: '2026-12-20' }); // overdue
  const gone = item({ type: 'subscription', title: 'Gone', amount: 2400, status: 'cancelled', cancelledAt: '2026-12-01', savedMonthlyAmount: 2400 });
  const all = [trial, sub, yearly, bill, gone];

  it('derives trial phases from the cancel-by date', () => {
    expect(phaseOf(trial, D('2026-12-20'), 3)).toBe('upcoming');
    expect(phaseOf(trial, today, 3)).toBe('ending-soon');
    expect(phaseOf(trial, D('2027-01-01'), 3)).toBe('cancel-today');
    expect(phaseOf(trial, D('2027-01-02'), 3)).toBe('converted');
  });
  it('counts the 7-day window across the year boundary, including overdue', () => {
    const k = computeKpis(all, today, 'USD', 3);
    expect(k.due7.from).toBe('2026-12-29');
    expect(k.due7.to).toBe('2027-01-04');
    // Sub on Dec 31 (1000) + trial converts Jan 2 (1599) + overdue bill (5000)
    expect(k.due7.primary).toBe(1000 + 1599 + 5000);
    expect(k.due7.overdue).toBe(1);
    // Monthly: Sub 1000 + Yearly 12000/12 + Bill 5000. The running trial doesn't count yet.
    expect(k.monthly.primary).toBe(1000 + 1000 + 5000);
    expect(k.trials.count).toBe(1);
    expect(k.trials.nextCancelBy).toBe('2027-01-01');
    expect(k.saved.primary).toBe(2400);
  });
  it('emits legend events in date order with a single first charge for trials', () => {
    const ev = eventsBetween([trial, gone], D('2026-12-01'), D('2027-02-28'), today);
    expect(ev.map(e => `${e.date} ${e.kind}`)).toEqual([
      '2026-12-01 done', '2027-01-01 cancel-by', '2027-01-02 trial-end', '2027-02-02 payment',
    ]);
  });
  it('filters by tab, drill-down and search', () => {
    expect(filterItems(all, 'done', 'none', '', today).map(i => i.title)).toEqual(['Gone']);
    expect(filterItems(all, 'all', 'due7', '', today).map(i => i.title)).toEqual(['Bill', 'Sub', 'Trial']);
    expect(filterItems(all, 'subscription', 'none', 'year', today).map(i => i.title)).toEqual(['Yearly']);
  });
  it('builds sample data that loads cleanly', () => {
    const s = sampleItems(today);
    expect(normalizeData({ items: s }, today).items).toHaveLength(s.length);
  });
});

describe('money', () => {
  it('parses what people type', () => {
    expect(parseMoney('$12.99', 'USD')).toBe(1299);
    expect(parseMoney('1,299', 'USD')).toBe(129900);
    expect(parseMoney('12,5', 'EUR')).toBe(1250);
    expect(parseMoney('500', 'JPY')).toBe(500);
    expect(parseMoney('-3', 'USD')).toBeNull();
    expect(parseMoney('abc', 'USD')).toBeNull();
  });
  it('formats by currency', () => {
    expect(formatMoney(1299, 'USD')).toBe('$12.99');
    expect(formatMoney(500, 'JPY')).toBe('¥500');
  });
});

describe('ics', () => {
  it('uses BYSETPOS for month-end anchors so short months are not skipped', () => {
    expect(rrule(item({ dueDate: '2027-01-31' }))).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(rrule(item({ dueDate: '2027-01-15', cadence: { unit: 'month', every: 3 } }))).toBe('FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=15');
    expect(rrule(item({ dueDate: '2028-02-29', cadence: { unit: 'year', every: 1 } }))).toBe('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
  });
  it('fires alarms at the chosen hour', () => {
    expect(alarmTrigger(1, 9)).toBe('-PT15H'); // 9 am the morning before
    expect(alarmTrigger(0, 9)).toBe('PT9H'); // 9 am on the day
    expect(alarmTrigger(3, 9)).toBe('-PT63H');
  });
  it('folds long lines at 75 octets', () => {
    const f = fold('DESCRIPTION:' + 'é'.repeat(60));
    for (const line of f.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('exports a cancel-by event with reminders for a running trial', () => {
    const trial = item({ type: 'trial', title: 'Pro; Plan, X', trialEndsAt: '2027-01-02', cancelByDate: '2027-01-01', dueDate: '2027-01-02', reminderOffsets: [1, 0] });
    const ics = buildIcs([trial], D('2026-12-29'), 9, new Date('2026-12-29T12:00:00Z'));
    expect(ics).toContain('SUMMARY:Last day to cancel Pro\\; Plan\\, X');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270101');
    expect(ics).toContain('TRIGGER:-PT15H');
    expect(ics).toContain('TRIGGER:PT9H');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('csv', () => {
  it('round-trips items, including commas, quotes and formulas', () => {
    const a = item({ title: 'Gym, "Pro"', notes: '=HYPERLINK("x")\nline 2', amount: 4599 });
    const csv = toCsv([a]);
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\")");
    const back = normalizeItem(csvToRawItems(csv)[0], D('2026-12-21'))!;
    expect(back.title).toBe('Gym, "Pro"');
    expect(back.amount).toBe(4599);
    expect(back.notes).toBe('=HYPERLINK("x")\nline 2');
    expect(back.cadence).toEqual({ unit: 'month', every: 1 });
  });
});

describe('validate', () => {
  it('repairs bad stored data instead of crashing', () => {
    const d = normalizeData({ items: [{ title: '' }, { title: 'Ok', dueDate: '2026-02-30' }, { title: 'Good', dueDate: '2027-01-01', amount: '12', cadence: { unit: 'fortnight' } }], prefs: { warnDays: 999 } }, D('2026-12-21'));
    expect(d.items.map(i => i.title)).toEqual(['Good']);
    expect(d.items[0]!.cadence.unit).toBe('month');
    expect(d.prefs.warnDays).toBe(30);
  });
});

describe('classic site import', () => {
  const today = D('2026-12-21');
  it('converts classic items, keeping kind, price, cadence, status and savings', () => {
    const items = fromLegacy({ isSample: false, items: [
      { id: 'a', name: 'StreamMax', kind: 'trial', status: 'active', start: '2026-12-10', end: '2026-12-28', price: 15.99, per: 'month', url: 'https://example.com/cancel' },
      { id: 'b', name: 'Gym', kind: 'sub', status: 'cancelled', end: '2026-12-05', price: 30, per: 'month' },
      { id: 'c', name: 'Insurance', kind: 'bill', status: 'active', end: '2027-01-15', price: 120, per: 'quarter' },
      { id: 'd', name: 'Car repair', kind: 'once', status: 'paid', end: '2026-12-02', price: 410.5 },
      { name: '', kind: 'sub', end: '2026-12-01' },
    ] }, today);
    expect(items.map(i => i.title)).toEqual(['StreamMax', 'Gym', 'Insurance', 'Car repair']);
    const [t, g, b, o] = items as [PaymentItem, PaymentItem, PaymentItem, PaymentItem];
    expect(t).toMatchObject({ id: 'classic-a', type: 'trial', amount: 1599, trialEndsAt: '2026-12-28', cancelByDate: '2026-12-27', url: 'https://example.com/cancel' });
    expect(g).toMatchObject({ type: 'subscription', status: 'cancelled', savedMonthlyAmount: 3000 });
    expect(b).toMatchObject({ type: 'bill', autoRenew: false, cadence: { unit: 'month', every: 3 } });
    expect(o).toMatchObject({ type: 'bill', status: 'paid', amount: 41050, cadence: { unit: 'once', every: 1 } });
  });
  it('ignores the classic example list and junk', () => {
    expect(fromLegacy({ isSample: true, items: [{ name: 'X', kind: 'sub', end: '2026-12-30' }] }, today)).toEqual([]);
    expect(fromLegacy(null, today)).toEqual([]);
    expect(fromLegacy({ items: 'nope' }, today)).toEqual([]);
  });
});

import { flowTotals, normalizeMoney, parseAmount, readFlowAmount, simulate, isStuck, duration, yearAhead } from './cashflow';
describe('cash flow', () => {
  it('reads amounts the way people type them', () => {
    expect(parseAmount('45.50')).toEqual({ v: 45.5, sign: 0, kind: 'dec' });
    expect(parseAmount('$1,200')?.v).toBe(1200);
    expect(parseAmount('12 1/2')).toEqual({ v: 12.5, sign: 0, kind: 'mixed' });
    expect(parseAmount('3/4')).toEqual({ v: 0.75, sign: 0, kind: 'frac' });
    expect(parseAmount('15%')).toEqual({ v: 0.15, sign: 0, kind: 'pct' });
    expect(parseAmount('-30')?.sign).toBe(-1);
    expect(parseAmount('(30)')?.sign).toBe(-1);
    expect(parseAmount('+30')?.sign).toBe(1);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1/0')).toBeNull();
    expect(readFlowAmount('15%', 'usd')).toHaveProperty('err');
    expect(readFlowAmount('15', 'share')).toMatchObject({ amt: 0.15 });
    expect(readFlowAmount('1/3', 'share')).toMatchObject({ amt: 0.333333 });
  });
  it('adds up money in and out, with shares of dollar income', () => {
    const m = normalizeMoney({ income: 3000, flows: [
      { id: 'a', name: 'Side job', dir: 'in', amt: 100, unit: 'usd', per: 'week', raw: '100' },
      { id: 'b', name: 'Groceries', dir: 'out', amt: 0.1, unit: 'share', per: 'month', raw: '10%' },
      { id: 'c', name: 'Gas', dir: 'out', amt: 45.5, unit: 'usd', per: 'week', raw: '45 1/2' },
    ] });
    const t = flowTotals(m);
    expect(t.baseIn).toBeCloseTo(3000 + 100 * 52 / 12, 6);
    expect(t.inTot).toBeCloseTo(433.33, 2);
    expect(t.outTot).toBeCloseTo(343.33 + 197.17, 1);
    expect(t.totalIn).toBeCloseTo(3433.33, 2);
  });
  it('pays off debt, and faster with extra, highest rate first', () => {
    const loans = [{ id: 'a', name: 'Card', type: 'card' as const, balance: 1000, apr: 24, payment: 100 }, { id: 'b', name: 'Car', type: 'car' as const, balance: 2000, apr: 5, payment: 100 }];
    const base = simulate(loans, 0), fast = simulate(loans, 100);
    expect(base.never).toBe(false);
    expect(fast.months).toBeLessThan(base.months);
    expect(fast.interest).toBeLessThan(base.interest);
    expect(fast.done.a!).toBeLessThan(base.done.a!);
    expect(isStuck({ ...loans[0]!, payment: 20 })).toBe(true);
    expect(simulate([{ ...loans[0]!, payment: 10 }], 0).never).toBe(true);
    expect(duration(14)).toBe('1 year and 2 months');
    expect(duration(24)).toBe('2 years');
  });
  it('drops bad saved numbers and keeps good ones', () => {
    const m = normalizeMoney({ income: 'x', flows: [{ amt: -5 }, { amt: 2, unit: 'share' }], loans: [{ balance: 'n' }], goals: [{ name: 'Trip', target: 500 }] });
    expect(m).toMatchObject({ income: 0, flows: [], loans: [] });
    expect(m.goals[0]).toMatchObject({ name: 'Trip', target: 500, saved: 0, monthly: 0 });
  });
  it('puts scheduled payments into the right month of the year ahead', () => {
    const today = D('2026-12-21');
    const items = sampleItems(today).map(i => ({ ...i, sample: false }));
    const m = normalizeMoney({ loans: [{ id: 'l', name: 'Loan', type: 'car', balance: 300, apr: 0, payment: 100 }] });
    const Y = yearAhead(items, m, simulate(m.loans, 0), today, 'USD');
    expect(Y).toHaveLength(12);
    expect(Y[0]!.start).toBe('2026-12-01');
    expect(Y.slice(0, 3).map(b => b.loans)).toEqual([100, 100, 100]);
    expect(Y[3]!.loans).toBe(0);
    expect(Y.reduce((s, b) => s + b.subs + b.bills + b.once, 0)).toBeGreaterThan(0);
  });
});

describe('linked calendar', () => {
  const D = '2026-12-21' as PlainDate;
  const item = normalizeItem({ id: 'g1', type: 'subscription', title: 'Gym\r\nPlus', amount: 3000, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-11-01', dueDate: '2026-12-31', status: 'active' }, D)!;
  it('feed mode asks calendar apps to refresh hourly; files do not', () => {
    const feed = buildIcs([item], D, 9, new Date('2026-12-21T00:00:00Z'), { feed: true });
    expect(feed).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(feed).toContain('X-PUBLISHED-TTL:PT1H');
    expect(buildIcs([item], D, 9)).not.toContain('REFRESH-INTERVAL');
  });
  it('never puts stray control characters or line breaks into a calendar line', () => {
    expect(escText('a\rb\u0001c\r\nd')).toBe('a\\nbc\\nd');
    const ics = buildIcs([item], D, 9);
    for (const line of ics.replace(/\r\n[ \t]/g, '').split('\r\n').slice(0, -1)) expect(line).toMatch(/^[A-Z][A-Z0-9-]*(;[^:]*)?:/);
  });
  it('Google “add event” link carries date, title and repeat rule', () => {
    const u = new URL(googleEventUrl(itemEvents(item, D, 9)[0]!));
    expect(u.host).toBe('calendar.google.com');
    expect(u.searchParams.get('action')).toBe('TEMPLATE');
    expect(u.searchParams.get('dates')).toBe('20261231/20270101');
    expect(u.searchParams.get('text')).toContain('Gym');
    expect(u.searchParams.get('recur')).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  });
});
