import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { POPULAR } from '../domain/services';
import { backupDue, backupJson, snoozeBackup } from '../state/backup';
import { addDays, compare, diffDays } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { cadenceLabel, cadenceSuffix, monthlyEquivalent, nextDue } from '../domain/recurrence';
import { cancelByOf, computeKpis, eventsBetween, filterItems, keyDateOf, PHASE_LABEL, phaseOf, tabCounts, type CurrencyTotal } from '../domain/selectors';
import type { FilterTab, KpiId, PaymentItem, Phase } from '../domain/types';
import { buildIcs, googleEventUrl, itemEvents } from '../domain/ics';
import { useStore, useViewItems } from '../state/store';
import { reviewQueue } from '../domain/rules';
import { greeting } from '../ui/Onboarding';
import { useUi } from '../state/ui';
import { Feed, MiniCalendar } from '../ui/Calendar';
import { download, Menu, Seg, useFmt } from '../ui/common';
import { I } from '../ui/icons';
import { Monogram } from '../ui/Monogram';
import { Amount } from '../ui/Amount';
import { useMoveList } from '../ui/InstallHint';
import { isIOS, isStandalone } from '../state/device';

const TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'trial', label: 'Trials' }, { id: 'subscription', label: 'Subscriptions' }, { id: 'bill', label: 'Bills' }, { id: 'done', label: 'Done' },
];

function Money({ t, currency }: { t: CurrencyTotal; currency: string }) {
  return (
    <>
      <div className="kpi-value"><Amount cents={t.primary} currency={currency} /></div>
      {t.others.length > 0 && <div className="kpi-other tnum">+ {t.others.map(([c, v]) => formatMoney(v, c)).join(' + ')}</div>}
    </>
  );
}

function Kpis() {
  const { data, today } = useStore();
  const { tab, drill, setTab, setDrill, setSelected, open } = useUi();
  const fmt = useFmt();
  const cur = data.workspace.defaultCurrency;
  const items = useViewItems();
  const k = useMemo(() => computeKpis(items, today, cur, data.prefs.warnDays), [items, today, cur, data.prefs.warnDays]);
  const show = data.prefs.kpis;
  // Clicking a card filters the list below; clicking it again clears the filter.
  const activeId: KpiId | null = drill === 'due7' ? 'due7' : drill === 'recurring' ? 'monthly' : tab === 'trial' ? 'trials' : tab === 'done' ? 'saved' : null;
  const pick = (id: KpiId) => {
    setSelected(null);
    if (activeId === id) { setDrill('none'); setTab('all'); return; }
    if (id === 'due7') { setTab('all'); setDrill('due7'); }
    if (id === 'monthly') { setTab('all'); setDrill('recurring'); }
    if (id === 'trials') { setTab('trial'); setDrill('none'); }
    if (id === 'saved') { setTab('done'); setDrill('none'); }
    document.getElementById('list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const cards: { id: KpiId; label: string; icon: ReactNode; tone: string; body: ReactNode; sub: ReactNode; math?: 'monthly' | 'saved' }[] = [
    {
      id: 'due7', label: 'Due in next 7 days', icon: <I.Clock />, tone: 'payment',
      body: <Money t={k.due7} currency={cur} />,
      sub: k.due7.count ? <><b>{k.due7.count}</b> charge{k.due7.count === 1 ? '' : 's'} · {fmt.date(k.due7.from)} – {fmt.date(k.due7.to)}{k.due7.overdue ? <> · <b style={{ color: 'var(--cancel)' }}>{k.due7.overdue} overdue</b></> : null}</> : <>Nothing due through {fmt.date(k.due7.to)}</>,
    },
    {
      id: 'monthly', label: 'Monthly subscriptions & bills', icon: <I.Repeat />, tone: 'trial', math: 'monthly',
      body: <Money t={k.monthly} currency={cur} />,
      sub: k.monthly.subscriptions + k.monthly.bills ? <><b>{k.monthly.subscriptions}</b> subscription{k.monthly.subscriptions === 1 ? '' : 's'} · <b>{k.monthly.bills}</b> bill{k.monthly.bills === 1 ? '' : 's'} · per month</> : <>No recurring costs yet</>,
    },
    {
      id: 'trials', label: 'Active free trials', icon: <I.Hourglass />, tone: 'warn',
      body: <div className="kpi-value">{k.trials.count}<small>{k.trials.count === 1 ? 'trial' : 'trials'}</small></div>,
      sub: k.trials.count ? <>{k.trials.endingSoon ? <><b style={{ color: 'var(--cancel)' }}>{k.trials.endingSoon} ending soon</b> · </> : null}Next cancel-by {k.trials.nextCancelBy ? <b>{fmt.date(k.trials.nextCancelBy)}</b> : '—'}</> : <>No trials running</>,
    },
    {
      id: 'saved', label: 'Saved by cancelling', icon: <I.Piggy />, tone: 'done', math: 'saved',
      body: <Money t={k.saved} currency={cur} />,
      sub: k.saved.count ? <>a month · from <b>{k.saved.count}</b> cancelled item{k.saved.count === 1 ? '' : 's'}</> : <>Cancel something to start saving</>,
    },
  ];
  const visible = cards.filter(c => show[c.id]);
  if (!visible.length) return null;
  return (
    <div className="kpis" data-n={Object.values(show).filter(Boolean).length} role="group" aria-label="Summary">
      {visible.map(c => (
        <div key={c.id} className="card kpi" role="button" tabIndex={0} aria-pressed={activeId === c.id}
          aria-label={`${c.label}. Show these in the list.`}
          onClick={() => pick(c.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(c.id); } }}>
          <div className="kpi-top">
            <span className="kpi-label"><span className="kpi-ico" style={{ background: `var(--${c.tone}-soft)`, color: `var(--${c.tone})` }}>{c.icon}</span>{c.label}</span>
            {c.math && <button type="button" className="btn btn-ghost btn-sm btn-icon kpi-math" aria-label={`How ${c.label.toLowerCase()} is calculated`} title="How it’s calculated"
              onClick={e => { e.stopPropagation(); open({ kind: 'breakdown', which: c.math! }); }}><I.Calc /></button>}
          </div>
          {c.body}
          <div className="kpi-sub">{c.sub}</div>
        </div>
      ))}
    </div>
  );
}

/** Urgent things at the top: trials to cancel today/soon and overdue bills. */
function Alerts() {
  const { data, today, act } = useStore();
  const { open } = useUi();
  const fmt = useFmt();
  const viewItems = useViewItems();
  const urgent = viewItems
    .map(i => ({ i, p: phaseOf(i, today, data.prefs.warnDays) }))
    .filter(({ p }) => p === 'cancel-today' || p === 'overdue' || p === 'ending-soon')
    .sort((a, b) => compare(keyDateOf(a.i, today)!, keyDateOf(b.i, today)!));
  if (!urgent.length) return null;
  const first = urgent[0]!;
  const rest = urgent.length - 1;
  const cb = cancelByOf(first.i);
  const text = first.p === 'overdue'
    ? <><b>{first.i.title}</b> was due {fmt.rel(nextDue(first.i, today)!).toLowerCase()} ({formatMoney(first.i.amount, first.i.currency)}).</>
    : <><b>Cancel {first.i.title} {cb && diffDays(today, cb) <= 0 ? 'today' : `by ${fmt.date(cb!, { weekday: true })}`}</b> to avoid a {formatMoney(first.i.amount, first.i.currency)} charge on {fmt.date(first.i.trialEndsAt!)}.</>;
  return (
    <div className={`banner ${first.p === 'ending-soon' ? 'info' : 'warn'}`} role="alert">
      <I.Alert />
      <div className="grow">{text}{rest > 0 && <span className="muted"> And {rest} more need{rest === 1 ? 's' : ''} attention.</span>}</div>
      {first.i.url && <a className="btn btn-sm" href={first.i.url} target="_blank" rel="noreferrer"><I.External />Open site</a>}
      {first.p === 'overdue'
        ? <button type="button" className="btn btn-sm btn-primary" onClick={() => act({ type: 'markPaid', id: first.i.id, today }, `Marked ${first.i.title} paid`)}><I.Check />Mark paid</button>
        : <button type="button" className="btn btn-sm btn-primary" onClick={() => act({ type: 'cancel', id: first.i.id, today }, `Cancelled ${first.i.title}. Nice save.`)}><I.Check />I cancelled it</button>}
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => open({ kind: 'item', id: first.i.id })}>Details</button>
    </div>
  );
}

const PHASE_ICON: Partial<Record<Phase, ReactNode>> = { 'cancel-today': <I.Alert />, overdue: <I.Alert />, 'ending-soon': <I.Clock />, cancelled: <I.Check />, paid: <I.Check />, converted: <I.Repeat /> };

function Row({ item, highlighted }: { item: PaymentItem; highlighted: boolean }) {
  const { data, today, act } = useStore();
  const { open, setHoverItem } = useUi();
  const fmt = useFmt();
  const phase = phaseOf(item, today, data.prefs.warnDays);
  const key = keyDateOf(item, today);
  const done = item.status !== 'active';
  const runningTrial = item.type === 'trial' && phase !== 'converted' && !done;
  const whenLabel = done ? (item.status === 'cancelled' ? 'Cancelled' : 'Paid') : runningTrial ? 'Cancel by' : phase === 'overdue' ? 'Was due' : 'Next charge';
  const eq = monthlyEquivalent(item.amount, item.cadence);
  // Under 48 hours to act (cancel-by for trials, the charge for everything else): a warm badge with a pulsing dot.
  const left = key && !done && phase !== 'converted' && phase !== 'overdue' ? diffDays(today, key) : null;
  const urgent = left !== null && left <= 1;
  const urgentLabel = !urgent ? '' : runningTrial ? (left! <= 0 ? 'Cancel today' : 'Cancel by tomorrow') : left! <= 0 ? 'Due today' : 'Due tomorrow';
  const cancel = () => act({ type: 'cancel', id: item.id, today }, `Cancelled ${item.title}`);
  const canMarkPaid = !done && (!item.autoRenew || item.cadence.unit === 'once');
  return (
    <li className={`item${done ? ' is-done' : ''}${highlighted ? ' hl' : ''}`} onClick={() => open({ kind: 'item', id: item.id })}
      onMouseEnter={() => setHoverItem(item.id)} onMouseLeave={() => setHoverItem(null)}>
      <Monogram name={item.title} muted={done} />
      <div className="item-main">
        <div className="item-title">
          <button type="button" className="t" style={{ all: 'unset', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={e => { e.stopPropagation(); open({ kind: 'item', id: item.id }); }}>{item.title}</button>
          {urgent ? <span className="badge urgent"><i className="pulse" aria-hidden="true" />{urgentLabel}</span>
            : item.status === 'cancelled' && item.savedMonthlyAmount > 0 ? <span className="badge saved"><I.Check />Saved</span>
            : phase !== 'upcoming' && <span className={`badge ${phase}`}>{PHASE_ICON[phase]}{PHASE_LABEL[phase]}</span>}
          {item.sample && <span className="badge sample">Sample</span>}
          {item.flagged && !done && <span className="badge flagged"><I.Flag />To cancel</span>}
          {item.shared && data.profile?.household === 'partner' && <span className="badge shared"><I.Users />Shared</span>}
          {item.taxDeductible && <span className="badge tax" title="Tax-deductible"><I.Receipt />Tax</span>}
        </div>
        <div className="item-meta">
          <span className={`type-pill ${item.type}`}>{item.type === 'trial' ? 'Trial' : item.type === 'bill' ? 'Bill' : 'Subscription'}</span>
          {[item.splits ? item.splits.map(x => x.category).join(' + ') : item.category, cadenceLabel(item.cadence), ...(item.tags ?? [])].filter(Boolean).join(' · ')}
          {key && <span className="when-inline"> · {whenLabel.toLowerCase()} {fmt.date(key)}</span>}
        </div>
      </div>
      <div className="item-when">
        {key ? <><div className="d tnum">{whenLabel} {fmt.date(key, { weekday: !done })}</div><div className="r">{fmt.rel(key)}</div></> : <span className="muted">—</span>}
      </div>
      <div className="item-amt">
        <Amount cents={item.amount} currency={item.currency} /><small>{cadenceSuffix(item.cadence)}</small>
        {item.status === 'cancelled' && item.savedMonthlyAmount > 0 ? <span className="eq pos">+{formatMoney(item.savedMonthlyAmount, item.currency)}/mo saved</span>
          : eq && (item.cadence.unit !== 'month' || item.cadence.every !== 1) ? <span className="eq">≈ {formatMoney(eq, item.currency)}/mo</span> : null}
      </div>
      <div className="item-actions">
        <div className="quick" onClick={e => e.stopPropagation()}>
          {canMarkPaid && <button type="button" className="qbtn" onClick={() => act({ type: 'markPaid', id: item.id, today }, `Marked ${item.title} paid`)}><I.Check />Mark paid</button>}
          {!done && <button type="button" className="qbtn save" onClick={cancel}><I.Ban />{runningTrial ? 'Cancel trial' : 'Cancel & save'}</button>}
          <button type="button" className="qbtn icon" aria-label={`Edit ${item.title}`} title="Edit" onClick={() => open({ kind: 'item', id: item.id })}><I.Edit /></button>
        </div>
        <Menu label={`Actions for ${item.title}`}>{close => <>
          <button role="menuitem" onClick={() => { close(); open({ kind: 'item', id: item.id }); }}><I.Edit />Edit</button>
          {!done && (!item.autoRenew || item.cadence.unit === 'once') && <button role="menuitem" onClick={() => { close(); act({ type: 'markPaid', id: item.id, today }, `Marked ${item.title} paid`); }}><I.Check />Mark paid</button>}
          {!done && <button role="menuitem" onClick={() => { close(); act({ type: 'cancel', id: item.id, today }, `Cancelled ${item.title}`); }}><I.Ban />{runningTrial ? 'I cancelled this trial' : 'I cancelled this'}</button>}
          {done && <button role="menuitem" onClick={() => { close(); act({ type: 'reactivate', id: item.id }, `${item.title} is active again`); }}><I.Undo />Make active again</button>}
          {!done && <button role="menuitem" onClick={() => { close(); download(`${item.title.replace(/[^\w-]+/g, '-').toLowerCase()}.ics`, buildIcs([item], today, data.prefs.reminderHour), 'text/calendar'); }}><I.Calendar />Add to my calendar (.ics file)</button>}
          {!done && (() => { const ev = itemEvents(item, today, data.prefs.reminderHour)[0]; return ev ? <a role="menuitem" href={googleEventUrl(ev)} target="_blank" rel="noopener noreferrer" onClick={close}><I.Calendar />Add to Google Calendar</a> : null; })()}
          {item.url && <a role="menuitem" href={item.url} target="_blank" rel="noreferrer" onClick={close}><I.External />Open website</a>}
          <hr />
          <button role="menuitem" className="danger" onClick={() => { close(); act({ type: 'delete', id: item.id }, `Deleted ${item.title}`); }}><I.Trash />Delete</button>
        </>}</Menu>
      </div>
    </li>
  );
}

function List() {
  const { paste } = useMoveList();
  const { data, today, dispatch } = useStore();
  const { tab, setTab, drill, setDrill, query, setQuery, selected, setSelected, hover } = useUi();
  const fmt = useFmt();
  const search = useRef<HTMLInputElement>(null);
  const all = useViewItems();
  const counts = useMemo(() => tabCounts(all), [all]);
  const items = useMemo(() => filterItems(all, tab, drill, query, today), [all, tab, drill, query, today]);
  // Items with something on the selected (or hovered) calendar day get highlighted, keeping list and calendar in step.
  const focusDay = selected ?? hover;
  const dayIds = useMemo(() => new Set(focusDay ? eventsBetween(all, focusDay, focusDay, today).map(e => e.item.id) : []), [focusDay, all, today]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); search.current?.focus(); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  const hasFilters = drill !== 'none' || !!selected || !!query;
  return (
    <section className="card" id="list" aria-label="Payments" style={{ scrollMarginTop: 80 }}>
      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="Filter">
          {TABS.map(t => (
            <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); if (t.id !== 'all') setDrill('none'); }}>
              {t.label}<span className="count">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <div className="search">
          <I.Search />
          <input ref={search} className="input" type="search" placeholder="Search" aria-label="Search payments" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }} />
          {!query && <span className="kbd">/</span>}
        </div>
      </div>
      {hasFilters && (
        <div className="filters" aria-label="Active filters">
          <span className="hint">Filtered by</span>
          {drill === 'due7' && <span className="chip static">Due in next 7 days<button className="x" aria-label="Clear" onClick={() => setDrill('none')}><I.X width={13} height={13} /></button></span>}
          {drill === 'recurring' && <span className="chip static">Recurring costs<button className="x" aria-label="Clear" onClick={() => setDrill('none')}><I.X width={13} height={13} /></button></span>}
          {selected && <span className="chip static">Highlighting {fmt.date(selected, { weekday: true })}<button className="x" aria-label="Clear" onClick={() => setSelected(null)}><I.X width={13} height={13} /></button></span>}
          {query && <span className="chip static">“{query}”<button className="x" aria-label="Clear" onClick={() => setQuery('')}><I.X width={13} height={13} /></button></span>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDrill('none'); setSelected(null); setQuery(''); }}>Clear all</button>
        </div>
      )}
      {items.length ? (
        <ul className="list">{items.map(i => <Row key={i.id} item={i} highlighted={dayIds.has(i.id)} />)}</ul>
      ) : data.items.length === 0 ? (
        <FirstRun onSample={() => dispatch({ type: 'loadSample', today })} onPaste={isIOS() && isStandalone() ? () => void paste() : undefined} />
      ) : (
        <div className="empty">
          <div className="empty-ico"><I.Search /></div>
          <h3>{tab === 'done' ? 'Nothing done yet' : 'No matches'}</h3>
          <p>{tab === 'done' ? 'Cancelled and paid items move here.' : 'Try another tab or clear the filters.'}</p>
          {hasFilters && <div className="acts"><button type="button" className="btn" onClick={() => { setDrill('none'); setSelected(null); setQuery(''); }}>Clear filters</button></div>}
        </div>
      )}
    </section>
  );
}

/* ---------- first run: a faded preview of what the page becomes, and one-tap popular services ---------- */
const GHOST = [
  { n: 'Netflix', t: 'Streaming trial', m: 'Free trial · Streaming · cancel by Fri', a: '$17.99' },
  { n: 'Spotify', t: 'Music', m: 'Subscription · Music · monthly', a: '$11.99' },
  { n: 'Phone', t: 'Phone bill', m: 'Bill · Utilities · monthly', a: '$45.00' },
];
function FirstRun({ onSample, onPaste }: { onSample: () => void; onPaste?: () => void }) {
  const { open } = useUi();
  return (
    <div className="firstrun">
      <div className="ghost" aria-hidden="true">
        {GHOST.map(g => (
          <div className="ghost-row" key={g.t}>
            <Monogram name={g.n} size={34} />
            <span className="ghost-main"><b>{g.t}</b><small>{g.m}</small></span>
            <span className="ghost-amt tnum">{g.a}</span>
          </div>
        ))}
      </div>
      <div className="firstrun-body">
        <h3>Start with what you already pay for</h3>
        <p>Tap one to add it. We fill in a typical price and the cancel page; change anything.</p>
        <div className="quick-add" role="group" aria-label="Add a popular service">
          {POPULAR.map(s => (
            <button type="button" key={s.name} className="qa-chip" onClick={() => open({ kind: 'item', id: null, type: 'subscription', prefill: s })}>
              <Monogram name={s.name} size={24} />{s.name}<span className="qa-price tnum">${s.amount}</span>
            </button>
          ))}
        </div>
        <div className="acts">
          <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'item', id: null, type: 'trial' })}><I.Plus />Add a free trial</button>
          {onPaste && <button type="button" className="btn" onClick={onPaste}><I.Upload />Paste my list from Safari</button>}
          <button type="button" className="btn btn-ghost" onClick={onSample}><I.List />Try it with sample data</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- a gentle backup nudge: lists live only in this browser ---------- */
function BackupReminder() {
  const { data, today } = useStore();
  const real = data.items.filter(i => !i.sample).length;
  const [, bump] = useState(0);
  if (!backupDue(real)) return null;
  return (
    <div className="banner backup" role="note">
      <I.Shield />
      <div className="grow"><b>Keep a copy of your list.</b> It’s saved only in this browser, so clearing site data would erase it. A backup file takes a second.</div>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => { backupJson(data, today); bump(n => n + 1); }}><I.Download />Download backup</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => { snoozeBackup(); bump(n => n + 1); }}>Not now</button>
    </div>
  );
}

export function PaymentsPage() {
  const { data, today, dispatch } = useStore();
  const { selected, setSelected, open } = useUi();
  const fmt = useFmt();
  const prefs = data.prefs;
  const viewItems = useViewItems();
  const toReview = useMemo(() => reviewQueue(viewItems, today).length, [viewItems, today]);
  const partner = data.profile?.household === 'partner';
  const first = data.profile?.firstName;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{first ? `${greeting()}, ${first}` : 'My payments'}</h1>
          <p className="sub">{first && 'Your payments · '}{fmt.date(today, { weekday: true, year: true })} · {viewItems.filter(i => i.status === 'active').length} active</p>
        </div>
        <div className="page-actions">
          {partner && <Seg label="Whose payments" value={prefs.householdView} onChange={v => dispatch({ type: 'prefs', prefs: { householdView: v } })}
            options={[{ v: 'household', l: <><I.Users /><span className="lbl-long">Household</span></> }, { v: 'mine', l: <><I.User /><span className="lbl-long">My view</span></> }]} />}
          {data.items.length > 0 && <button type="button" className="btn btn-review" title="Review charges (R)" aria-keyshortcuts="R" onClick={() => open({ kind: 'review' })}>
            <I.Check /><span className="lbl-long">Review</span>{toReview > 0 && <span className="count tnum" aria-label={`${toReview} to review`}>{toReview}</span>}</button>}
          <button type="button" className="btn" onClick={() => open({ kind: 'customize' })}><I.Sliders /><span className="lbl-long">Customize this page</span></button>
          <button type="button" className="btn" onClick={() => open({ kind: 'export' })}><I.Calendar /><span className="lbl-long">Link to my calendar</span></button>
        </div>
      </div>
      <Alerts />
      <BackupReminder />
      <Kpis />
      <div className={`split${prefs.showComingUp ? '' : ' solo'}`}>
        <List />
        {prefs.showComingUp && (
          <aside className="aside">
            <MiniCalendar />
            {selected
              ? <Feed key={selected} from={selected} to={selected} title={fmt.date(selected, { weekday: true })} emptyText="Nothing on this day" includeDone
                  action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Show all</button>} />
              : <Feed from={today} to={addDays(today, 30)} title="Coming up" action={<a className="btn btn-ghost btn-sm" href="#/calendar">Open full calendar<I.Right /></a>} />}
          </aside>
        )}
      </div>
    </>
  );
}
