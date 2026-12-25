import { useEffect, useState } from 'react';
import { apiHost } from '../state/api';
import { useOwner } from '../state/owner';
import { Dialog, Seg } from './common';
import { I } from './icons';

/**
 * Private feedback for the site owner, from anywhere in the app ("?" menu, footer, Forum).
 * It goes to the owner's inbox in Admin. If the site's database isn't connected yet, it offers to copy the message
 * or post it on GitHub instead, so nobody hits a dead end.
 */
type Kind = 'idea' | 'problem' | 'question' | 'praise';
const KINDS: { v: Kind; l: string }[] = [{ v: 'idea', l: 'Idea' }, { v: 'problem', l: 'Problem' }, { v: 'question', l: 'Question' }, { v: 'praise', l: 'Something I like' }];
const REPO = 'nanduvelkur-arch/vibling';

export function FeedbackDialog({ onClose, initialKind = 'idea' }: { onClose: () => void; initialKind?: Kind }) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [trap, setTrap] = useState('');
  const [state, setState] = useState<'edit' | 'sending' | 'sent' | 'fallback'>('edit');
  const [error, setError] = useState('');
  const page = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] || 'payments';

  const send = async () => {
    if (message.trim().length < 3) { setError('Write a few words first.'); return; }
    setState('sending'); setError('');
    try {
      const r = await fetch(`${apiHost()}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, message, contact, page, website: trap }) });
      if (r.ok) { setState('sent'); return; }
      if (r.status === 429) { setState('edit'); setError('That’s a lot of messages at once. Try again in a few minutes.'); return; }
      setState(r.status === 503 ? 'fallback' : 'edit');
      if (r.status !== 503) setError('That didn’t send. Try again.');
    } catch { setState('fallback'); }
  };
  const label = KINDS.find(k => k.v === kind)!.l;
  const issue = `https://github.com/${REPO}/issues/new?${new URLSearchParams({ title: `${label}: ${message.trim().split('\n')[0]!.slice(0, 70)}`, body: `${message.trim()}\n\n(Sent from the ${page} page)` })}`;

  if (state === 'sent') return (
    <Dialog title="Thanks!" onClose={onClose} footer={<><span className="grow" /><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></>}>
      <div className="fb-done"><span className="fb-check" aria-hidden="true"><I.Check /></span>
        <p>We got it. We read every message{contact.trim() ? ' and will reply if we can' : ''}.</p></div>
    </Dialog>
  );
  if (state === 'fallback') return (
    <Dialog title="Send it another way" onClose={onClose} footer={<><button type="button" className="btn" onClick={() => setState('edit')}>Back</button><span className="grow" />
      <a className="btn btn-primary" href={issue} target="_blank" rel="noopener noreferrer"><I.External />Post on GitHub</a></>}>
      <p>Feedback can’t be sent from here yet. You can post it on GitHub (public, needs a free account), or copy it and send it to us another way.</p>
      <blockquote className="fb-quote">{message.trim()}</blockquote>
      <button type="button" className="btn btn-sm" onClick={() => { void navigator.clipboard?.writeText(message.trim()); }}><I.Copy />Copy message</button>
    </Dialog>
  );
  return (
    <Dialog title="Send feedback" onClose={onClose} onSubmit={send}
      footer={<><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send'}</button></>}>
      <p className="muted">Goes straight to the two of us who make Vibling. It isn’t posted anywhere.</p>
      <Seg<Kind> label="What kind of feedback" full value={kind} onChange={setKind} options={KINDS} />
      <label className="field"><span>{kind === 'problem' ? 'What went wrong?' : kind === 'question' ? 'What would you like to know?' : kind === 'praise' ? 'What do you like?' : 'What would make Vibling better?'}</span>
        <textarea data-autofocus className="textarea" rows={5} maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} />
      </label>
      <label className="field"><span>Email or name, if you’d like a reply <span className="muted">(optional)</span></span>
        <input className="input" maxLength={120} autoComplete="email" value={contact} onChange={e => setContact(e.target.value)} />
      </label>
      <label className="hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  );
}

/* ---------- the owner's inbox, in Admin ---------- */
interface Note { id: string; at: number; kind: Kind; message: string; contact: string; page: string }

export function FeedbackInbox() {
  const { token } = useOwner();
  const [items, setItems] = useState<Note[] | null>(null);
  const [problem, setProblem] = useState('');
  const load = async () => {
    if (!token) { setProblem('Needs the site’s database (see the README), then sign in again.'); return; }
    try {
      const r = await fetch(`${apiHost()}/api/feedback`, { headers: { 'X-Owner-Token': token }, cache: 'no-store' });
      if (r.ok) { setItems((await r.json()).items); setProblem(''); }
      else setProblem(r.status === 503 ? 'Needs the site’s database (see the README).' : 'Sign out and sign in again as the owner.');
    } catch { setProblem('Couldn’t reach the server.'); }
  };
  useEffect(() => { void load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = async (id: string) => {
    setItems(list => list?.filter(x => x.id !== id) ?? null);
    await fetch(`${apiHost()}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Owner-Token': token ?? '' }, body: JSON.stringify({ action: 'delete', id }) }).catch(() => {});
  };
  return (
    <section className="card">
      <div className="card-head"><h2>Feedback{items?.length ? <span className="count" style={{ marginLeft: 8 }}>{items.length}</span> : null}</h2>
        <button type="button" className="btn btn-sm" onClick={() => void load()}>Refresh</button></div>
      <div className="card-body" style={{ display: 'grid', gap: 10 }}>
        {problem ? <p className="muted" style={{ margin: 0 }}>{problem}</p>
          : !items ? <p className="muted" style={{ margin: 0 }}>Loading…</p>
          : !items.length ? <p className="muted" style={{ margin: 0 }}>No feedback yet. People send it from the “?” menu or the footer.</p>
          : <ul className="fb-list">{items.map(x => (
            <li key={x.id}>
              <div className="fb-meta"><span className={`tag ${x.kind === 'problem' ? 'problem' : x.kind === 'question' ? 'question' : x.kind === 'praise' ? 'answered' : 'idea'}`}>{KINDS.find(k => k.v === x.kind)?.l ?? 'Idea'}</span>
                <span className="muted">{new Date(x.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{x.page ? ` · from ${x.page}` : ''}</span></div>
              <p>{x.message}</p>
              {x.contact && <p className="muted">Reply to: {x.contact}</p>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(x.id)}><I.Trash />Delete</button>
            </li>))}</ul>}
      </div>
    </section>
  );
}
