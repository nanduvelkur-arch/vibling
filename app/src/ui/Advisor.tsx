import { useEffect, useMemo, useRef, useState } from 'react';
import { answer, insights, makeScript, suggestions, type AdvisorAction, type Block, type Channel, type Reply, type Script, type ScriptKind } from '../domain/advisor';
import { useStore } from '../state/store';
import { Drawer, Seg } from './common';
import { I } from './icons';
import { Monogram } from './Monogram';

/**
 * The Advisor drawer. "Ask" answers questions from the user's own list and Cash flow, worked out here on the device;
 * "Scripts" drafts cancellation, bill-negotiation and refund messages to copy into an email, chat or call.
 */
type Turn = { q: string; r: Reply };

export function AdvisorDrawer({ onClose, onAction, startTab = 'ask', startItem }: {
  onClose: () => void; onAction: (a: AdvisorAction) => void; startTab?: 'ask' | 'scripts'; startItem?: string;
}) {
  const { data, today } = useStore();
  const ctx = useMemo(() => ({ data, today }), [data, today]);
  const [tab, setTab] = useState(startTab);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [scriptFor, setScriptFor] = useState<string | undefined>(startItem);
  const log = useRef<HTMLDivElement>(null);
  const tips = useMemo(() => insights(ctx), [ctx]);
  const starters = useMemo(() => suggestions(ctx).slice(0, 4), [ctx]);
  const name = data.profile?.firstName;

  const ask = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setTurns(x => [...x, { q: t, r: answer(t, ctx) }].slice(-20));
    setQ('');
  };
  useEffect(() => { log.current?.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [turns.length]);
  const act = (a: AdvisorAction) => {
    if (a.kind === 'ask') return ask(a.label);
    if (a.kind === 'scripts') { setTab('scripts'); return; }
    onAction(a);
  };

  return (
    <Drawer title="Advisor" subtitle="Worked out on this device from your own list. Nothing is sent anywhere." onClose={onClose}
      footer={tab === 'ask' ? (
        <form className="adv-input" onSubmit={e => { e.preventDefault(); ask(q); }}>
          <input className="input" data-autofocus value={q} maxLength={200} placeholder="Ask about your money…" aria-label="Ask the Advisor"
            onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'ArrowUp' && !q && turns.length) { e.preventDefault(); setQ(turns[turns.length - 1]!.q); } }} />
          <button type="submit" className="btn btn-primary btn-icon" aria-label="Ask" disabled={!q.trim()}><I.Send /></button>
        </form>) : undefined}>
      <div className="adv-tabs"><Seg label="Advisor mode" full value={tab} onChange={setTab} options={[{ v: 'ask', l: <><I.Sparkle />Ask</> }, { v: 'scripts', l: <><I.Mail />Scripts</> }]} /></div>
      {tab === 'ask' ? <>
        {!turns.length && <div className="adv-hello">
          <span className="adv-bot" aria-hidden="true"><I.Sparkle /></span>
          <div>
            <h3>{name ? `Hi ${name}.` : 'Hi there.'} What would you like to know?</h3>
            {tips.length > 0 && <ul className="adv-tips">{tips.map(t => <li key={t}><I.Info />{t}</li>)}</ul>}
          </div>
        </div>}
        <div className="adv-log" ref={log} aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className="adv-turn">
              <p className="adv-q">{t.q}</p>
              <div className="adv-a">{t.r.blocks.map((b, j) => <BlockView key={j} b={b} onAction={act} onEditScript={id => { setScriptFor(id); setTab('scripts'); }} />)}</div>
            </div>
          ))}
        </div>
        <div className="adv-starters" aria-label="Suggested questions">
          {(turns.length ? suggestions(ctx).filter(s => !turns.some(t => t.q === s)).slice(0, 3) : starters).map(s => (
            <button key={s} type="button" className="chip chip-btn" onClick={() => ask(s)}>{s}</button>
          ))}
        </div>
      </> : <ScriptMaker itemId={scriptFor} onItem={setScriptFor} />}
    </Drawer>
  );
}

function BlockView({ b, onAction, onEditScript }: { b: Block; onAction: (a: AdvisorAction) => void; onEditScript: (id?: string) => void }) {
  if ('p' in b) return <p>{b.p}</p>;
  if ('rows' in b) return <dl className="adv-rows">{b.rows.map(([k, v, n], i) => <div key={i}><dt>{k}{n && <small>{n}</small>}</dt><dd className="tnum">{v}</dd></div>)}</dl>;
  if ('total' in b) return <div className="adv-total"><span>{b.total[0]}</span><b className="tnum">{b.total[1]}</b></div>;
  if ('script' in b) return <ScriptCard s={b.script} onEdit={() => onEditScript(b.script.itemId)} />;
  return <div className="adv-do">{b.do.map(a => <button key={a.label} type="button" className={`btn btn-sm${a.kind === 'ask' ? ' btn-ghost chip-btn' : ''}`} onClick={() => onAction(a)}>{a.label}{a.kind !== 'ask' && <I.Right />}</button>)}</div>;
}

function useCopy() {
  const { toast } = useStore();
  return async (text: string, what = 'Copied') => {
    try { await navigator.clipboard.writeText(text); toast(what); } catch { toast('Couldn’t copy. Select the text and copy it instead.'); }
  };
}

function ScriptCard({ s, onEdit }: { s: Script; onEdit?: () => void }) {
  const copy = useCopy();
  return (
    <div className="script">
      {s.channel === 'email' && <div className="script-subj"><span className="muted">Subject</span> {s.subject}</div>}
      <pre className="script-body">{s.body}</pre>
      <div className="adv-do">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => copy(s.channel === 'email' ? `Subject: ${s.subject}\n\n${s.body}` : s.body, 'Script copied')}><I.Copy />Copy</button>
        {onEdit && <button type="button" className="btn btn-sm" onClick={onEdit}><I.Edit />Adjust</button>}
      </div>
    </div>
  );
}

const KINDS: { v: ScriptKind; l: string }[] = [{ v: 'cancel', l: 'Cancel' }, { v: 'lower', l: 'Lower my bill' }, { v: 'refund', l: 'Get a refund' }];
const CHANNELS: { v: Channel; l: string }[] = [{ v: 'email', l: 'Email' }, { v: 'chat', l: 'Chat' }, { v: 'phone', l: 'Phone call' }];

export function ScriptMaker({ itemId, onItem }: { itemId?: string; onItem: (id?: string) => void }) {
  const { data, today } = useStore();
  const items = data.items.filter(i => i.status === 'active').sort((a, b) => a.title.localeCompare(b.title));
  const item = items.find(i => i.id === itemId);
  const [kind, setKind] = useState<ScriptKind>(item && item.type === 'bill' ? 'lower' : 'cancel');
  const [channel, setChannel] = useState<Channel>('email');
  const made = useMemo(() => makeScript(kind, channel, item, { data, today }), [kind, channel, item, data, today]);
  const [body, setBody] = useState(made.body);
  const [subject, setSubject] = useState(made.subject);
  useEffect(() => { setBody(made.body); setSubject(made.subject); }, [made]);
  const copy = useCopy();
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return (
    <div className="script-maker">
      <label className="field"><span>For</span>
        <div className="name-row">
          <Monogram name={item?.title ?? '?'} size={34} className={item ? '' : 'empty'} />
          <select className="select" value={itemId ?? ''} onChange={e => onItem(e.target.value || undefined)}>
            <option value="">Any service (fill in the name)</option>
            {items.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
        </div>
      </label>
      <div className="field"><span>I want to</span><Seg label="Script type" full value={kind} onChange={setKind} options={KINDS} /></div>
      <div className="field"><span>Send it as</span><Seg label="Channel" full value={channel} onChange={setChannel} options={CHANNELS} /></div>
      {channel === 'email' && <label className="field"><span>Subject</span><input className="input" value={subject} onChange={e => setSubject(e.target.value)} /></label>}
      <label className="field"><span>{channel === 'phone' ? 'What to say' : 'Message'} <span className="muted">(edit freely)</span></span>
        <textarea className="textarea script-edit" rows={12} value={body} onChange={e => setBody(e.target.value)} /></label>
      <div className="adv-do">
        <button type="button" className="btn btn-primary" onClick={() => copy(channel === 'email' ? `Subject: ${subject}\n\n${body}` : body, 'Script copied')}><I.Copy />Copy</button>
        {channel === 'email' && <a className="btn" href={mailto}><I.Mail />Open in email app</a>}
        {item?.url && <a className="btn" href={item.url} target="_blank" rel="noreferrer"><I.External />Open {item.title}</a>}
      </div>
      <p className="hint">Tip: ask for a confirmation number or email, and note the date. If a service makes cancelling hard, your card issuer can often block future charges.</p>
    </div>
  );
}
