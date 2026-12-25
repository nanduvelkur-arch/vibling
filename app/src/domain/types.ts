/**
 * Vibling domain model.
 *
 * Conventions used everywhere in the domain layer:
 * - Dates are calendar dates stored as `PlainDate` strings ("2026-12-21"), never
 *   `Date` objects or timestamps. A bill due "on the 1st" is due on the 1st in
 *   whatever time zone the user is in, so storing instants would shift due dates
 *   by a day for anyone west of UTC. See `dates.ts`.
 * - Money is stored in minor units (cents) as integers, so totals never pick up
 *   floating-point dust (0.1 + 0.2). Formatting happens only at the edges.
 */

import type { Money } from './cashflow';

/** ISO calendar date, "YYYY-MM-DD". Branded so a random string can't slip in. */
export type PlainDate = string & { readonly __plainDate: unique symbol };

/** Integer amount in the currency's minor unit (cents for USD). */
export type Cents = number;

export type ItemType = 'trial' | 'subscription' | 'bill';

/** How often an item charges. `once` is a single charge on `dueDate`. */
export type CadenceUnit = 'once' | 'week' | 'month' | 'year';
export interface Cadence {
  unit: CadenceUnit;
  /** Every N units: 1 = monthly, 3 = quarterly, 2 (weeks) = biweekly. Ignored for `once`. */
  every: number;
}

/**
 * Stored lifecycle status. The richer *display* phase ("Trial ending soon",
 * "Overdue", "Converted") is derived from status + dates + today, see `phaseOf`.
 * - active:    still running, will charge on its schedule
 * - cancelled: stopped before (or instead of) the next charge; counts toward savings
 * - paid:      a one-time item that has been paid; it's done
 */
export type ItemStatus = 'active' | 'cancelled' | 'paid';

export interface PaymentItem {
  id: string;
  type: ItemType;
  title: string;
  category: string;
  /** Price per charge in minor units. For a trial, the price it converts to. */
  amount: Cents;
  /** ISO 4217 code, e.g. "USD". */
  currency: string;
  cadence: Cadence;
  /** When the item (or trial) started. Informational and the recurrence anchor fallback. */
  startDate: PlainDate;
  /**
   * The next charge date the user expects. For recurring items this is also the
   * recurrence *anchor*: later charges are computed from it (see recurrence.ts),
   * so a Jan 31 bill stays on the last day of short months instead of drifting.
   * For trials this is the first paid charge, normally the day the trial ends.
   */
  dueDate: PlainDate;
  /** Trials only: the day the free period ends and the first charge happens. */
  trialEndsAt?: PlainDate;
  /** Trials only: the last day you can cancel without being charged. Usually the day before trialEndsAt. */
  cancelByDate?: PlainDate;
  status: ItemStatus;
  /** Reminder lead times in days before the key date (0 = the morning of, 1 = the morning before). */
  reminderOffsets: number[];
  /** Charges automatically (card on file). When false, past due dates show as overdue until marked paid. */
  autoRenew: boolean;
  notes: string;
  /** Monthly-equivalent amount locked in when the item was cancelled. Drives "saved by cancelling". */
  savedMonthlyAmount: Cents;
  /**
   * Manual (not auto-renew) recurring items: the latest charge date the user has
   * marked as paid. The next due date is the first scheduled charge after it.
   * Kept separate from `dueDate` so marking paid never moves the anchor.
   */
  paidThrough?: PlainDate;
  cancelledAt?: PlainDate;
  paidAt?: PlainDate;
  /** Optional link to the service's account or cancel page. */
  url?: string;
  /** True for seeded sample items, so "Remove sample data" leaves the user's own items alone. */
  sample?: boolean;
  /** Household mode: paid from shared money (shows in Household view, hidden from My view). */
  shared?: boolean;
  /** Marked tax-deductible during review (work tools, business software…). */
  taxDeductible?: boolean;
  /** Flagged to cancel during review: shows a badge and counts in "could save". */
  flagged?: boolean;
  /** The key date (next charge or cancel-by) this item was last reviewed for; a new date puts it back in the queue. */
  reviewedFor?: PlainDate;
  /** One charge split across categories, e.g. a Costco run as Groceries + Household. Amounts add up to `amount`. */
  splits?: Split[];
  /** Free-form labels, e.g. "Recurring", "Work". Added by hand or by a rule. */
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Split { category: string; amount: Cents }

/* ---------- profile and onboarding (stays on this device) ---------- */
export type MoneyGoal = 'subs' | 'bills' | 'cashflow' | 'household';
export type PaySchedule = 'week' | 'biweek' | 'month' | 'irregular';
export type MoneyLeak = 'trials' | 'streaming' | 'telecom' | 'impulse';
export interface Profile {
  firstName: string;
  lastName: string;
  /** Optional. Saved only here: labels backups and fills in the feedback form. */
  email: string;
  goal: MoneyGoal | '';
  /** Free text when none of the goal choices fit. */
  goalOther: string;
  pay: PaySchedule | '';
  /** A known payday; later ones are worked out from the schedule. */
  nextPayday?: PlainDate;
  leak: MoneyLeak | '';
  /** Free text when none of the leak choices fit. */
  leakOther: string;
  household: 'solo' | 'partner';
  partnerName: string;
  createdAt: string;
}

/** A spending category with an optional monthly cap (0 = no cap). */
export interface Category { id: string; name: string; cap: Cents }
/** "If the name contains X → category, tag, shared". Runs when an item is added, or on demand for everything. */
export interface Rule { id: string; contains: string; category: string; tag: string; shared: boolean }

/** Derived, display-only lifecycle phase. */
export type Phase =
  | 'upcoming'      // active and nothing urgent
  | 'ending-soon'   // trial whose cancel-by date is within the warning window
  | 'cancel-today'  // trial whose cancel-by date is today
  | 'converted'     // trial whose end has passed without being cancelled: it's charging now
  | 'overdue'       // manual (not auto-renew) item whose due date has passed unpaid
  | 'cancelled'     // stopped; money saved
  | 'paid';         // one-time item paid

/** Kinds of dated events shown on the calendar and Coming Up feed. Mirrors the legend. */
export type EventKind = 'trial-end' | 'cancel-by' | 'payment' | 'done';

export interface CalendarEvent {
  /** Stable key: itemId + kind + date. */
  key: string;
  date: PlainDate;
  kind: EventKind;
  item: PaymentItem;
  /** Amount charged on this date (0 for cancel-by reminders and done markers). */
  amount: Cents;
}

export type FilterTab = 'all' | 'trial' | 'subscription' | 'bill' | 'done';

/** Extra list filters a KPI card can apply on top of the tab. */
export type DrillDown = 'none' | 'due7' | 'recurring';

export type DateFormat = 'short' | 'day-first' | 'iso';
export type Density = 'comfortable' | 'compact';
export type Theme = 'system' | 'light' | 'dark';
export type KpiId = 'due7' | 'monthly' | 'trials' | 'saved';
export type CalendarView = 'month' | 'agenda';

export interface Preferences {
  /** Which KPI cards are visible, in order. */
  kpis: Record<KpiId, boolean>;
  defaultFilter: FilterTab;
  defaultCalendarView: CalendarView;
  dateFormat: DateFormat;
  density: Density;
  theme: Theme;
  /** 0 = Sunday, 1 = Monday. */
  weekStartsOn: 0 | 1;
  /** Days before a trial's cancel-by date at which it starts showing as "ending soon". */
  warnDays: number;
  /** Default reminder lead times for new items. */
  defaultReminders: number[];
  /** Local hour (0–23) used for calendar-file alarms, e.g. 9 = 9:00 am. */
  reminderHour: number;
  /** Show the Coming Up feed next to the list on My Payments. */
  showComingUp: boolean;
  /** Show browser notifications on reminder days while Vibling is open. */
  browserNotifications: boolean;
  /** Household mode only: show everything, or just my own (not shared) items. */
  householdView: 'household' | 'mine';
}

export interface Workspace {
  displayName: string;
  /** Plan label shown in the header, e.g. "Owner · free". */
  plan: 'free' | 'personal' | 'family';
  role: 'owner' | 'member';
  defaultCurrency: string;
}

export interface AppData {
  version: 1;
  items: PaymentItem[];
  prefs: Preferences;
  workspace: Workspace;
  /** Has the user been offered sample data yet? Prevents re-seeding after they clear it. */
  seeded: boolean;
  /** Reminder notifications already shown, keyed by event key + offset, so each fires once. */
  notified: string[];
  /** Cash flow: income, other money in and out, loans and savings goals (see cashflow.ts). */
  money: Money;
  /** Who this is, and what they want help with. Null until onboarding (or never, for people who skip it). */
  profile: Profile | null;
  /** Finished or skipped onboarding: don't show it again on its own. */
  onboarded: boolean;
  categories: Category[];
  rules: Rule[];
}
