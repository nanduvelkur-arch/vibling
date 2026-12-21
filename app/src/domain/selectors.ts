import { addDays, compare, diffDays, maxDate, minDate } from './dates';
import { sumByCurrency } from './money';
import { chargesBetween, monthlyEquivalent, nextDue } from './recurrence';
import type { CalendarEvent, Cents, DrillDown, EventKind, FilterTab, PaymentItem, Phase, PlainDate } from './types';

/** The last day to cancel a trial: the explicit cancel-by date, else the day before it ends. */
export function cancelByOf(item: PaymentItem): PlainDate | null {
  if (item.type !== 'trial') return null;
  if (item.cancelByDate) return item.cancelByDate;
  return item.trialEndsAt ? addDays(item.trialEndsAt, -1) : null;
}

export const isDone = (item: PaymentItem) => item.status !== 'active';

/** Derived lifecycle phase for badges and sorting. */
export function phaseOf(item: PaymentItem, today: PlainDate, warnDays: number): Phase {
  if (item.status === 'cancelled') return 'cancelled';
  if (item.status === 'paid') return 'paid';
  if (item.type === 'trial' && item.trialEndsAt) {
    // On the end date itself the first charge goes through, so the trial is over.
    if (compare(today, item.trialEndsAt) >= 0) return 'converted';
    const cancelBy = cancelByOf(item)!;
    const left = diffDays(today, cancelBy);
    if (left <= 0) return 'cancel-today'; // today, or the deadline slipped past but it hasn't charged yet
    if (left <= warnDays) return 'ending-soon';
    return 'upcoming';
  }
  if (!item.autoRenew) {
    const next = nextDue(item, today);
    if (next && compare(next, today) < 0) return 'overdue';
  }
  return 'upcoming';
}

export const PHASE_LABEL: Record<Phase, string> = {
  upcoming: 'Upcoming',
  'ending-soon': 'Trial ending soon',
  'cancel-today': 'Cancel today',
  converted: 'Now charging',
  overdue: 'Overdue',
  cancelled: 'Cancelled · saved',
  paid: 'Done · paid',
};

/**
 * The date that matters most for this item right now: the cancel-by deadline for
 * a running trial, otherwise the next charge. Used for sorting and the list's date column.
 */
export function keyDateOf(item: PaymentItem, today: PlainDate): PlainDate | null {
  if (item.status === 'cancelled') return item.cancelledAt ?? null;
  if (item.status === 'paid') return item.paidAt ?? item.dueDate;
  if (item.type === 'trial' && item.trialEndsAt && compare(today, item.trialEndsAt) < 0) return cancelByOf(item);
  return nextDue(item, today);
}

/**
 * Every calendar event for every item in [from, to]. One pass feeds the month
 * grid, the agenda, the Coming Up feed and the "due in 7 days" KPI, so they can
 * never disagree with each other.
 */
export function eventsBetween(items: PaymentItem[], from: PlainDate, to: PlainDate, today: PlainDate): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  const push = (item: PaymentItem, date: PlainDate, kind: EventKind, amount: Cents) =>
    out.push({ key: `${item.id}:${kind}:${date}`, date, kind, item, amount });
  const inRange = (d: PlainDate | null | undefined): d is PlainDate => !!d && compare(d, from) >= 0 && compare(d, to) <= 0;

  for (const item of items) {
    if (item.status === 'cancelled') {
      if (inRange(item.cancelledAt)) push(item, item.cancelledAt, 'done', 0);
      continue;
    }
    if (item.status === 'paid') {
      const d = item.paidAt ?? item.dueDate;
      if (inRange(d)) push(item, d, 'done', item.amount);
      continue;
    }

    // --- active items ---
    if (item.type === 'trial' && item.trialEndsAt) {
      const cancelBy = cancelByOf(item);
      if (inRange(cancelBy) && compare(cancelBy!, item.trialEndsAt) < 0) push(item, cancelBy!, 'cancel-by', 0);
      if (inRange(item.trialEndsAt)) push(item, item.trialEndsAt, 'trial-end', item.amount);
    }

    // Charges this item still has to make, from its next due date onward.
    // For auto-renew items, charges before today already went through: shown as done.
    const next = nextDue(item, today);
    if (item.autoRenew) {
      for (const d of chargesBetween(item.dueDate, item.cadence, from, to)) {
        if (item.type === 'trial' && item.trialEndsAt && compare(d, item.trialEndsAt) <= 0) continue; // the trial-end event is the first charge
        push(item, d, compare(d, today) < 0 ? 'done' : 'payment', item.amount);
      }
    } else {
      // Manual items: dates up to paidThrough are done; from the first unpaid one on they're due (even if past = overdue).
      if (item.paidThrough) {
        for (const d of chargesBetween(item.dueDate, item.cadence, from, minDate(to, item.paidThrough))) push(item, d, 'done', item.amount);
      }
      if (next) for (const d of chargesBetween(item.dueDate, item.cadence, maxDate(from, next), to)) push(item, d, 'payment', item.amount);
    }
  }
  return out.sort((a, b) => compare(a.date, b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.item.title.localeCompare(b.item.title));
}

const KIND_ORDER: Record<EventKind, number> = { 'cancel-by': 0, 'trial-end': 1, payment: 2, done: 3 };

/** Charges still owed that fell before today (manual items only). */
export function overdueCharges(items: PaymentItem[], today: PlainDate): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const item of items) {
    if (item.status !== 'active' || item.autoRenew) continue;
    const next = nextDue(item, today);
    if (!next || compare(next, today) >= 0) continue;
    for (const d of chargesBetween(item.dueDate, item.cadence, next, addDays(today, -1))) {
      out.push({ key: `${item.id}:payment:${d}`, date: d, kind: 'payment', item, amount: item.amount });
    }
  }
  return out;
}

export interface CurrencyTotal { primary: Cents; others: [string, Cents][] }

function split(map: Map<string, Cents>, primary: string): CurrencyTotal {
  return { primary: map.get(primary) ?? 0, others: [...map].filter(([c, v]) => c !== primary && v !== 0) };
}

export interface Kpis {
  due7: CurrencyTotal & { count: number; overdue: number; from: PlainDate; to: PlainDate };
  monthly: CurrencyTotal & { subscriptions: number; bills: number };
  trials: { count: number; endingSoon: number; nextCancelBy: PlainDate | null };
  saved: CurrencyTotal & { count: number };
}

/**
 * The four summary numbers.
 * - Due in the next 7 days: today plus the following 6 days (7 calendar days
 *   inclusive), crossing month and year boundaries naturally because the window
 *   is computed with day arithmetic. Overdue manual charges count too: they're due now.
 * - Monthly: average monthly cost of active recurring items (see monthlyEquivalent).
 *   Trials count once they've converted, because then they're really subscriptions.
 */
export function computeKpis(items: PaymentItem[], today: PlainDate, primary: string, warnDays: number): Kpis {
  const to = addDays(today, 6);
  const due = [...overdueCharges(items, today), ...eventsBetween(items, today, to, today).filter(e => e.kind === 'payment' || e.kind === 'trial-end')];
  // One-time items aren't a monthly cost, so they're left out of both the total and the counts.
  const recurring = items.filter(i => i.status === 'active' && i.cadence.unit !== 'once' && (i.type !== 'trial' || phaseOf(i, today, warnDays) === 'converted'));
  const monthlyRows = recurring.map(i => ({ amount: monthlyEquivalent(i.amount, i.cadence), currency: i.currency }));
  const running = items.filter(i => i.type === 'trial' && i.status === 'active' && phaseOf(i, today, warnDays) !== 'converted');
  const cancelled = items.filter(i => i.status === 'cancelled');
  const nextCancelBy = running.map(cancelByOf).filter((d): d is PlainDate => !!d).sort(compare)[0] ?? null;
  return {
    due7: { ...split(sumByCurrency(due.map(e => ({ amount: e.amount, currency: e.item.currency }))), primary), count: due.length, overdue: due.filter(e => compare(e.date, today) < 0).length, from: today, to },
    monthly: {
      ...split(sumByCurrency(monthlyRows), primary),
      subscriptions: recurring.filter(i => i.type !== 'bill').length,
      bills: recurring.filter(i => i.type === 'bill').length,
    },
    trials: { count: running.length, endingSoon: running.filter(i => ['ending-soon', 'cancel-today'].includes(phaseOf(i, today, warnDays))).length, nextCancelBy },
    saved: { ...split(sumByCurrency(cancelled.map(i => ({ amount: i.savedMonthlyAmount, currency: i.currency }))), primary), count: cancelled.length },
  };
}

/** Items for the list, given the tab, an optional KPI drill-down and a search query. */
export function filterItems(items: PaymentItem[], tab: FilterTab, drill: DrillDown, query: string, today: PlainDate): PaymentItem[] {
  let list = items.filter(i => (tab === 'done' ? isDone(i) : !isDone(i) && (tab === 'all' || i.type === tab)));
  if (drill === 'due7') {
    const to = addDays(today, 6);
    const ids = new Set([...overdueCharges(items, today), ...eventsBetween(items, today, to, today)]
      .filter(e => e.kind === 'payment' || e.kind === 'trial-end').map(e => e.item.id));
    list = list.filter(i => ids.has(i.id));
  }
  if (drill === 'recurring') {
    // Exactly the items counted in the "Monthly subscriptions & bills" KPI.
    list = list.filter(i => i.status === 'active' && i.cadence.unit !== 'once' && (i.type !== 'trial' || phaseOf(i, today, 0) === 'converted'));
  }
  const q = query.trim().toLowerCase();
  if (q) list = list.filter(i => `${i.title} ${i.category} ${i.notes}`.toLowerCase().includes(q));
  return list.sort((a, b) => {
    if (tab === 'done') return compare(keyDateOf(b, today) ?? '' as PlainDate, keyDateOf(a, today) ?? '' as PlainDate);
    const da = keyDateOf(a, today), db = keyDateOf(b, today);
    if (da && db) return compare(da, db) || a.title.localeCompare(b.title);
    return da ? -1 : db ? 1 : a.title.localeCompare(b.title);
  });
}

export function tabCounts(items: PaymentItem[]): Record<FilterTab, number> {
  const active = items.filter(i => !isDone(i));
  return {
    all: active.length,
    trial: active.filter(i => i.type === 'trial').length,
    subscription: active.filter(i => i.type === 'subscription').length,
    bill: active.filter(i => i.type === 'bill').length,
    done: items.length - active.length,
  };
}
