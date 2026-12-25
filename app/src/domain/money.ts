import type { Cents } from './types';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'JPY', 'MXN', 'BRL', 'CHF', 'SEK', 'SGD'] as const;

const fmtCache = new Map<string, Intl.NumberFormat>();
function nf(currency: string, compact = false): Intl.NumberFormat {
  const key = currency + (compact ? ':c' : '');
  let f = fmtCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat('en-US', { style: 'currency', currency, ...(compact ? { maximumFractionDigits: 0 } : {}) });
    } catch {
      f = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
    }
    fmtCache.set(key, f);
  }
  return f;
}

/** The shared currency formatter (also used to split amounts into sign, whole and cents). */
export const moneyFormat = (currency: string) => nf(currency);

/** Digits after the decimal point for a currency: 2 for USD, 0 for JPY. */
export function minorDigits(currency: string): number {
  return nf(currency).resolvedOptions().maximumFractionDigits ?? 2;
}

export function formatMoney(amount: Cents, currency: string, opts: { compact?: boolean } = {}): string {
  const major = amount / 10 ** minorDigits(currency);
  return nf(currency, opts.compact && Math.abs(major) >= 1000).format(major);
}

/**
 * Parse what someone typed into a price field: "$12.99", "1,299", "12,99", "€ 8".
 * Returns minor units, or null if it isn't a usable non-negative amount.
 * A lone comma followed by exactly 1–2 digits is read as a decimal comma.
 */
export function parseMoney(input: string, currency: string): Cents | null {
  let s = input.trim().replace(/[^\d.,-]/g, '');
  if (!s || s.includes('-')) return null;
  if (!s.includes('.') && /^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  s = s.replace(/,/g, '');
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n > 1e9) return null;
  return Math.round(n * 10 ** minorDigits(currency));
}

/** The editable text for an amount, e.g. 1299 → "12.99". */
export function toInput(amount: Cents, currency: string): string {
  const d = minorDigits(currency);
  return (amount / 10 ** d).toFixed(d);
}

/** Sum amounts grouped by currency. Totals across currencies are never added together without an exchange rate. */
export function sumByCurrency(rows: { amount: Cents; currency: string }[]): Map<string, Cents> {
  const m = new Map<string, Cents>();
  for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + r.amount);
  return m;
}
