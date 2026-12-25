import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { apiHost } from '../state/api';
import { ownerToken, useOwner } from '../state/owner';
import { useStore } from '../state/store';
import { Dialog, Seg } from '../ui/common';
import { I } from '../ui/icons';
import { FeedbackDialog } from '../ui/Feedback';

/**
 * Forum: questions, problems and ideas. Anyone can read, post and reply without an account (api/forum.js).
 * Keys for your own posts and replies stay on this device so you can delete them later.
 */

type Cat = 'question' | 'problem' | 'idea';
interface Reply { rid: string; body: string; name: string; owner: boolean; at: number }
interface Post { id: string; cat: Cat; title: string; body: string; more?: boolean; name: string; owner: boolean; at: number; last: number; answered: boolean; pinned: boolean; replies: number | Reply[] }

const CAT_NAME: Record<Cat, string> = { question: 'Question', problem: 'Problem', idea: 'Idea' };
const KEYS = 'vibling.forum.keys.v1';
const NAME = 'vibling.forum.name';

const myKeys = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEYS) || '{}') || {}; } catch { return {}; } };
function saveKey(id: string, key: string) { try { localStorage.setItem(KEYS, JSON.stringify({ ...myKeys(), [id]: key })); } catch { /* storage blocked */ } }
const savedName = () => { try { return localStorage.getItem(NAME) || ''; } catch { return ''; } };
function rememberName(n: string) { try { localStorage.setItem(NAME, n); } catch { /* storage blocked */ } }

type Problem = 'not_set_up' | 'offline' | 'slow_down' | 'busy' | 'title' | 'body_text' | 'links' | 'not_found' | 'full' | 'other';
const MESSAGES: Record<Problem, string> = {
  not_set_up: 'The forum isn’t open yet. Please check back soon.',
  offline: 'Couldn’t reach the forum. Check your connection and try again.',
  slow_down: 'You’re posting quickly. Wait a few minutes, then try again.',
  busy: 'The forum has had a lot of posts today. Please try again tomorrow.',
  title: 'Give your post a title of at least 4 characters.',
  body_text: 'Write a few words first.',
  links: 'Up to 3 links per message, please.',
  not_found: 'That post was removed or doesn’t exist.',
  full: 'The forum is full right now.',
  other: 'Something went wrong. Try again in a minute.',
};

async function call<T>(method: 'GET' | 'POST', query = '', body?: unknown): Promise<{ ok: true; data: T } | { ok: false; problem: Problem }> {
  const headers: Record<string, string> = {};
  const tok = ownerToken();
  if (tok) headers['X-Owner-Token'] = tok;
  if (body) headers['Content-Type'] = 'application/json';
  try {
    const r = await fetch(`${apiHost()}/api/forum${query}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: j as T };
    const e = String(j?.error || '');
    return { ok: false, problem: (e in MESSAGES ? e : r.status === 503 ? 'not_set_up' : 'other') as Problem };
  } catch { return { ok: false, problem: 'offline' }; }
}

function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

/** Plain text with line breaks, and web addresses as links. */
function Text({ children }: { children: string }) {
  return <>{children.split(/\n{2,}/).map((para, i) => (
    <p key={i}>{para.split('\n').flatMap((line, j) => {
      const parts: ReactNode[] = j ? [<br key={`b${j}`} />] : [];
      line.split(/(https?:\/\/[^\s<>"')]+)/g).forEach((bit, k) => parts.push(/^https?:\/\//.test(bit)
        ? <a key={`${j}-${k}`} href={bit} target="_blank" rel="nofollow ugc noopener noreferrer">{bit.replace(/^https?:\/\//, '').slice(0, 60)}</a>
        : bit));
      return parts;
    })}</p>
  ))}</>;
}

function usePostId(): string | null {
  const read = () => { const m = /^#\/forum\/([\w-]{10,16})/.exec(location.hash); return m ? m[1]! : null; };
  const [id, setId] = useState(read);
  useEffect(() => { const on = () => setId(read()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return id;
}

export function ForumPage() {
  const id = usePostId();
  return id ? <PostView id={id} /> : <ForumList />;
}

type Filter = 'all' | Cat | 'open';

function ForumList() {
  const owner = useOwner();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [writing, setWriting] = useState(false);
  const load = useCallback(async () => {
    setProblem(null);
    const r = await call<{ posts: Post[] }>('GET');
    if (r.ok) setPosts(r.data.posts); else { setProblem(r.problem); setPosts(p => p ?? []); }
  }, []);
  useEffect(() => { void load(); }, [load, owner.token]);
  const [feedback, setFeedback] = useState<'idea' | 'problem' | null>(null);
  useEffect(() => { document.title = 'Forum · Vibling'; }, []);

  const shown = useMemo(() => (posts ?? []).filter(p =>
    (filter === 'all' || (filter === 'open' ? p.cat === 'question' && !p.answered : p.cat === filter)) &&
    (!q.trim() || `${p.title} ${p.body} ${p.name}`.toLowerCase().includes(q.trim().toLowerCase()))), [posts, filter, q]);

  // Before the forum opens: no locked page, a direct line to us instead.
  if (problem === 'not_set_up') return (
    <>
      <div className="page-head"><div><h1>Community</h1><p className="sub">Questions, problems and ideas about Vibling.</p></div></div>
      <section className="card forum-soon"><div className="card-body">
        <span className="empty-ico"><I.Chat /></span>
        <h2>Tell us what you think</h2>
        <p>The public forum opens soon. Until then, your messages come straight to the two of us who make Vibling, and we read every one.</p>
        <div className="acts">
          <button type="button" className="btn btn-primary" onClick={() => setFeedback('idea')}><I.Megaphone />Share an idea</button>
          <button type="button" className="btn" onClick={() => setFeedback('problem')}>Report a problem</button>
          <a className="btn btn-ghost" href="#/help">Browse help</a>
        </div>
        {owner.owner && <p className="hint">Owner: connect the database in Vercel (Storage, then Upstash for Redis) and redeploy to open the forum. The README has the steps.</p>}
      </div></section>
      {feedback && <FeedbackDialog initialKind={feedback} onClose={() => setFeedback(null)} />}
    </>
  );

  return (
    <>
      <div className="page-head">
        <div><h1>Forum</h1><p className="sub">Ask a question, report a problem or share an idea. Anyone can read and reply, no account needed.</p></div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => setWriting(true)}><I.Plus />New post</button></div>
      </div>
      <div className="forum-bar">
        <Seg label="Show" value={filter} onChange={setFilter} options={[{ v: 'all', l: 'All' }, { v: 'question', l: 'Questions' }, { v: 'problem', l: 'Problems' }, { v: 'idea', l: 'Ideas' }, { v: 'open', l: 'Unanswered' }]} />
        <div className="search"><I.Search /><input className="input" type="search" placeholder="Search posts" aria-label="Search posts" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      {problem && <div className="forum-note" role="status">
        <span>{MESSAGES[problem]}</span>
        <button type="button" className="btn btn-sm" onClick={() => void load()}>Try again</button>
      </div>}
      <section className="card">
        {posts === null ? <p className="empty">Loading posts…</p>
          : shown.length === 0 ? (
            <div className="empty">
              <span className="empty-ico"><I.Chat /></span>
              <h3>{posts.length ? 'No posts match' : 'No posts yet'}</h3>
              <p>{posts.length ? 'Try another word or filter.' : 'Be the first to ask something.'}</p>
            </div>
          ) : (
            <ul className="forum-list">
              {shown.map(p => (
                <li key={p.id}>
                  <a className="forum-row" href={`#/forum/${p.id}`}>
                    <span className="forum-title">
                      {p.pinned && <span className="tag pin"><I.Pin />Pinned</span>}
                      <span className={`tag ${p.cat}`}>{CAT_NAME[p.cat]}</span>
                      {p.answered && <span className="tag answered"><I.Check />Answered</span>}
                      <b>{p.title}</b>
                    </span>
                    <span className="forum-excerpt">{p.body}{p.more ? '…' : ''}</span>
                    <span className="forum-meta">{p.name}{p.owner ? ' (Vibling)' : ''} · {ago(p.at)} · {Number(p.replies) === 1 ? '1 reply' : `${Number(p.replies)} replies`}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
      </section>
      <p className="hint forum-foot">Be kind and keep it about Vibling. Posts are public, so don’t share card numbers, passwords or other private details.</p>
      {writing && <NewPost onClose={() => setWriting(false)} />}
    </>
  );
}

function NewPost({ onClose }: { onClose: () => void }) {
  const { toast } = useStore();
  const [cat, setCat] = useState<Cat>('question');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [name, setName] = useState(savedName);
  const [hp, setHp] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const submit = async () => {
    if (title.trim().length < 4) { setProblem('title'); return; }
    if (!body.trim()) { setProblem('body_text'); return; }
    setBusy(true); setProblem(null);
    const r = await call<{ id: string; key: string }>('POST', '', { action: 'post', cat, title, body, name, website: hp });
    setBusy(false);
    if (!r.ok) { setProblem(r.problem); return; }
    rememberName(name.trim());
    if (r.data.id) { saveKey(r.data.id, r.data.key); location.hash = `#/forum/${r.data.id}`; }
    toast('Posted');
    onClose();
  };
  return (
    <Dialog title="New post" subtitle="Everyone can see posts and replies." onClose={onClose} onSubmit={() => void submit()}
      footer={<><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Posting…' : 'Post'}</button></>}>
      <Seg label="Kind of post" full value={cat} onChange={setCat} options={[{ v: 'question', l: 'Question' }, { v: 'problem', l: 'Problem' }, { v: 'idea', l: 'Idea' }]} />
      <label className="field"><span>Title</span>
        <input className="input" data-autofocus maxLength={120} value={title} onChange={e => setTitle(e.target.value)}
          placeholder={cat === 'question' ? 'What do you want to know?' : cat === 'problem' ? 'What went wrong?' : 'What would make Vibling better?'} />
      </label>
      <label className="field"><span>Details</span>
        <textarea className="textarea" rows={6} maxLength={5000} value={body} onChange={e => setBody(e.target.value)}
          placeholder={cat === 'problem' ? 'What did you do, what happened, and on which device?' : ''} />
      </label>
      <label className="field"><span>Your name <span className="muted">(optional)</span></span>
        <input className="input" maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="Anonymous" autoComplete="nickname" />
      </label>
      <label className="hp" aria-hidden="true">Leave this empty<input tabIndex={-1} autoComplete="off" value={hp} onChange={e => setHp(e.target.value)} name="website" /></label>
      {problem && <p className="error" role="alert">{MESSAGES[problem]}</p>}
    </Dialog>
  );
}

function PostView({ id }: { id: string }) {
  const owner = useOwner();
  const { toast } = useStore();
  const [post, setPost] = useState<Post | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [reply, setReply] = useState('');
  const [name, setName] = useState(savedName);
  const [hp, setHp] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendProblem, setSendProblem] = useState<Problem | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const keys = myKeys();
  const load = useCallback(async () => {
    const r = await call<{ post: Post }>('GET', `?id=${encodeURIComponent(id)}`);
    if (r.ok) { setPost(r.data.post); setProblem(null); } else setProblem(r.problem);
  }, [id]);
  useEffect(() => { setPost(null); void load(); window.scrollTo(0, 0); }, [load, owner.token]);
  useEffect(() => { if (post) document.title = `${post.title} · Forum · Vibling`; }, [post]);

  const canMod = owner.owner && !!owner.token;
  const mine = !!keys[id];
  const act = async (body: Record<string, unknown>, done: string, after?: () => void) => {
    const r = await call('POST', '', { id, key: keys[(body.rid as string) ?? id], ...body });
    if (!r.ok) { toast(MESSAGES[r.problem]); return; }
    toast(done); after ? after() : void load();
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) { setSendProblem('body_text'); return; }
    setBusy(true); setSendProblem(null);
    const r = await call<{ rid: string; key: string }>('POST', '', { action: 'reply', id, body: reply, name, website: hp });
    setBusy(false);
    if (!r.ok) { setSendProblem(r.problem); return; }
    if (r.data.rid) saveKey(r.data.rid, r.data.key);
    rememberName(name.trim()); setReply(''); toast('Reply posted'); void load();
  };
  const twoStep = (key: string, run: () => void) => { if (confirm === key) { setConfirm(null); run(); } else setConfirm(key); };

  return (
    <div className="forum-post">
      <a className="back" href="#/forum"><I.Left />All posts</a>
      {problem ? <section className="card"><div className="empty"><h3>{MESSAGES[problem]}</h3><a className="btn" href="#/forum">Back to the forum</a></div></section>
        : !post ? <p className="empty">Loading…</p> : (
          <>
            <article className="card">
              <div className="card-body forum-body">
                <div className="forum-title">
                  {post.pinned && <span className="tag pin"><I.Pin />Pinned</span>}
                  <span className={`tag ${post.cat}`}>{CAT_NAME[post.cat]}</span>
                  {post.answered && <span className="tag answered"><I.Check />Answered</span>}
                </div>
                <h1>{post.title}</h1>
                <p className="forum-meta">{post.name}{post.owner && <span className="tag owner">Vibling</span>} · {ago(post.at)}</p>
                <div className="prose"><Text>{post.body}</Text></div>
                {(canMod || mine) && <div className="acts">
                  {post.cat === 'question' && <button type="button" className="btn btn-sm" onClick={() => void act({ action: 'answered', on: !post.answered }, post.answered ? 'Marked unanswered' : 'Marked answered')}><I.Check />{post.answered ? 'Mark unanswered' : 'Mark answered'}</button>}
                  {canMod && <button type="button" className="btn btn-sm" onClick={() => void act({ action: 'pin', on: !post.pinned }, post.pinned ? 'Unpinned' : 'Pinned')}><I.Pin />{post.pinned ? 'Unpin' : 'Pin to top'}</button>}
                  <button type="button" className={`btn btn-sm${confirm === 'post' ? ' btn-danger' : ''}`} onBlur={() => setConfirm(null)}
                    onClick={() => twoStep('post', () => void act({ action: 'delete' }, 'Post deleted', () => { location.hash = '#/forum'; }))}><I.Trash />{confirm === 'post' ? 'Press again to delete' : 'Delete post'}</button>
                </div>}
              </div>
            </article>

            <h2 className="forum-h2">{(post.replies as Reply[]).length ? `${(post.replies as Reply[]).length} ${(post.replies as Reply[]).length === 1 ? 'reply' : 'replies'}` : 'No replies yet'}</h2>
            {(post.replies as Reply[]).length > 0 && <ul className="forum-replies">
              {(post.replies as Reply[]).map(r => (
                <li key={r.rid} className={`card${r.owner ? ' by-owner' : ''}`}><div className="card-body">
                  <p className="forum-meta"><b>{r.name}</b>{r.owner && <span className="tag owner">Vibling</span>} · {ago(r.at)}</p>
                  <div className="prose"><Text>{r.body}</Text></div>
                  {(canMod || keys[r.rid]) && <button type="button" className={`btn btn-sm btn-ghost${confirm === r.rid ? ' btn-danger' : ''}`} onBlur={() => setConfirm(null)}
                    onClick={() => twoStep(r.rid, () => void act({ action: 'deleteReply', rid: r.rid }, 'Reply deleted'))}><I.Trash />{confirm === r.rid ? 'Press again to delete' : 'Delete'}</button>}
                </div></li>
              ))}
            </ul>}

            <form className="card forum-reply" onSubmit={send}><div className="card-body">
              <label className="field"><span>Your reply</span>
                <textarea className="textarea" rows={4} maxLength={3000} value={reply} onChange={e => setReply(e.target.value)} />
              </label>
              <div className="forum-reply-row">
                <label className="field"><span>Your name <span className="muted">(optional)</span></span>
                  <input className="input" maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder={canMod ? 'Vibling' : 'Anonymous'} autoComplete="nickname" />
                </label>
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Reply'}</button>
              </div>
              <label className="hp" aria-hidden="true">Leave this empty<input tabIndex={-1} autoComplete="off" value={hp} onChange={e => setHp(e.target.value)} name="website" /></label>
              {sendProblem && <p className="error" role="alert">{MESSAGES[sendProblem]}</p>}
              {canMod && <p className="hint">You’re signed in as the site owner: your reply is labelled “Vibling”.</p>}
            </div></form>
          </>
        )}
    </div>
  );
}
