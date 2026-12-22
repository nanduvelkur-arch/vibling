import { useState } from 'react';
import { addAnnouncement, dismissAnnouncement, removeAnnouncement, useAnnouncements, type Announcement } from '../state/announce';
import { useOwner } from '../state/owner';
import { useStore } from '../state/store';
import { Seg } from './common';
import { I } from './icons';

const inApp = (link: string) => link.startsWith('#/');

/** The owner's announcements, as a bar at the top of every page. Each person can close one; a new one shows again. */
export function AnnouncementBar() {
  const { items, dismissed } = useAnnouncements();
  const shown = items.filter(a => !dismissed.includes(a.id));
  if (!shown.length) return null;
  return (
    <div className="announcements">
      {shown.map(a => (
        <aside key={a.id} className={`announce ${a.tone}`} aria-label="Announcement">
          <I.Megaphone />
          <p>{a.text}{a.link && <> <a href={a.link} {...(inApp(a.link) ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>Learn more</a></>}</p>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close this announcement" title="Close" onClick={() => dismissAnnouncement(a.id)}><I.X /></button>
        </aside>
      ))}
    </div>
  );
}

const MESSAGES: Record<string, string> = {
  not_set_up: 'Announcements need the site’s database. Connect Upstash in Vercel (see the README), then sign in again.',
  owner_only: 'Sign out and sign in again as the owner, so the server knows it’s you.',
  text: 'Write at least a few words.',
  link: 'The link must start with https:// or be a Vibling page like #/forum.',
  offline: 'Couldn’t reach the server. Check your connection.',
};
const TONE_LABEL: Record<Announcement['tone'], string> = { info: 'News', good: 'Good news', warn: 'Heads up' };

/** For the owner, in Admin: post and remove announcements. */
export function AnnouncementEditor() {
  const { token } = useOwner();
  const { items } = useAnnouncements();
  const { toast } = useStore();
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [tone, setTone] = useState<Announcement['tone']>('info');
  const [days, setDays] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="card">
      <div className="card-head"><h2>Announcements</h2><I.Megaphone width={16} height={16} className="muted" /></div>
      <div className="card-body" style={{ display: 'grid', gap: 12 }}>
        <p className="muted" style={{ margin: 0 }}>Shown at the top of Vibling for everyone, within about half a minute. People can close it. Up to 3 at a time.</p>
        <form className="ann-form" onSubmit={async e => {
          e.preventDefault(); setBusy(true); setError('');
          const r = await addAnnouncement({ text, link: link.trim(), tone, days });
          setBusy(false);
          if (!r.ok) { setError(MESSAGES[r.error] || 'That didn’t work. Try again.'); return; }
          setText(''); setLink(''); toast('Announcement posted');
        }}>
          <label className="field"><span>Message</span>
            <textarea className="textarea" rows={2} maxLength={280} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. You can now link Vibling to Google Calendar." />
            <span className="hint">{280 - text.length} characters left</span>
          </label>
          <label className="field"><span>Link <span className="muted">(optional)</span></span>
            <input className="input" value={link} onChange={e => setLink(e.target.value)} placeholder="https://… or #/forum" inputMode="url" autoCapitalize="off" spellCheck={false} />
          </label>
          <div className="ann-row">
            <div className="field"><span>Style</span><Seg label="Style" value={tone} onChange={setTone} options={(['info', 'good', 'warn'] as const).map(v => ({ v, l: TONE_LABEL[v] }))} /></div>
            <label className="field"><span>Show for</span>
              <select className="select" value={days} onChange={e => setDays(Number(e.target.value))}>
                <option value={0}>Until I remove it</option><option value={1}>1 day</option><option value={3}>3 days</option>
                <option value={7}>1 week</option><option value={30}>1 month</option>
              </select>
            </label>
          </div>
          {text.trim().length >= 3 && <div className={`announce ${tone} preview`} aria-label="Preview"><I.Megaphone /><p>{text.trim()}{link.trim() && <> <a href="#/admin" onClick={e => e.preventDefault()}>Learn more</a></>}</p></div>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="acts"><button type="submit" className="btn btn-primary" disabled={busy || text.trim().length < 3}><I.Megaphone />{busy ? 'Posting…' : 'Post announcement'}</button></div>
          {!token && <p className="hint">Posting needs the site’s database to be connected.</p>}
        </form>
        {items.length > 0 && <ul className="ann-list">
          {items.map(a => (
            <li key={a.id}>
              <div><b>{TONE_LABEL[a.tone]}</b> · {a.text}<span className="muted"> · {a.until ? `until ${new Date(a.until).toLocaleDateString()}` : 'until removed'}</span></div>
              <button type="button" className="btn btn-sm" onClick={async () => { const r = await removeAnnouncement(a.id); toast(r.ok ? 'Announcement removed' : (MESSAGES[r.ok ? '' : r.error] || 'Couldn’t remove it')); }}><I.Trash />Remove</button>
            </li>
          ))}
        </ul>}
      </div>
    </section>
  );
}
