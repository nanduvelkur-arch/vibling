import { useMemo, type ReactNode } from 'react';
import { addDays, addMonths, compare, endOfMonth, formatMonth, monthGrid, parse, startOfMonth, weekdayLabels } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { eventsBetween } from '../domain/selectors';
import type { CalendarEvent, EventKind, PlainDate } from '../domain/types';
import { useStore, useViewItems } from '../state/store';
import { useUi } from '../state/ui';
import { useFmt } from './common';
import { I, KIND_LABEL, Legend, Marker } from './icons';

/** Events grouped by date for a visible range. */
export function useEventsByDay(from: PlainDate, to: PlainDate) {
  const { today } = useStore();
  const items = useViewItems();
  return useMemo(() => {
    const m = new Map<PlainDate, CalendarEvent[]>();
    for (const e of eventsBetween(items, from, to, today)) {
      const list = m.get(e.date) ?? [];
      list.push(e);
      m.set(e.date, list);
    }
    return m;
  }, [items, from, to, today]);
}

/** Screen-reader label for a day cell: "Tuesday, December 22: 2 events: Last day to cancel Streamly…". */
function dayLabel(date: PlainDate, events: CalendarEvent[], fmtDate: (d: PlainDate) => string): string {
  if (!events.length) return fmtDate(date);
  return `${fmtDate(date)}: ${events.map(e => `${KIND_LABEL[e.kind]}, ${e.item.title}`).join('; ')}`;
}

function MonthNav({ compact = false }: { compact?: boolean }) {
  const { today } = useStore();
  const { month, setMonth } = useUi();
  return (
    <div className="cal-head">
      <h2 aria-live="polite">{formatMonth(month)}</h2>
      {!compact && <button type="button" className="btn btn-sm" onClick={() => setMonth(today)}>Today</button>}
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1, 1))}><I.Left /></button>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1, 1))}><I.Right /></button>
    </div>
  );
}

const kindsOf = (evs: CalendarEvent[]): EventKind[] => [...new Set(evs.map(e => e.kind))];

/** Compact month used on My Payments. Picking a day filters Coming Up; hovering a feed row lights up its day here. */
export function MiniCalendar() {
  const { data, today } = useStore();
  const { month, selected, setSelected, hover, setHover } = useUi();
  const fmt = useFmt();
  const grid = useMemo(() => monthGrid(month, data.prefs.weekStartsOn), [month, data.prefs.weekStartsOn]);
  const byDay = useEventsByDay(grid[0]!, grid[41]!);
  const curMonth = parse(month).m;
  return (
    <section className="card mini" aria-label="Calendar">
      <div className="card-head" style={{ paddingTop: 10, paddingBottom: 10 }}><MonthNav compact /></div>
      <div className="cal-grid" style={{ padding: '6px 10px 0' }}>
        {weekdayLabels(data.prefs.weekStartsOn, 'narrow').map((w, i) => <div className="cal-dow" key={i}>{w}</div>)}
      </div>
      <div className="cal-grid">
        {grid.map(d => {
          const evs = byDay.get(d) ?? [];
          const out = parse(d).m !== curMonth;
          return (
            <button type="button" key={d}
              className={`mini-day${out ? ' out' : ''}${d === today ? ' today' : ''}${hover === d && selected !== d ? ' hover-sync' : ''}`}
              aria-pressed={selected === d}
              aria-label={dayLabel(d, evs, x => fmt.date(x, { weekday: true }))}
              onClick={() => setSelected(selected === d ? null : d)}
              onMouseEnter={() => evs.length && setHover(d)} onMouseLeave={() => setHover(null)}>
              {parse(d).d}
              {evs.length > 0 && <span className="dots">{kindsOf(evs).slice(0, 3).map(k => <Marker key={k} kind={k} />)}</span>}
            </button>
          );
        })}
      </div>
      <div style={{ padding: '0 14px 12px' }}><Legend /></div>
    </section>
  );
}

/** Full-page month grid. */
export function FullMonth() {
  const { data, today } = useStore();
  const { month, selected, setSelected, open } = useUi();
  const fmt = useFmt();
  const grid = useMemo(() => monthGrid(month, data.prefs.weekStartsOn), [month, data.prefs.weekStartsOn]);
  const byDay = useEventsByDay(grid[0]!, grid[41]!);
  const curMonth = parse(month).m;
  return (
    <section className="card fullcal" aria-label={`Calendar for ${formatMonth(month)}`}>
      <div className="card-head"><MonthNav /></div>
      <div className="cal-grid" style={{ borderBottom: '1px solid var(--border)' }}>
        {weekdayLabels(data.prefs.weekStartsOn).map(w => <div className="cal-dow" key={w}>{w}</div>)}
      </div>
      <div className="cal-grid days">
        {grid.map(d => {
          const evs = byDay.get(d) ?? [];
          const out = parse(d).m !== curMonth;
          return (
            <div key={d} role="button" tabIndex={0} className={`fc-day${out ? ' out' : ''}${d === today ? ' today' : ''}`}
              aria-pressed={selected === d} aria-label={dayLabel(d, evs, x => fmt.date(x, { weekday: true }))}
              onClick={() => setSelected(selected === d ? null : d)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(selected === d ? null : d); } }}
              onDoubleClick={() => open({ kind: 'item', id: null })}>
              <span className="fc-num">{parse(d).d}</span>
              <div className="evs">
                {evs.slice(0, 3).map(e => (
                  <span key={e.key} className={`fc-ev ${e.kind}`} title={`${KIND_LABEL[e.kind]}: ${e.item.title}${e.amount ? ` · ${formatMoney(e.amount, e.item.currency)}` : ''}`}
                    onClick={ev => { ev.stopPropagation(); open({ kind: 'item', id: e.item.id }); }}>
                    <Marker kind={e.kind} /><span className="t">{e.item.title}</span>
                  </span>
                ))}
                {evs.length > 3 && <span className="fc-more">+{evs.length - 3} more</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const EVENT_TEXT: Record<EventKind, (title: string) => string> = {
  'cancel-by': t => `Last day to cancel ${t}`,
  'trial-end': t => `${t} trial ends`,
  payment: t => t,
  done: t => t,
};

function subText(e: CalendarEvent): string {
  if (e.kind === 'cancel-by') return 'Cancel today to pay nothing';
  if (e.kind === 'trial-end') return `Converts to paid · ${e.item.category || 'Trial'}`;
  if (e.kind === 'done') return e.item.status === 'cancelled' ? 'Cancelled' : 'Paid';
  return `${e.item.type === 'bill' ? 'Bill' : 'Subscription'}${e.item.autoRenew ? ' · auto' : ' · pay manually'}`;
}

/**
 * A day-grouped list of events: the Coming Up feed, the agenda view, and the
 * selected-day panel are all this component with different ranges.
 */
export function Feed({ from, to, title, emptyText = 'Nothing coming up', includeDone = false, action }: { from: PlainDate; to: PlainDate; title: string; emptyText?: string; includeDone?: boolean; action?: ReactNode }) {
  const { today } = useStore();
  const { setHover, hover, open, hoverItem, setHoverItem } = useUi();
  const fmt = useFmt();
  const byDay = useEventsByDay(from, to);
  const days = [...byDay.entries()]
    .map(([d, evs]) => [d, includeDone ? evs : evs.filter(e => e.kind !== 'done')] as const)
    .filter(([, evs]) => evs.length)
    .sort(([a], [b]) => compare(a, b));
  return (
    <section className="card" aria-label={title}>
      <div className="card-head"><h2>{title}</h2>{action}</div>
      {days.length === 0 ? (
        <div className="empty" style={{ padding: '28px 16px' }}>
          <div className="empty-ico"><I.Calendar /></div>
          <h3>{emptyText}</h3>
          <p>Add a trial, subscription or bill and it shows up here.</p>
        </div>
      ) : (
        <div className="feed-scroll">
          <ul className="feed">
            {days.map(([d, evs]) => {
              const total = evs.filter(e => e.kind !== 'done').reduce((s, e) => s + e.amount, 0);
              const cur = evs[0]!.item.currency;
              return (
                <li key={d}>
                  <div className="feed-day">
                    <span>{d === today ? 'Today' : compare(d, addDays(today, 1)) === 0 ? 'Tomorrow' : fmt.date(d, { weekday: true })}</span>
                    {total > 0 && <span className="tot">{formatMoney(total, cur)}</span>}
                  </div>
                  {evs.map(e => (
                    <button type="button" key={e.key} className={`feed-row ${e.kind === 'done' ? 'done' : ''}${hover === d || hoverItem === e.item.id ? ' hl' : ''}`}
                      onMouseEnter={() => { setHover(d); setHoverItem(e.item.id); }} onMouseLeave={() => { setHover(null); setHoverItem(null); }}
                      onFocus={() => setHover(d)} onBlur={() => setHover(null)}
                      onClick={() => open({ kind: 'item', id: e.item.id })}>
                      <Marker kind={e.kind} title={KIND_LABEL[e.kind]} />
                      <span style={{ minWidth: 0 }}>
                        <span className="t" style={{ display: 'block' }}>{EVENT_TEXT[e.kind](e.item.title)}</span>
                        <span className="s" style={{ display: 'block' }}>{subText(e)}</span>
                      </span>
                      <span className="a">{e.amount > 0 ? formatMoney(e.amount, e.item.currency) : ''}</span>
                    </button>
                  ))}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export const monthRange = (month: PlainDate) => [startOfMonth(month), endOfMonth(month)] as const;
