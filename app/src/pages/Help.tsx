import { useState } from 'react';
import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import { I, Legend } from '../ui/icons';

const FAQ: { q: string; a: string; tags: string }[] = [
  { q: 'What’s the difference between “last day to cancel” and “trial ends”?', a: 'The trial ends on the day the first charge goes through. Most services charge at the start of that day, so the last safe day to cancel is the day before. Vibling sets the cancel-by date to the day before automatically; change it if a service asks for more notice.', tags: 'trial deadline cancel by' },
  { q: 'What happens if a trial ends and I didn’t cancel?', a: 'It shows as “Now charging”. Open it and choose “Keep as subscription” to track it as a normal subscription from its first charge, or “I cancelled this” if you cancelled later.', tags: 'converted trial' },
  { q: 'How is “Due in next 7 days” worked out?', a: 'Today plus the next six days: seven calendar days. It includes trial conversions, every scheduled payment in that window (weekly items can appear more than once) and anything overdue that you pay yourself. Windows that cross into a new month or year work the same way.', tags: '7 days window kpi' },
  { q: 'Why does a bill on the 31st show on the 30th or 28th?', a: 'Months without that day use their last day instead, then go back to the 31st when it exists. So a bill anchored on Jan 31 is due Feb 28, Mar 31, Apr 30. Calendar files use the same rule.', tags: 'month end 31st february' },
  { q: 'What’s the difference between “charges automatically” and “I pay it myself”?', a: 'Automatic items roll forward on their own after each due date. Items you pay yourself stay due, and turn red as overdue, until you mark them paid. Then the next due date appears.', tags: 'auto renew manual overdue mark paid' },
  { q: 'Will I get notifications on my phone?', a: 'The most reliable way is “Link to my calendar”: your calendar app then reminds you even when Vibling is closed. Browser notifications only work while Vibling is open in a tab. In-app alerts show whenever you open Vibling.', tags: 'notification phone reminder' },
  { q: 'How do I link Vibling to Apple Calendar or Google Calendar?', a: 'On My payments or Calendar, choose “Link to my calendar”, turn on the link, then pick Apple Calendar, Google Calendar or Outlook. Your calendar subscribes to a private link and updates by itself when you change things in Vibling (while Vibling is open). Apple can check every hour; Google and Outlook check every few hours. Turn the link off in the same place.', tags: 'ics calendar link sync subscribe google apple outlook icloud webcal' },
  { q: 'I added more items. Do I need to add the calendar again?', a: 'Not if you linked it: linked calendars update by themselves. If you downloaded a calendar file instead, download it again after changes. Events keep the same IDs, so most calendar apps update them instead of creating duplicates.', tags: 'ics calendar update subscribe' },
  { q: 'Where is my data stored? Can I move it to another device?', a: 'Only in this browser’s local storage, on this device. In Admin, export a JSON backup and import it on another device. CSV export works with spreadsheets.', tags: 'privacy data backup export import' },
  { q: 'Why aren’t totals in different currencies added together?', a: 'Vibling doesn’t guess exchange rates. Each summary shows your main currency, with other currencies listed separately. Change the main currency in Admin.', tags: 'currency exchange' },
];

export function HelpPage() {
  const { dispatch, today } = useStore();
  const { open } = useUi();
  const [q, setQ] = useState('');
  const shown = FAQ.filter(f => !q.trim() || `${f.q} ${f.a} ${f.tags}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="page-head">
        <div><h1>Help</h1><p className="sub">How deadlines, recurring math and reminders work. Can’t find an answer? <a href="#/forum">Ask in the forum</a>.</p></div>
        <div className="page-actions"><a className="btn" href="#/forum"><I.Chat />Ask in the forum</a></div>
      </div>
      <div className="help-grid">
        <nav className="toc" aria-label="On this page">
          <a href="#h-start" onClick={e => { e.preventDefault(); document.getElementById('h-start')?.scrollIntoView({ behavior: 'smooth' }); }}>Getting started</a>
          <a href="#h-trials" onClick={e => { e.preventDefault(); document.getElementById('h-trials')?.scrollIntoView({ behavior: 'smooth' }); }}>Trial deadlines</a>
          <a href="#h-math" onClick={e => { e.preventDefault(); document.getElementById('h-math')?.scrollIntoView({ behavior: 'smooth' }); }}>Recurring math</a>
          <a href="#h-remind" onClick={e => { e.preventDefault(); document.getElementById('h-remind')?.scrollIntoView({ behavior: 'smooth' }); }}>Reminders</a>
          <a href="#h-keys" onClick={e => { e.preventDefault(); document.getElementById('h-keys')?.scrollIntoView({ behavior: 'smooth' }); }}>Shortcuts</a>
          <a href="#h-faq" onClick={e => { e.preventDefault(); document.getElementById('h-faq')?.scrollIntoView({ behavior: 'smooth' }); }}>Questions</a>
        </nav>
        <div className="prose" style={{ maxWidth: 760 }}>
          <h2 id="h-start">Getting started</h2>
          <ol>
            <li>Press <b>+ Add</b> (or the <span className="kbd">N</span> key) and choose Free trial, Subscription or Bill.</li>
            <li>Enter the price and the key date: when the trial ends, or when the next charge is due.</li>
            <li>Pick reminders, then press <b>Add</b>. It appears in your list, the summary cards and the calendar.</li>
            <li>Press <b>Add all to my calendar</b> to get reminders from your phone or computer’s calendar.</li>
          </ol>
          <div className="acts">
            <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'item', id: null, type: 'trial' })}><I.Plus />Add a free trial</button>
            <button type="button" className="btn" onClick={() => { dispatch({ type: 'loadSample', today }); location.hash = '#/payments'; }}><I.List />Try with sample data</button>
          </div>

          <h2 id="h-trials">Trial deadlines</h2>
          <p>A trial has three dates. <b>Started</b> is when you signed up. <b>Trial ends</b> is when the first charge goes through. <b>Last day to cancel</b> is your real deadline, the day before by default. Vibling marks a trial <b>Trial ending soon</b> once the cancel-by date is close (3 days by default, change it in Customize), and <b>Cancel today</b> on the day itself.</p>
          <Legend />

          <h2 id="h-math">Recurring math</h2>
          <p>To add different billing cycles together, every price is turned into an average month:</p>
          <table className="math-table">
            <thead><tr><th>Billing cycle</th><th>Monthly equivalent</th><th>Example</th></tr></thead>
            <tbody>
              <tr><td>Weekly</td><td>× 52 ÷ 12</td><td className="n">$10/wk → $43.33/mo</td></tr>
              <tr><td>Every 2 weeks</td><td>× 26 ÷ 12</td><td className="n">$10 → $21.67/mo</td></tr>
              <tr><td>Monthly</td><td>as is</td><td className="n">$15.99 → $15.99/mo</td></tr>
              <tr><td>Quarterly</td><td>÷ 3</td><td className="n">$412 → $137.33/mo</td></tr>
              <tr><td>Yearly</td><td>÷ 12</td><td className="n">$99.99 → $8.33/mo</td></tr>
              <tr><td>One-time</td><td>not counted monthly</td><td className="n">—</td></tr>
            </tbody>
          </table>
          <p><b>Saved by cancelling</b> uses the same math, locked in on the day you cancel. Amounts are kept in cents, so totals never drift by a penny.</p>

          <h2 id="h-remind">Reminders</h2>
          <ul>
            <li><b>Linked calendar or calendar file:</b> the most reliable. Your calendar app alerts you at your reminder time (9:00 am by default) the morning before, the morning of, or however many days you chose, even with Vibling closed.</li>
            <li><b>In-app alerts:</b> the banner on My payments shows the most urgent trial or overdue bill whenever you open Vibling.</li>
            <li><b>Browser notifications:</b> turn them on in Customize. They only appear while Vibling is open in a browser tab.</li>
          </ul>

          <h2 id="h-keys">Keyboard shortcuts</h2>
          <p><span className="kbd">N</span> add an item · <span className="kbd">/</span> search · <span className="kbd">Esc</span> close a panel · <span className="kbd">G</span> then <span className="kbd">P</span>, <span className="kbd">C</span>, <span className="kbd">H</span> or <span className="kbd">A</span> to go to Payments, Calendar, Help or Admin.</p>

          <h2 id="h-faq">Questions</h2>
          <div className="search" style={{ marginLeft: 0, maxWidth: 360 }}>
            <I.Search />
            <input className="input" type="search" placeholder="Search questions" aria-label="Search questions" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="faq">
            {shown.map(f => <details key={f.q}><summary>{f.q}</summary><div>{f.a}</div></details>)}
            {!shown.length && <p className="muted" style={{ padding: '12px 0' }}>No questions match. Try another word.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
