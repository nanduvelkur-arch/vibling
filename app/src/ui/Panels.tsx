import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { buildIcs, itemEvents } from '../domain/ics';
import { formatMoney } from '../domain/money';
import { cadenceLabel, monthlyEquivalent, monthlyFormula } from '../domain/recurrence';
import { phaseOf } from '../domain/selectors';
import type { DateFormat, FilterTab, KpiId, PaymentItem } from '../domain/types';
import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import { googleSubscribeUrl, outlookSubscribeUrl, feedUrl, startLink, stopLink, syncNow, useCalendarLink, webcalUrl, type CalendarLink } from '../state/calendarLink';
import { Dialog, Drawer, download, Important, Seg, Switch, useFmt } from './common';
import { isIOS, isStandalone } from '../state/device';
import { I } from './icons';
import { reminderLabel } from './ItemDrawer';

/* ------------------------------------------------------------------ */
/* Customize this page                                                 */
/* ------------------------------------------------------------------ */

const KPI_NAMES: Record<KpiId, string> = { due7: 'Due in next 7 days', monthly: 'Monthly subscriptions & bills', trials: 'Active free trials', saved: 'Saved by cancelling' };

export function CustomizeDrawer({ onClose }: { onClose: () => void }) {
  const { data, today, dispatch } = useStore();
  const { setTab } = useUi();
  const p = data.prefs;
  const set = (prefs: Partial<typeof p>) => dispatch({ type: 'prefs', prefs });
  const example = useFmt().date(today, { weekday: true });
  return (
    <Drawer title="Customize this page" subtitle="Changes save automatically on this device." onClose={onClose}
      footer={<><span className="grow hint">Preview updates live behind this panel.</span><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></>}>
      <div className="section-title">Summary cards</div>
      <div className="stack">
        {(Object.keys(KPI_NAMES) as KpiId[]).map(id => (
          <Switch key={id} label={KPI_NAMES[id]} checked={p.kpis[id]} onChange={v => set({ kpis: { ...p.kpis, [id]: v } })} />
        ))}
        <Switch label="Calendar and Coming up" hint="The side panel next to your list." checked={p.showComingUp} onChange={v => set({ showComingUp: v })} />
      </div>

      <div className="section-title">Defaults</div>
      <label className="field"><span>Open My payments on</span>
        <select className="select" value={p.defaultFilter} onChange={e => { set({ defaultFilter: e.target.value as FilterTab }); setTab(e.target.value as FilterTab); }}>
          <option value="all">All</option><option value="trial">Trials</option><option value="subscription">Subscriptions</option><option value="bill">Bills</option><option value="done">Done</option>
        </select>
      </label>
      <div className="field"><span className="label">Calendar opens in</span>
        <Seg label="Calendar view" full value={p.defaultCalendarView} onChange={v => set({ defaultCalendarView: v })} options={[{ v: 'month', l: 'Month' }, { v: 'agenda', l: 'Agenda' }]} />
      </div>
      <div className="field"><span className="label">Week starts on</span>
        <Seg label="Week starts on" full value={p.weekStartsOn} onChange={v => set({ weekStartsOn: v })} options={[{ v: 0, l: 'Sunday' }, { v: 1, l: 'Monday' }]} />
      </div>
      <label className="field"><span>Date format</span>
        <select className="select" value={p.dateFormat} onChange={e => set({ dateFormat: e.target.value as DateFormat })}>
          <option value="short">Dec 21 (month first)</option><option value="day-first">21 Dec (day first)</option><option value="iso">2026-12-21 (ISO)</option>
        </select>
        <span className="hint">Today shows as {example}.</span>
      </label>

      <div className="section-title">Look</div>
      <div className="field"><span className="label">Theme</span>
        <Seg label="Theme" full value={p.theme} onChange={v => set({ theme: v })}
          options={[{ v: 'light', l: <><I.Sun width={14} height={14} />Light</> }, { v: 'dark', l: <><I.Moon width={14} height={14} />Dark</> }, { v: 'system', l: <><I.Monitor width={14} height={14} />Auto</> }]} />
      </div>
      <div className="field"><span className="label">Density</span>
        <Seg label="Density" full value={p.density} onChange={v => set({ density: v })} options={[{ v: 'comfortable', l: 'Comfortable' }, { v: 'compact', l: 'Compact' }]} />
      </div>

      <div className="section-title">Reminders</div>
      <label className="field"><span>Warn about trials ending within</span>
        <select className="select" value={p.warnDays} onChange={e => set({ warnDays: Number(e.target.value) })}>
          {[1, 2, 3, 5, 7, 14].map(n => <option key={n} value={n}>{n} day{n === 1 ? '' : 's'} of the cancel-by date</option>)}
        </select>
      </label>
      <label className="field"><span>Reminder time in calendar files</span>
        <select className="select" value={p.reminderHour} onChange={e => set({ reminderHour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h % 12 || 12}:00 {h < 12 ? 'am' : 'pm'}</option>)}
        </select>
      </label>
      <div className="field"><span className="label">Default reminders for new items</span>
        <div className="chips">
          {[7, 3, 2, 1, 0].map(d => (
            <button type="button" key={d} className="chip" aria-pressed={p.defaultReminders.includes(d)}
              onClick={() => set({ defaultReminders: p.defaultReminders.includes(d) ? p.defaultReminders.filter(x => x !== d) : [...p.defaultReminders, d].sort((a, b) => b - a) })}>
              {p.defaultReminders.includes(d) && <I.Check width={13} height={13} />}{reminderLabel(d)}
            </button>
          ))}
        </div>
      </div>
      <NotificationSwitch />
    </Drawer>
  );
}

export function NotificationSwitch() {
  const { data, dispatch, toast } = useStore();
  const supported = typeof Notification !== 'undefined';
  const [perm, setPerm] = useState(supported ? Notification.permission : 'denied');
  const on = data.prefs.browserNotifications && perm === 'granted';
  return (
    <Switch label="Browser notifications" checked={on}
      hint={!supported ? (isIOS() && !isStandalone() ? 'On iPhone and iPad, add Vibling to your Home Screen first, then turn this on in the app.' : 'This browser doesn’t support notifications.') : perm === 'denied' ? 'Blocked in your browser’s site settings.' : (isStandalone() ? 'Shows reminders when you open Vibling on their day. For reminders when it’s closed, link your calendar.' : 'Shows reminders while Vibling is open in a tab. For reminders when it’s closed, link your calendar.')}
      onChange={async v => {
        if (!supported) return;
        if (v && Notification.permission !== 'granted') {
          const r = await Notification.requestPermission();
          setPerm(r);
          if (r !== 'granted') { toast('Notifications weren’t allowed'); return; }
        }
        dispatch({ type: 'prefs', prefs: { browserNotifications: v } });
      }} />
  );
}

/* ------------------------------------------------------------------ */
/* Add all to my calendar                                              */
/* ------------------------------------------------------------------ */

type Scope = 'all' | 'trials' | 'recurring';

function FileExport({ ids, onClose, tabs }: { ids?: string[]; onClose: () => void; tabs?: ReactNode }) {
  const { data, today, toast } = useStore();
  const [scope, setScope] = useState<Scope>('all');
  const hour = data.prefs.reminderHour;
  const items = useMemo(() => {
    const active = data.items.filter(i => i.status === 'active' && (!ids || ids.includes(i.id)));
    if (scope === 'trials') return active.filter(i => i.type === 'trial' && phaseOf(i, today, 0) !== 'converted');
    if (scope === 'recurring') return active.filter(i => i.type !== 'trial' || phaseOf(i, today, 0) === 'converted');
    return active;
  }, [data.items, ids, scope, today]);
  const events = items.flatMap(i => itemEvents(i, today, hour));
  const alarms = events.reduce((n, e) => n + new Set(e.alarms).size, 0);
  const h = `${hour % 12 || 12}:00 ${hour < 12 ? 'am' : 'pm'}`;
  return (
    <Dialog title={ids ? 'Add to my calendar' : 'Link to my calendar'} subtitle={ids ? 'Download a calendar file with this deadline or payment, including reminders.' : 'Put every deadline and payment in Apple Calendar, Google Calendar or Outlook.'} onClose={onClose}
      footer={<>
        <span className="grow hint tnum">{events.length} event{events.length === 1 ? '' : 's'} · {alarms} reminder{alarms === 1 ? '' : 's'}</span>
        <button type="button" className="btn" onClick={onClose}>Close</button>
        <button type="button" className="btn btn-primary" disabled={!events.length} data-autofocus
          onClick={() => { download(`vibling-${today}.ics`, buildIcs(items, today, hour), 'text/calendar'); toast('Calendar file downloaded. Open it to add the events.'); }}>
          <I.Download />Download .ics
        </button>
      </>}>
      {tabs}
      {!ids && <Seg label="What to include" full value={scope} onChange={setScope} options={[{ v: 'all', l: 'Everything active' }, { v: 'trials', l: 'Trial deadlines' }, { v: 'recurring', l: 'Payments' }]} />}
      <ul className="feed card" style={{ maxHeight: 210, overflowY: 'auto', padding: 0 }}>
        {events.length === 0 && <li className="empty" style={{ padding: 20 }}>Nothing to add.</li>}
        {events.map(e => (
          <li key={e.uid} className="feed-row" style={{ cursor: 'default' }}>
            <I.Calendar width={14} height={14} />
            <span style={{ minWidth: 0 }}><span className="t" style={{ display: 'block' }}>{e.summary}</span>
              <span className="s" style={{ display: 'block' }}>{e.date}{e.rrule ? ' · repeats' : ''}{e.alarms.length ? ` · reminders: ${[...new Set(e.alarms)].sort((a, b) => b - a).map(reminderLabel).join(', ').toLowerCase()}` : ''}</span></span>
            <span />
          </li>
        ))}
      </ul>
      <div className="prose" style={{ fontSize: 13.5, gap: 10 }}>
        <p><b>Each trial adds a “Last day to cancel” event</b> with your reminders (for example the morning before and the morning of, at {h}), plus a “trial ends” event. Subscriptions and bills repeat on their schedule, and month-end dates stay on the last day of short months.</p>
        <details><summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}>How to add the file</summary>
          <ul style={{ marginTop: 8 }}>
            <li><b>Google Calendar:</b> on a computer, Settings → Import &amp; export → Import, then choose the file.</li>
            <li><b>Apple Calendar (Mac, iPhone, iPad):</b> open the file and choose which calendar to add it to.</li>
            <li><b>Outlook:</b> File → Open &amp; export → Import/Export, or drag the file onto the calendar.</li>
          </ul>
        </details>
        <details><summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}>Which reminders will I actually get?</summary>
          <ul style={{ marginTop: 8 }}>
            <li><b>Calendar reminders</b> come from your calendar app on your phone or computer, even when Vibling is closed. They’re the most reliable.</li>
            <li><b>Browser notifications</b> only appear while Vibling is open in a tab, and only if you allowed them.</li>
            <li><b>In-app alerts</b> show at the top of My payments whenever you open Vibling.</li>
          </ul>
        </details>
        <details><summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}>File or link?</summary>
          <p style={{ marginTop: 8 }}>A file is a one-time copy: when you add or change items, download it again (events keep the same IDs, so most calendar apps update them instead of adding duplicates). A <b>link</b> stays up to date by itself.</p>
        </details>
      </div>
    </Dialog>
  );
}

type ExportMode = 'link' | 'file';

export function ExportDialog({ ids, onClose }: { ids?: string[]; onClose: () => void }) {
  const [mode, setMode] = useState<ExportMode>('link');
  if (ids) return <FileExport ids={ids} onClose={onClose} />;
  const tabs = <Seg label="How to add" full value={mode} onChange={setMode} options={[{ v: 'link', l: 'Link (stays up to date)' }, { v: 'file', l: 'Download a file (one time)' }]} />;
  return mode === 'file' ? <FileExport onClose={onClose} tabs={tabs} /> : <LinkCalendar onClose={onClose} tabs={tabs} />;
}

function ago(iso?: string): string {
  if (!iso) return 'not yet';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

type App = 'apple' | 'google' | 'outlook';

function LinkCalendar({ onClose, tabs }: { onClose: () => void; tabs: ReactNode }) {
  const { data, today, toast } = useStore();
  const s = useCalendarLink();
  const link: CalendarLink | null = s.status === 'off' ? null : s.link;
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [app, setApp] = useState<App>(() => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? 'apple' : 'google'));
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t); }, []);
  const hour = data.prefs.reminderHour;
  const active = data.items.filter(i => i.status === 'active');
  const events = active.flatMap(i => itemEvents(i, today, hour)).length;

  const turnOn = async () => { setBusy(true); const ok = await startLink(data.items, today, hour); setBusy(false); if (ok) toast('Calendar link is ready'); };
  const turnOff = async () => {
    if (!confirmOff) { setConfirmOff(true); return; }
    setBusy(true); const ok = await stopLink(); setBusy(false); setConfirmOff(false);
    if (ok) toast('Calendar link turned off');
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(feedUrl(link)); toast('Link copied'); } catch { window.prompt('Copy this link', feedUrl(link)); }
  };

  return (
    <Dialog title="Link to my calendar" subtitle="Put every deadline and payment in Apple Calendar, Google Calendar or Outlook." onClose={onClose}
      footer={<>
        <span className="grow hint tnum">{events} event{events === 1 ? '' : 's'}</span>
        {link && <button type="button" className={`btn${confirmOff ? ' btn-danger' : ''}`} disabled={busy} onClick={turnOff} onBlur={() => setConfirmOff(false)}>{confirmOff ? 'Press again to turn off' : 'Turn off link'}</button>}
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </>}>
      {tabs}
      {!link ? (
        <div className="calink">
          <p className="calink-lede">Your calendar subscribes to a private link. When you add, change or cancel something here, your calendar updates by itself: no files to download again.</p>
          <ol className="dl-steps">
            <li>Turn on the link below.</li>
            <li>Choose your calendar app and add the link: one click.</li>
            <li>Keep using Vibling. Changes are sent while Vibling is open.</li>
          </ol>
          <Important title="Good to know">
            <p>To work, a copy of your active trials and payments (names, amounts, dates and notes) is kept on Vibling’s server so your calendar app can fetch it. <b>Anyone with the link can see those events</b>, so don’t share it. Turning the link off deletes the copy.</p>
          </Important>
          {s.status === 'error' && <p className="calink-error" role="alert">{s.message}</p>}
          <div><button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={turnOn} data-autofocus><I.Calendar />{busy ? 'Turning on…' : 'Turn on calendar link'}</button></div>
        </div>
      ) : (
        <div className="calink">
          <p className={`calink-status ${s.status}`} role="status">
            <span className="dot" aria-hidden="true" />
            {s.status === 'syncing' ? 'Updating your calendar…' : s.status === 'error' ? s.message : <>Linked · last updated {ago(link.syncedAt)}</>}
            {s.status === 'error' && <button type="button" className="btn btn-sm" onClick={() => void syncNow(data.items, today, hour, true)}>Try again</button>}
          </p>
          <Seg label="Your calendar app" full value={app} onChange={setApp} options={[{ v: 'apple', l: 'Apple Calendar' }, { v: 'google', l: 'Google Calendar' }, { v: 'outlook', l: 'Outlook' }]} />
          {app === 'apple' && <div className="calink-app">
            <a className="btn btn-primary btn-lg" href={webcalUrl(link)}><I.Calendar />Add to Apple Calendar</a>
            <ol className="dl-steps">
              <li><b>Mac:</b> Calendar opens and asks to subscribe. Click <b>Subscribe</b>, then <b>OK</b>.</li>
              <li><b>iPhone and iPad:</b> tap <b>Subscribe</b>, then <b>Add</b>. (Tap the button on the device you want it on.)</li>
            </ol>
            <Important>
              <p>On a Mac, in the window that appears, set <b>Auto-refresh</b> to <b>Every hour</b> and <b>untick “Remove: Alerts”</b>, or you won’t get the reminders.</p>
            </Important>
          </div>}
          {app === 'google' && <div className="calink-app">
            <a className="btn btn-primary btn-lg" href={googleSubscribeUrl(link)} target="_blank" rel="noopener noreferrer"><I.Calendar />Add to Google Calendar</a>
            <ol className="dl-steps">
              <li>Google Calendar opens and asks “Add calendar?”. Click <b>Add</b>.</li>
              <li>“Vibling payments” appears under <b>Other calendars</b>, on your computer and in the Google Calendar app on your phone.</li>
            </ol>
            <Important>
              <p>Google checks linked calendars <b>every few hours</b> (sometimes up to a day), so new items take a while to appear. Google also ignores the reminders in linked calendars: open the calendar’s <b>Settings</b>, then <b>Event notifications</b>, and add one (for example 1 day before).</p>
            </Important>
          </div>}
          {app === 'outlook' && <div className="calink-app">
            <a className="btn btn-primary btn-lg" href={outlookSubscribeUrl(link)} target="_blank" rel="noopener noreferrer"><I.Calendar />Add to Outlook</a>
            <ol className="dl-steps">
              <li>Outlook on the web opens with the link filled in. Click <b>Import</b>.</li>
              <li>In the Outlook app instead: <b>Add calendar</b>, then <b>Subscribe from web</b>, and paste the link.</li>
            </ol>
            <Important><p>Outlook checks linked calendars every few hours, so changes don’t appear right away.</p></Important>
          </div>}
          <div className="calink-copy">
            <code title={feedUrl(link)}>{feedUrl(link)}</code>
            <button type="button" className="btn btn-sm" onClick={copy}>Copy link</button>
          </div>
          <p className="hint">Other calendar apps: add a calendar “from URL” or “by subscription” and paste this link. Keep it private.</p>
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* How it's calculated                                                 */
/* ------------------------------------------------------------------ */

export function BreakdownDialog({ which, onClose }: { which: 'monthly' | 'saved'; onClose: () => void }) {
  const { data, today } = useStore();
  const { open } = useUi();
  const fmt = useFmt();
  const cur = data.workspace.defaultCurrency;
  const rows: { item: PaymentItem; monthly: number }[] = which === 'monthly'
    ? data.items.filter(i => i.status === 'active' && i.cadence.unit !== 'once' && (i.type !== 'trial' || phaseOf(i, today, 0) === 'converted')).map(item => ({ item, monthly: monthlyEquivalent(item.amount, item.cadence) }))
    : data.items.filter(i => i.status === 'cancelled').map(item => ({ item, monthly: item.savedMonthlyAmount }));
  rows.sort((a, b) => b.monthly - a.monthly);
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.item.currency, (totals.get(r.item.currency) ?? 0) + r.monthly);
  const trialsWaiting = data.items.filter(i => i.type === 'trial' && i.status === 'active' && phaseOf(i, today, 0) !== 'converted');
  return (
    <Dialog title={which === 'monthly' ? 'Monthly subscriptions & bills' : 'Saved by cancelling'} onClose={onClose}
      subtitle={which === 'monthly' ? 'Every recurring cost turned into an average month.' : 'What each cancelled item would cost you per month if you’d kept it.'}
      footer={<><span className="grow" /><button type="button" className="btn btn-primary" onClick={onClose} data-autofocus>Got it</button></>}>
      {rows.length === 0 ? <p className="muted">{which === 'monthly' ? 'No recurring costs yet.' : 'Nothing cancelled yet. When you cancel a trial or subscription, its monthly cost is added here.'}</p> : (
        <table className="breakdown">
          <thead><tr><th>Item</th><th className="n">Price</th><th className="n">Per month</th></tr></thead>
          <tbody>
            {rows.map(({ item, monthly }) => (
              <tr key={item.id} style={{ cursor: 'pointer' }} onClick={() => open({ kind: 'item', id: item.id })}>
                <td>{item.title}<div className="f">{which === 'saved' ? `Cancelled ${item.cancelledAt ? fmt.date(item.cancelledAt) : ''} · ` : ''}{monthlyFormula(item.cadence)}</div></td>
                <td className="n">{formatMoney(item.amount, item.currency)}<div className="f">{cadenceLabel(item.cadence).toLowerCase()}</div></td>
                <td className="n">{formatMoney(monthly, item.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {[...totals].sort(([a], [b]) => (a === cur ? -1 : b === cur ? 1 : a.localeCompare(b))).map(([c, v]) => (
              <tr key={c}><td>Total{totals.size > 1 ? ` (${c})` : ''}</td><td /><td className="n">{formatMoney(v, c)}</td></tr>
            ))}
          </tfoot>
        </table>
      )}
      <div className="summary"><I.Info /><div>
        {which === 'monthly'
          ? <>Yearly prices are divided by 12, quarterly by 3, and weekly prices are multiplied by 52 then divided by 12 (about 4.33 weeks a month). One-time bills aren’t included. {trialsWaiting.length > 0 && <>Running free trials aren’t counted until they convert; {trialsWaiting.length === 1 ? 'one would' : `${trialsWaiting.length} would`} add {formatMoney(trialsWaiting.reduce((s, i) => s + monthlyEquivalent(i.amount, i.cadence), 0), cur)} a month if kept.</>}</>
          : <>The amount is locked in on the day you mark something cancelled, using the same monthly math, so later price changes don’t rewrite your savings. A cancelled trial counts the price it would have converted to.</>}
        {totals.size > 1 && <> Different currencies are totalled separately; Vibling doesn’t guess exchange rates.</>}
      </div></div>
    </Dialog>
  );
}
