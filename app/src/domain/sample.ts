import { addDays, addMonths, parse } from './dates';
import { monthlyEquivalent } from './recurrence';
import type { PaymentItem, PlainDate } from './types';
import { newId } from './validate';

/**
 * Realistic sample items, dated relative to today so the dashboard always has
 * something due this week, a trial about to end, and a bit of history. Each
 * is flagged `sample: true` so it can be removed without touching real items.
 */
export function sampleItems(today: PlainDate): PaymentItem[] {
  const now = new Date().toISOString();
  const d = (n: number) => addDays(today, n);
  const { y, m } = parse(today);
  // A month-end anchor, to show (and exercise) short-month clamping on the calendar.
  const monthEnd = `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` as PlainDate;
  const base = { id: '', notes: '', reminderOffsets: [1, 0], savedMonthlyAmount: 0, status: 'active' as const, sample: true, createdAt: now, updatedAt: now, currency: 'USD', autoRenew: true };
  const items: PaymentItem[] = [
    { ...base, type: 'trial', title: 'Streamly Premium', category: 'Streaming', amount: 1599, cadence: { unit: 'month', every: 1 }, startDate: d(-27), trialEndsAt: d(3), cancelByDate: d(2), dueDate: d(3), url: 'https://example.com/account', notes: 'Cancel in Account → Membership.' },
    { ...base, type: 'trial', title: 'Canvas Pro', category: 'Design', amount: 11999, cadence: { unit: 'year', every: 1 }, startDate: d(-4), trialEndsAt: d(10), cancelByDate: d(9), dueDate: d(10), reminderOffsets: [3, 1, 0] },
    { ...base, type: 'trial', title: 'Lingo Plus', category: 'Education', amount: 1299, cadence: { unit: 'month', every: 1 }, startDate: d(-3), trialEndsAt: d(4), cancelByDate: d(3), dueDate: d(4) },
    { ...base, type: 'subscription', title: 'Music Unlimited', category: 'Music', amount: 1099, cadence: { unit: 'month', every: 1 }, startDate: addMonths(today, -14), dueDate: addMonths(d(5), -2) },
    { ...base, type: 'subscription', title: 'Cloud Storage 2 TB', category: 'Software', amount: 9999, cadence: { unit: 'year', every: 1 }, startDate: addMonths(today, -20), dueDate: addMonths(d(40), -12) },
    { ...base, type: 'subscription', title: 'FitClub', category: 'Health', amount: 3499, cadence: { unit: 'month', every: 1 }, startDate: addMonths(today, -6), dueDate: monthEnd, notes: 'Charges on the last day of each month.' },
    { ...base, type: 'bill', title: 'Electricity', category: 'Utilities', amount: 8450, cadence: { unit: 'month', every: 1 }, startDate: addMonths(today, -9), dueDate: d(6), autoRenew: false },
    { ...base, type: 'bill', title: 'Car insurance', category: 'Insurance', amount: 41200, cadence: { unit: 'month', every: 3 }, startDate: addMonths(today, -8), dueDate: addMonths(d(18), -3), autoRenew: true },
    { ...base, type: 'bill', title: 'Phone plan', category: 'Utilities', amount: 4500, cadence: { unit: 'month', every: 1 }, startDate: addMonths(today, -12), dueDate: addMonths(d(-2), -1), paidThrough: addMonths(d(-2), -1), autoRenew: false, notes: 'Pay in the carrier app.' },
    { ...base, type: 'subscription', title: 'News Daily', category: 'News', amount: 1700, cadence: { unit: 'month', every: 1 }, startDate: addMonths(today, -5), dueDate: d(-20), status: 'cancelled', cancelledAt: d(-21) },
    { ...base, type: 'trial', title: 'PhotoVault', category: 'Software', amount: 999, cadence: { unit: 'month', every: 1 }, startDate: d(-12), trialEndsAt: d(2), cancelByDate: d(1), dueDate: d(2), status: 'cancelled', cancelledAt: d(-10) },
    { ...base, type: 'bill', title: 'Concert tickets', category: 'Entertainment', amount: 12800, cadence: { unit: 'once', every: 1 }, startDate: d(-15), dueDate: d(-8), status: 'paid', paidAt: d(-8), autoRenew: false },
  ];
  return items.map(i => ({ ...i, id: newId(), savedMonthlyAmount: i.status === 'cancelled' ? monthlyEquivalent(i.amount, i.cadence) : 0 }));
}
