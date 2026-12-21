import { minorDigits } from './money';
import type { PaymentItem } from './types';

/** Column order for CSV export and the columns CSV import understands. */
export const CSV_COLUMNS = [
  'id', 'type', 'title', 'category', 'amount', 'currency', 'cadence', 'every', 'startDate', 'dueDate',
  'trialEndsAt', 'cancelByDate', 'status', 'autoRenew', 'reminderOffsets', 'paidThrough', 'cancelledAt', 'paidAt',
  'savedMonthlyAmount', 'url', 'notes',
] as const;

function cell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v);
  // Quote anything with a delimiter, quote or newline. Also neutralise a leading
  // =, +, - or @ so a spreadsheet doesn't run the cell as a formula (CSV injection).
  const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const major = (cents: number, currency: string) => (cents / 10 ** minorDigits(currency)).toFixed(minorDigits(currency));

export function toCsv(items: PaymentItem[]): string {
  const rows = items.map(i => [
    i.id, i.type, i.title, i.category, major(i.amount, i.currency), i.currency, i.cadence.unit, i.cadence.every, i.startDate, i.dueDate,
    i.trialEndsAt, i.cancelByDate, i.status, i.autoRenew, i.reminderOffsets.join(';'), i.paidThrough, i.cancelledAt, i.paidAt,
    major(i.savedMonthlyAmount, i.currency), i.url, i.notes,
  ].map(cell).join(','));
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

/** RFC 4180 parser: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(f => f !== '')) rows.push(row);
  return rows;
}

/**
 * CSV rows → raw item objects for `normalizeItem`. Amounts come in as major
 * units ("12.99") and are converted to minor units here. Unknown columns are ignored.
 */
export function csvToRawItems(text: string): Record<string, unknown>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const cols = header.map(h => h.trim());
  const num = (v: string | undefined) => (v && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  return rows.map(r => {
    const o: Record<string, string> = {};
    cols.forEach((c, i) => { o[c] = (r[i] ?? '').replace(/^'(?=[=+\-@])/, ''); });
    const currency = (o.currency || 'USD').toUpperCase();
    const toMinor = (v: string | undefined) => { const n = num(v); return n === undefined ? undefined : Math.round(n * 10 ** minorDigits(currency)); };
    return {
      ...o,
      currency,
      amount: toMinor(o.amount),
      savedMonthlyAmount: toMinor(o.savedMonthlyAmount),
      cadence: { unit: o.cadence || 'month', every: num(o.every) ?? 1 },
      autoRenew: o.autoRenew === '' || o.autoRenew === undefined ? undefined : /^(true|yes|1)$/i.test(o.autoRenew),
      reminderOffsets: o.reminderOffsets === undefined ? undefined : o.reminderOffsets,
    };
  });
}
