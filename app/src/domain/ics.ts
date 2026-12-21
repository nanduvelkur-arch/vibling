import { addDays, compare, parse } from './dates';
import { formatMoney } from './money';
import { cadenceLabel, nextDue } from './recurrence';
import { cancelByOf, phaseOf } from './selectors';
import type { PaymentItem, PlainDate } from './types';

/**
 * iCalendar (RFC 5545) export.
 *
 * Every event is an *all-day* event, because due dates are calendar dates, not
 * instants. Alarms on all-day events are relative to local midnight at the
 * start of the day, so "9:00 am the morning before" is a trigger of −15 hours
 * (−24 h + 9 h), and "9:00 am on the day" is +9 hours.
 */

const CRLF = '\r\n';
const ymd = (d: PlainDate) => d.replace(/-/g, '');

/** Escape TEXT values: backslash, semicolon, comma and newlines (RFC 5545 §3.3.11). */
export function escText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''); // other control characters aren't allowed in a calendar file
}

/** Fold lines longer than 75 octets with CRLF + space (RFC 5545 §3.1), never splitting a UTF-8 character. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '', len = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > limit) { parts.push(cur); cur = ''; len = 0; limit = 74; } // continuation lines lose one octet to the leading space
    cur += ch; len += n;
  }
  parts.push(cur);
  return parts.join(CRLF + ' ');
}

/** Alarm trigger for `daysBefore` days ahead of an all-day event, firing at `hour` local time. */
export function alarmTrigger(daysBefore: number, hour: number): string {
  const hours = daysBefore * 24 - hour; // hours *before* the event's midnight start
  return hours > 0 ? `-PT${hours}H` : `PT${-hours}H`;
}

/**
 * RRULE for an item's cadence. Months that lack the anchor day are the tricky
 * part: a plain BYMONTHDAY=31 *skips* 30-day months in RFC 5545. Instead we
 * list the candidate days and take the last one that exists:
 *   anchor 31 → BYMONTHDAY=28,29,30,31;BYSETPOS=-1  (last day of every month)
 *   anchor 30 → BYMONTHDAY=28,29,30;BYSETPOS=-1     (30th, or Feb 28/29)
 * which matches the clamping in recurrence.ts exactly.
 */
export function rrule(item: PaymentItem): string | null {
  const { unit, every } = item.cadence;
  const anchor = parse(item.dueDate);
  const interval = every > 1 ? `;INTERVAL=${every}` : '';
  switch (unit) {
    case 'once': return null;
    case 'week': return `FREQ=WEEKLY${interval}`;
    case 'month': {
      if (anchor.d <= 28) return `FREQ=MONTHLY${interval};BYMONTHDAY=${anchor.d}`;
      const days = Array.from({ length: anchor.d - 27 }, (_, i) => 28 + i).join(',');
      return `FREQ=MONTHLY${interval};BYMONTHDAY=${days};BYSETPOS=-1`;
    }
    case 'year': {
      if (anchor.m === 2 && anchor.d === 29) return `FREQ=YEARLY${interval};BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1`;
      return `FREQ=YEARLY${interval}`;
    }
  }
}

export interface VEvent { uid: string; date: PlainDate; summary: string; description: string; rrule?: string | null; alarms: number[]; url?: string }

function vevent(e: VEvent, stamp: string, hour: number): string[] {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(e.date)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
    `SUMMARY:${escText(e.summary)}`,
    `DESCRIPTION:${escText(e.description)}`,
    'TRANSP:TRANSPARENT', // shows as free time, so it never blocks meetings
  ];
  if (e.url) lines.push(`URL:${e.url.replace(/[\u0000-\u001f\u007f]/g, '')}`);
  if (e.rrule) lines.push(`RRULE:${e.rrule}`);
  for (const days of [...new Set(e.alarms)].sort((a, b) => b - a)) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(e.summary)}`, `TRIGGER:${alarmTrigger(days, hour)}`, 'END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines;
}

function reminderNote(days: number[], hour: number): string {
  const h = `${hour % 12 || 12}:00 ${hour < 12 ? 'am' : 'pm'}`;
  const parts = [...new Set(days)].sort((a, b) => b - a).map(d => (d === 0 ? `the morning of (${h})` : d === 1 ? `the morning before (${h})` : `${d} days before (${h})`));
  return parts.length ? `Reminders: ${parts.join(', ')}.` : 'No reminders set.';
}

/** Calendar events for one item, or none if it's finished. */
export function itemEvents(item: PaymentItem, today: PlainDate, hour: number): VEvent[] {
  if (item.status !== 'active') return [];
  const price = formatMoney(item.amount, item.currency);
  const notes = [item.notes, item.url].filter(Boolean).join('\n');
  const base = `${item.id}@vibling`;
  const runningTrial = item.type === 'trial' && item.trialEndsAt && phaseOf(item, today, 0) !== 'converted';

  if (runningTrial) {
    const cancelBy = cancelByOf(item)!;
    const out: VEvent[] = [];
    if (compare(cancelBy, today) >= 0 && compare(cancelBy, item.trialEndsAt!) < 0) {
      out.push({
        uid: `cancel-by-${base}`, date: cancelBy, alarms: item.reminderOffsets, url: item.url,
        summary: `Last day to cancel ${item.title}`,
        description: `Cancel today to avoid being charged ${price} (${cadenceLabel(item.cadence).toLowerCase()}) when the free trial ends on ${item.trialEndsAt}.\n${reminderNote(item.reminderOffsets, hour)}${notes ? '\n\n' + notes : ''}`,
      });
    }
    out.push({
      uid: `trial-end-${base}`, date: item.trialEndsAt!, alarms: [], url: item.url,
      summary: `${item.title} trial ends · ${price}`,
      description: `The free trial ends and the first charge of ${price} goes through unless you've cancelled.${notes ? '\n\n' + notes : ''}`,
    });
    return out;
  }

  const next = nextDue(item, today);
  if (!next) return [];
  return [{
    uid: `payment-${base}`, date: next, rrule: rrule(item), alarms: item.reminderOffsets, url: item.url,
    summary: `${item.title} · ${price}`,
    description: `${item.type === 'bill' ? 'Bill' : 'Subscription'} payment: ${price}, ${cadenceLabel(item.cadence).toLowerCase()}${item.autoRenew ? ', charged automatically' : ', pay manually'}.\n${reminderNote(item.reminderOffsets, hour)}${notes ? '\n\n' + notes : ''}`,
  }];
}

/** A complete .ics file for the given items. */
export function buildIcs(items: PaymentItem[], today: PlainDate, hour: number, now: Date = new Date(), opts: { feed?: boolean } = {}): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vibling//Payments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Vibling payments'];
  // A linked (subscribed) calendar: ask calendar apps that honour it to check for changes every hour.
  if (opts.feed) lines.push('X-WR-CALDESC:Trial deadlines and payments from Vibling', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H');
  for (const item of items) for (const e of itemEvents(item, today, hour)) lines.push(...vevent(e, stamp, hour));
  lines.push('END:VCALENDAR');
  return lines.map(fold).join(CRLF) + CRLF;
}

/** A link that opens Google Calendar's "new event" page filled in with this event (no file needed). */
export function googleEventUrl(e: VEvent): string {
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.summary,
    dates: `${ymd(e.date)}/${ymd(addDays(e.date, 1))}`,
    details: e.description.slice(0, 1500),
  });
  if (e.rrule) p.set('recur', `RRULE:${e.rrule}`);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
