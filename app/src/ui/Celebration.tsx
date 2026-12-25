import { useEffect } from 'react';
import { formatMoney } from '../domain/money';
import { endCelebration, useCelebration } from '../state/celebrate';
import { useStore } from '../state/store';
import { I } from './icons';

const SPARKS = Array.from({ length: 14 }, (_, i) => i);

/** Shown when something is marked "I cancelled this": what it saves, and the new total. */
export function Celebration() {
  const cheer = useCelebration();
  const { data } = useStore();
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(endCelebration, 8000);
    return () => clearTimeout(t);
  }, [cheer]);
  if (!cheer) return null;
  const item = data.items.find(i => i.id === cheer.itemId);
  if (!item || item.status !== 'cancelled') return null;
  const cur = item.currency;
  const monthly = item.savedMonthlyAmount;
  const total = data.items.filter(i => i.status === 'cancelled' && i.currency === cur).reduce((s, i) => s + i.savedMonthlyAmount, 0);
  const count = data.items.filter(i => i.status === 'cancelled' && i.currency === cur && i.savedMonthlyAmount > 0).length;
  const wasTrial = item.type === 'trial';
  return (
    <div className="cheer-wrap" role="status" aria-live="polite">
      <div className="cheer" key={cheer.key}>
        <div className="cheer-badge" aria-hidden="true">
          {SPARKS.map(i => <i key={i} style={{ ['--a' as string]: `${(360 / SPARKS.length) * i}deg`, ['--d' as string]: `${i % 3 * 40}ms` }} />)}
          <svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" /><path d="M14.5 24.5l6.5 6.5 13-13" /></svg>
        </div>
        <div className="cheer-text">
          <b>{wasTrial ? `Trial cancelled: ${item.title}` : `Cancelled ${item.title}`}</b>
          {monthly > 0
            ? <span>You’re keeping <b className="pos">{formatMoney(monthly, cur)}</b> a month, <b className="pos">{formatMoney(monthly * 12, cur)}</b> a year.</span>
            : <span>One less thing to pay for.</span>}
          {count > 1 && <span className="muted">Saved by cancelling: <b>{formatMoney(total, cur)}</b> a month from {count} things.</span>}
        </div>
        <div className="cheer-acts">
          <button type="button" className="btn btn-sm" onClick={() => { cheer.undo(); endCelebration(); }}><I.Undo />Undo</button>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={endCelebration}><I.X /></button>
        </div>
      </div>
    </div>
  );
}
