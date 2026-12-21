import { addDays, addMonths, compare, diffDays, parse } from './dates';
import type { Cadence, Cents, PaymentItem, PlainDate } from './types';

/**
 * Recurring-charge math.
 *
 * Every recurring item has an *anchor*: its `dueDate`. The k-th charge is
 * computed directly from the anchor (anchor + k × interval), never by
 * stepping from the previous charge. Stepping would drift: Jan 31 → Feb 28 →
 * Mar 28 → … loses the "end of month" intent after one short month. Computing
 * from the anchor gives Jan 31 → Feb 28 → Mar 31 → Apr 30.
 */

export const CADENCE_PRESETS: { id: string; label: string; cadence: Cadence }[] = [
  { id: 'once', label: 'One-time', cadence: { unit: 'once', every: 1 } },
  { id: 'weekly', label: 'Weekly', cadence: { unit: 'week', every: 1 } },
  { id: 'biweekly', label: 'Every 2 weeks', cadence: { unit: 'week', every: 2 } },
  { id: 'monthly', label: 'Monthly', cadence: { unit: 'month', every: 1 } },
  { id: 'quarterly', label: 'Quarterly', cadence: { unit: 'month', every: 3 } },
  { id: 'yearly', label: 'Yearly', cadence: { unit: 'year', every: 1 } },
];

export function cadenceLabel(c: Cadence): string {
  const preset = CADENCE_PRESETS.find(p => p.cadence.unit === c.unit && p.cadence.every === c.every);
  if (preset) return preset.label;
  return `Every ${c.every} ${c.unit}s`;
}

/** Short suffix for prices: "/mo", "/yr", "/wk", "/3 mo", "" for one-time. */
export function cadenceSuffix(c: Cadence): string {
  if (c.unit === 'once') return '';
  const u = c.unit === 'week' ? 'wk' : c.unit === 'month' ? 'mo' : 'yr';
  return c.every === 1 ? `/${u}` : `/${c.every} ${u}`;
}

/** The k-th scheduled charge (k = 0 is the anchor itself). */
export function nthCharge(anchor: PlainDate, cadence: Cadence, k: number): PlainDate {
  const every = Math.max(1, Math.floor(cadence.every));
  switch (cadence.unit) {
    case 'once': return anchor;
    case 'week': return addDays(anchor, 7 * every * k);
    // Pass the anchor's own day so short months clamp without drifting.
    case 'month': return addMonths(anchor, every * k, parse(anchor).d);
    case 'year': return addMonths(anchor, 12 * every * k, parse(anchor).d);
  }
}

/**
 * All scheduled charge dates in [from, to] (inclusive), never before the anchor.
 * Skips straight to the neighbourhood of `from` instead of walking from the
 * anchor, so an item anchored years ago is still cheap to query.
 */
export function chargesBetween(anchor: PlainDate, cadence: Cadence, from: PlainDate, to: PlainDate): PlainDate[] {
  if (compare(from, to) > 0) return [];
  if (cadence.unit === 'once') {
    return compare(anchor, from) >= 0 && compare(anchor, to) <= 0 ? [anchor] : [];
  }
  const every = Math.max(1, Math.floor(cadence.every));
  let k = 0;
  if (compare(from, anchor) > 0) {
    // Estimate how many intervals fit between anchor and `from`, then back off
    // one to be safe; the loop below walks forward to the exact first match.
    const days = diffDays(anchor, from);
    // Use the *longest* possible interval so the estimate can only undershoot.
    const approxDays = cadence.unit === 'week' ? 7 * every : cadence.unit === 'month' ? 31 * every : 366 * every;
    k = Math.max(0, Math.floor(days / approxDays) - 1);
  }
  const out: PlainDate[] = [];
  for (let guard = 0; guard < 1000; guard++, k++) {
    const d = nthCharge(anchor, cadence, k);
    if (compare(d, to) > 0) break;
    if (compare(d, from) >= 0) out.push(d);
  }
  return out;
}

/** First scheduled charge on or after `date` (or strictly after, with `strict`). */
export function firstChargeFrom(anchor: PlainDate, cadence: Cadence, date: PlainDate, strict = false): PlainDate | null {
  if (cadence.unit === 'once') {
    const c = compare(anchor, date);
    return c > 0 || (c === 0 && !strict) ? anchor : null;
  }
  const from = strict ? addDays(date, 1) : date;
  // A window of two intervals (+ slack for month clamping) always contains the next charge.
  const span = cadence.unit === 'week' ? 14 * cadence.every : cadence.unit === 'month' ? 62 * cadence.every : 731 * cadence.every;
  return chargesBetween(anchor, cadence, from, addDays(from, span))[0] ?? null;
}

/**
 * The next date money leaves the account for this item, as of `today`.
 * - Auto-renewing items roll forward on their own: the first charge on/after today.
 * - Manual items wait for the user: the first charge after `paidThrough`, which
 *   may be in the past (that's what "overdue" means).
 * - Cancelled and paid items have no next charge.
 */
export function nextDue(item: PaymentItem, today: PlainDate): PlainDate | null {
  if (item.status !== 'active') return null;
  if (item.autoRenew) {
    return firstChargeFrom(item.dueDate, item.cadence, today);
  }
  if (item.paidThrough) return firstChargeFrom(item.dueDate, item.cadence, item.paidThrough, true);
  return item.dueDate;
}

/**
 * Average monthly cost of a recurring price, in cents.
 *   weekly:  amount × 52 ÷ 12   (52 weeks a year spread over 12 months)
 *   monthly: amount ÷ every     (quarterly = amount ÷ 3)
 *   yearly:  amount ÷ (12 × every)
 *   one-time: 0 — it isn't a monthly cost.
 */
export function monthlyEquivalent(amount: Cents, cadence: Cadence): Cents {
  const every = Math.max(1, cadence.every);
  switch (cadence.unit) {
    case 'once': return 0;
    case 'week': return Math.round((amount * 52) / 12 / every);
    case 'month': return Math.round(amount / every);
    case 'year': return Math.round(amount / (12 * every));
  }
}

/** Plain-words explanation of `monthlyEquivalent`, for the savings breakdown. */
export function monthlyFormula(cadence: Cadence): string {
  const every = Math.max(1, cadence.every);
  switch (cadence.unit) {
    case 'once': return 'one-time, not counted monthly';
    case 'week': return every === 1 ? '× 52 weeks ÷ 12 months' : `× 52 ÷ ${every} ÷ 12 months`;
    case 'month': return every === 1 ? 'charged monthly' : `÷ ${every} months`;
    case 'year': return every === 1 ? '÷ 12 months' : `÷ ${12 * every} months`;
  }
}
