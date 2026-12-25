import { memo } from 'react';
import { minorDigits, moneyFormat } from '../domain/money';
import type { Cents } from '../domain/types';

/**
 * Money with a fintech hierarchy: the whole amount bold, the currency sign and the cents smaller and quieter.
 * "$1,234.56" → <sym>$</sym><int>1,234</int><dec>.56</dec>. Works for any currency and locale order ("12,50 €").
 */

export const Amount = memo(function Amount({ cents, currency, major, className = '' }: { cents?: Cents | number; currency: string; major?: number; className?: string }) {
  const value = major ?? (cents ?? 0) / 10 ** minorDigits(currency);
  const parts = moneyFormat(currency).formatToParts(value);
  const label = parts.map(p => p.value).join('');
  return (
    <span className={`amt${className ? ` ${className}` : ''}`} aria-label={label}>
      {parts.map((p, i) => {
        const k = p.type === 'currency' ? 'amt-sym' : p.type === 'decimal' || p.type === 'fraction' ? 'amt-dec' : p.type === 'literal' ? 'amt-gap' : 'amt-int';
        return <span key={i} className={k} aria-hidden="true">{p.value}</span>;
      })}
    </span>
  );
});
