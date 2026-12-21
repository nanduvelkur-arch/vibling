import type { PaymentItem, PlainDate } from './types';
import { monthlyEquivalent } from './recurrence';
import { normalizeItem } from './validate';

/**
 * Items saved by the classic Vibling site (web/index.html, now served at /classic/).
 * Both apps share an origin, so on someone's first visit to this app their classic
 * list is still in localStorage under this key and can be carried over.
 */
export const LEGACY_KEY = 'trialTracker.v1';

const TYPE: Record<string, PaymentItem['type']> = { trial: 'trial', sub: 'subscription', bill: 'bill', once: 'bill' };
const CADENCE: Record<string, PaymentItem['cadence']> = {
  week: { unit: 'week', every: 1 },
  month: { unit: 'month', every: 1 },
  quarter: { unit: 'month', every: 3 },
  year: { unit: 'year', every: 1 },
  once: { unit: 'once', every: 1 },
};

/**
 * Convert the classic site's saved body ({ items, isSample }) into PaymentItems.
 * Classic items look like { id, name, kind: trial|sub|bill|once, status, end, start,
 * price (dollars), per: week|month|quarter|year|once, url, notes }.
 * Returns [] for the classic site's own example list, so it isn't mistaken for real data.
 */
export function fromLegacy(body: unknown, today: PlainDate): PaymentItem[] {
  if (!body || typeof body !== 'object') return [];
  const b = body as { items?: unknown; isSample?: unknown };
  if (b.isSample === true || !Array.isArray(b.items)) return [];
  const out: PaymentItem[] = [];
  for (const raw of b.items) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    const kind = typeof t.kind === 'string' ? t.kind : 'trial';
    const per = kind === 'once' ? 'once' : typeof t.per === 'string' ? t.per : 'month';
    const price = typeof t.price === 'number' ? t.price : Number(t.price);
    const item = normalizeItem({
      id: typeof t.id === 'string' ? `classic-${t.id}` : undefined,
      type: TYPE[kind] ?? 'subscription',
      title: t.name,
      amount: Number.isFinite(price) ? Math.round(price * 100) : 0,
      cadence: CADENCE[per] ?? CADENCE.month,
      startDate: t.start,
      dueDate: t.end,
      trialEndsAt: kind === 'trial' ? t.end : undefined,
      status: t.status === 'cancelled' || t.status === 'paid' ? t.status : 'active',
      autoRenew: kind === 'trial' || kind === 'sub',
      notes: typeof t.notes === 'string' ? t.notes : typeof t.note === 'string' ? t.note : '',
      url: t.url,
    }, today);
    if (!item) continue;
    // Cancelling counted toward savings in the classic app too: keep that saving.
    if (item.status === 'cancelled' && item.type !== 'bill') item.savedMonthlyAmount = monthlyEquivalent(item.amount, item.cadence);
    out.push(item);
  }
  return out;
}
