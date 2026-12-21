import type { DateFormat, PlainDate } from './types';

/**
 * Calendar-date arithmetic on "YYYY-MM-DD" strings.
 *
 * All math goes through `Date.UTC` day numbers, which have no daylight-saving
 * gaps, so "add 1 day" is always exactly one calendar day. The user's local
 * time zone is used in exactly one place: `todayLocal()`, to decide what
 * "today" is on their wall calendar.
 */

const MS_PER_DAY = 86_400_000;
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface YMD { y: number; m: number; d: number } // m is 1–12

export function isPlainDate(v: unknown): v is PlainDate {
  if (typeof v !== 'string') return false;
  const m = RE.exec(v);
  if (!m) return false;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function parse(date: PlainDate): YMD {
  const m = RE.exec(date);
  if (!m) throw new Error(`Not a plain date: ${date}`);
  return { y: +m[1]!, m: +m[2]!, d: +m[3]! };
}

export function make(y: number, m: number, d: number): PlainDate {
  // Normalise overflow (month 13, day 0, …) through UTC so callers can be sloppy.
  const t = new Date(Date.UTC(y, m - 1, d));
  return fromUtc(t);
}

function fromUtc(t: Date): PlainDate {
  const y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` as PlainDate;
}

/** Days since 1970-01-01 for a plain date. Handy for comparisons and differences. */
export function dayNumber(date: PlainDate): number {
  const { y, m, d } = parse(date);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

export function fromDayNumber(n: number): PlainDate {
  return fromUtc(new Date(n * MS_PER_DAY));
}

export function addDays(date: PlainDate, n: number): PlainDate {
  return fromDayNumber(dayNumber(date) + n);
}

/** b − a in whole days (positive when b is later). */
export function diffDays(a: PlainDate, b: PlainDate): number {
  return dayNumber(b) - dayNumber(a);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Add calendar months, keeping the *anchor day* where possible and clamping to
 * the month's last day when it doesn't exist: Jan 31 + 1 → Feb 28 (or 29),
 * Jan 31 + 2 → Mar 31. Pass the original anchor day so repeated stepping never
 * drifts (Jan 31 → Feb 28 → Mar 28 would be wrong; we go back to 31).
 */
export function addMonths(date: PlainDate, n: number, anchorDay?: number): PlainDate {
  const { y, m, d } = parse(date);
  const total = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(total / 12), nm = (total % 12 + 12) % 12 + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return make(ny, nm, day);
}

export function compare(a: PlainDate, b: PlainDate): number {
  return a < b ? -1 : a > b ? 1 : 0; // ISO strings sort chronologically
}

export const minDate = (a: PlainDate, b: PlainDate) => (a <= b ? a : b);
export const maxDate = (a: PlainDate, b: PlainDate) => (a >= b ? a : b);

/** The user's local calendar date right now. */
export function todayLocal(now: Date = new Date()): PlainDate {
  return make(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: PlainDate): number {
  return new Date(dayNumber(date) * MS_PER_DAY).getUTCDay();
}

export function startOfMonth(date: PlainDate): PlainDate {
  const { y, m } = parse(date);
  return make(y, m, 1);
}

export function endOfMonth(date: PlainDate): PlainDate {
  const { y, m } = parse(date);
  return make(y, m, daysInMonth(y, m));
}

/**
 * The 6×7 grid of dates for a month view, starting on `weekStartsOn`.
 * Always 42 cells so the calendar's height doesn't jump between months.
 */
export function monthGrid(month: PlainDate, weekStartsOn: 0 | 1): PlainDate[] {
  const first = startOfMonth(month);
  const lead = (weekday(first) - weekStartsOn + 7) % 7;
  const start = addDays(first, -lead);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/* ---------- Formatting (UI edge only) ---------- */

const asUtc = (date: PlainDate) => new Date(dayNumber(date) * MS_PER_DAY);

export function formatDate(date: PlainDate, fmt: DateFormat, opts: { weekday?: boolean; year?: boolean } = {}): string {
  if (fmt === 'iso') return date;
  const o: Intl.DateTimeFormatOptions = { timeZone: 'UTC', month: 'short', day: 'numeric' };
  if (opts.weekday) o.weekday = 'short';
  if (opts.year) o.year = 'numeric';
  return new Intl.DateTimeFormat(fmt === 'day-first' ? 'en-GB' : 'en-US', o).format(asUtc(date));
}

export function formatMonth(date: PlainDate): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(asUtc(date));
}

export function weekdayLabels(weekStartsOn: 0 | 1, style: 'narrow' | 'short' = 'short'): string[] {
  // 2023-01-01 was a Sunday.
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: style });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2023, 0, 1 + ((i + weekStartsOn) % 7)))));
}

/** "Today", "Tomorrow", "In 5 days", "3 days ago". */
export function relativeDay(date: PlainDate, today: PlainDate): string {
  const n = diffDays(today, date);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}
