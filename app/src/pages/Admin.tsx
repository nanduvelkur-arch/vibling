import { useEffect, useRef, useState } from 'react';
import { csvToRawItems, toCsv } from '../domain/csv';
import { backupJson, lastBackup, markBackedUp } from '../state/backup';
import { CURRENCIES } from '../domain/money';
import { LEGACY_KEY, fromLegacy } from '../domain/legacy';
import type { PaymentItem } from '../domain/types';
import { normalizeData, normalizeItem } from '../domain/validate';
import { STORAGE_KEY, useStore } from '../state/store';
import { useUi } from '../state/ui';
import { Dialog, download, Switch } from '../ui/common';
import { I } from '../ui/icons';
import { NotificationSwitch } from '../ui/Panels';
import { signIn, signOut, useOwner } from '../state/owner';
import { ImportDialog, incomingFrom, TransferCard, type Incoming } from '../ui/Transfer';
import { AnnouncementEditor } from '../ui/Announcements';
import { FeedbackInbox } from '../ui/Feedback';

type Health = 'good' | 'ok' | 'warn' | 'idle';
const DAY = 86400000;

/** Backup health: green within 7 days, amber after 14 days (or never, once there are 3+ things to lose). */
function backupHealth(last: number, count: number): { tone: Health; label: string; text: string } {
  const days = last ? Math.floor((Date.now() - last) / DAY) : -1;
  const when = days < 0 ? '' : days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  if (count === 0) return { tone: 'idle', label: 'Nothing to back up', text: 'Add a few things, then keep a backup file somewhere safe.' };
  if (days >= 0 && days <= 7) return { tone: 'good', label: 'Backed up', text: `Last backup ${when}. You’re covered.` };
  if (days >= 0 && days <= 14) return { tone: 'ok', label: 'Backed up', text: `Last backup ${when}. Another one soon keeps recent changes safe.` };
  if (days > 14) return { tone: 'warn', label: 'Backup is old', text: `Last backup ${when}. Anything you added since isn’t in it.` };
  if (count >= 3) return { tone: 'warn', label: 'Not backed up', text: `Your ${count} items live only in this browser. Clearing site data or switching browsers would lose them.` };
  return { tone: 'idle', label: 'Not backed up yet', text: 'Your list lives only in this browser. A backup file keeps it safe.' };
}

export function AdminPage() {
  const { data, today, dispatch, act, toast, storageOk } = useStore();
  const { owner } = useOwner();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [over, setOver] = useState(false);
  const [, bump] = useState(0);
  const [kept, setKept] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const hasSample = data.items.some(i => i.sample);
  const real = data.items.filter(i => !i.sample).length;
  const bytes = new Blob([localStorage.getItem(STORAGE_KEY) ?? '']).size;
  const legacy = (() => { try { return fromLegacy(JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null'), today); } catch { return []; } })();
  const health = backupHealth(lastBackup(), real);
  useEffect(() => { void navigator.storage?.persisted?.().then(setKept).catch(() => {}); }, []);

  async function readFile(f: File) {
    if (f.size > 5_000_000) { toast('That file is too big (over 5 MB)'); return; }
    const text = await f.text();
    try {
      if (/\.csv$/i.test(f.name) || /^\s*id,|^\s*"?id"?,/i.test(text)) {
        const raw = csvToRawItems(text);
        const items = raw.map(r => normalizeItem(r, today)).filter((x): x is PaymentItem => !!x);
        if (!items.length) { toast('No items found in that file'); return; }
        setIncoming({ name: f.name, items, skipped: raw.length - items.length });
        return;
      }
      const j = JSON.parse(text);
      const inc = incomingFrom(Array.isArray(j) ? { items: j } : j, f.name, today);
      if (!inc.items.length && !inc.money) { toast('No items found in that file'); return; }
      setIncoming(inc);
    } catch { toast('Couldn’t read that file. Use a Vibling JSON backup or CSV export.'); }
  }
  const backup = () => { backupJson(data, today); bump(n => n + 1); };

  return (
    <>
      <div className="page-head">
        <div><h1>{owner ? 'Admin' : 'Settings'}</h1><p className="sub">{owner ? 'Your site, and your own workspace, data and privacy on this device.' : 'Your workspace, data and privacy. Everything here applies to this device only.'}</p></div>
      </div>
      <div className="admin-grid">
        {owner && <OwnerCard />}
        {owner && <AnnouncementEditor />}
        {owner && <FeedbackInbox />}

        <section className={`card backup-card tone-${health.tone}`} id="backup">
          <div className="card-head"><h2>Backups</h2>
            <span className={`health ${health.tone}`}>{health.tone === 'good' ? <I.Check /> : health.tone === 'warn' ? <I.Alert /> : <I.Clock />}{health.label}</span></div>
          <div className="card-body stack">
            <p className="health-text">{health.text}</p>
            <div className="acts">
              <button type="button" className={`btn${health.tone === 'warn' ? ' btn-primary' : ''}`} onClick={backup}><I.Download />Back up now (JSON)</button>
              <button type="button" className="btn" onClick={() => { download(`vibling-${today}.csv`, toCsv(data.items), 'text/csv'); markBackedUp(); bump(n => n + 1); }}><I.Download />Spreadsheet (CSV)</button>
            </div>
            <div className={`dropzone${over ? ' over' : ''}`} role="button" tabIndex={0}
              onClick={() => file.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.current?.click(); } }}
              onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void readFile(f); }}>
              <I.Upload width={18} height={18} style={{ verticalAlign: -4, marginRight: 6 }} />Restore: drop a JSON backup or CSV here, or <u>choose a file</u>
              <input ref={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ''; }} />
            </div>
            <dl className="kv">
              <dt>Stored here</dt><dd>{data.items.length} item{data.items.length === 1 ? '' : 's'} · {(bytes / 1024).toFixed(1)} KB</dd>
              <dt>Saving</dt><dd>{storageOk ? <span className="ok-text"><I.Check width={13} height={13} />Working</span> : <span style={{ color: 'var(--cancel)' }}>Can’t save. Private browsing or storage full?</span>}</dd>
              <dt>Browser clean-up</dt><dd>{kept ? <span className="ok-text"><I.Check width={13} height={13} />This browser keeps your list</span>
                : kept === false ? <>The browser may clear it if space runs low. <button type="button" className="linklike" onClick={async () => { const ok = await navigator.storage?.persist?.(); setKept(!!ok); toast(ok ? 'This browser will keep your list' : 'The browser said no. Keep a backup file instead.'); }}>Ask it to keep it</button></> : 'Unknown'}</dd>
            </dl>
            <span className="hint">Backup files are kept in your Downloads folder. Restoring adds to your list; items with the same ID are updated, not doubled.</span>
          </div>
        </section>

        <TransferCard />

        <ProfileCard />

        <section className="card">
          <div className="card-head"><h2>Workspace</h2></div>
          <div className="card-body">
            {!data.profile && <label className="field"><span>Your name</span>
              <input className="input" value={data.workspace.displayName} maxLength={40} onChange={e => dispatch({ type: 'workspace', workspace: { displayName: e.target.value } })} />
              <span className="hint">Shown in the header. It never leaves this device.</span>
            </label>}
            <label className="field"><span>Main currency</span>
              <select className="select" value={data.workspace.defaultCurrency} onChange={e => dispatch({ type: 'workspace', workspace: { defaultCurrency: e.target.value } })}>
                {CURRENCIES.map(c => <option key={c}>{c}</option>)}
              </select>
              <span className="hint">Summary totals use this currency. Items in other currencies are listed separately.</span>
            </label>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Sample data</h2></div>
          <div className="card-body">
            <Switch label="Show sample items" checked={hasSample}
              hint={hasSample ? `${data.items.filter(i => i.sample).length} sample items, marked “Sample”. Your own items are never touched.` : 'Load realistic examples dated around today to explore Vibling.'}
              onChange={v => act(v ? { type: 'loadSample', today } : { type: 'removeSample' }, v ? 'Sample data added' : 'Sample data removed')} />
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Privacy and cookies</h2><I.Lock width={16} height={16} className="muted" /></div>
          <div className="card-body">
            <p className="muted">Vibling has no account, no cookies and no analytics. Your items and settings are saved in this browser’s local storage. They’re only sent anywhere when you download a file, or if you turn on “Link to my calendar”, which keeps a copy of your active trials and payments on Vibling’s server for your calendar app.</p>
            <dl className="kv"><dt>Cookies</dt><dd>None</dd><dt>Analytics</dt><dd>None</dd></dl>
            <NotificationSwitch />
            <div className="acts">
              <button type="button" className="btn" onClick={() => act({ type: 'prefs', prefs: normalizeData({}, today).prefs }, 'Page settings reset')}><I.Undo />Reset page settings</button>
            </div>
          </div>
        </section>

        {legacy.length > 0 && <section className="card">
          <div className="card-head"><h2>Earlier version</h2></div>
          <div className="card-body" style={{ display: 'grid', gap: 12 }}>
            <p className="muted" style={{ margin: 0 }}>This browser still has {legacy.length} item{legacy.length === 1 ? '' : 's'} from the earlier version of Vibling.</p>
            <div className="acts">
              <button type="button" className="btn" onClick={() => setIncoming({ items: legacy, skipped: 0, name: 'From the earlier version in this browser' })}>
                <I.Upload />Bring over {legacy.length} item{legacy.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </section>}

        <section className="card danger-card">
          <div className="card-head"><h2>Danger zone</h2></div>
          <div className="card-body stack">
            <div className="danger-row">
              <div><b>Clear all items</b><p className="muted">Removes every item from this browser. You’ll get a backup file first, and a few seconds to undo.</p></div>
              <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)} disabled={!data.items.length}><I.Trash />Clear all items</button>
            </div>
          </div>
        </section>
      </div>
      {!owner && <OwnerSignIn />}

      {incoming && <ImportDialog incoming={incoming} onClose={() => setIncoming(null)} />}
      {confirmClear && <ClearDialog onClose={() => setConfirmClear(false)} onBackedUp={() => bump(n => n + 1)} />}
    </>
  );
}

/** Two steps before anything is wiped: a backup file (on by default), then typing "clear". Undo still follows. */
function ClearDialog({ onClose, onBackedUp }: { onClose: () => void; onBackedUp: () => void }) {
  const { data, today, act } = useStore();
  const real = data.items.filter(i => !i.sample).length;
  const [save, setSave] = useState(real > 0);
  const [typed, setTyped] = useState('');
  const ready = typed.trim().toLowerCase() === 'clear';
  const n = data.items.length;
  return (
    <Dialog title={`Clear all ${n} items?`} onClose={onClose} onSubmit={() => {
      if (!ready) return;
      if (save) { backupJson(data, today); onBackedUp(); }
      act({ type: 'clearAll' }, save ? 'All items cleared. A backup file was saved to your Downloads.' : 'All items cleared');
      onClose();
    }} footer={<><span className="grow" /><button type="button" className="btn" data-autofocus onClick={onClose}>Keep them</button>
      <button type="submit" className="btn btn-danger-solid" disabled={!ready}><I.Trash />Clear {n} items</button></>}>
      <p className="muted">This removes all {n} items from this browser. Your Cash flow numbers and page settings stay.</p>
      <Switch label="Download a backup first" checked={save} onChange={setSave} hint={save ? 'Saved to your Downloads before anything is removed.' : 'Without a backup, you can only undo for a few seconds.'} />
      <label className="field"><span>Type <b>clear</b> to confirm</span>
        <input className="input" autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={e => setTyped(e.target.value)} aria-label="Type clear to confirm" />
      </label>
    </Dialog>
  );
}

/** The site owner's tools. Only shown after signing in with the owner passcode on this device. */
function OwnerCard() {
  const { token } = useOwner();
  const { toast } = useStore();
  return (
    <section className="card owner-card">
      <div className="card-head"><h2>Site owner</h2><I.Shield width={16} height={16} className="muted" /></div>
      <div className="card-body" style={{ display: 'grid', gap: 12 }}>
        <p style={{ margin: 0 }}>You’re signed in as the owner on this device. Nobody else sees this page as Admin.</p>
        <dl className="kv">
          <dt>Forum</dt><dd>{token ? 'You can pin, mark answered and delete any post' : 'Moderation needs the site’s database (see the README), then sign in again'}</dd>
        </dl>
        <div className="acts">
          <a className="btn" href="#/forum"><I.Chat />Open the forum</a>
          <a className="btn" href="classic/#admin"><I.Edit />Edit site text and settings</a>
          <button type="button" className="btn btn-ghost" onClick={() => { signOut(); toast('Signed out as owner'); }}>Sign out</button>
        </div>
        <p className="hint">Site text, your business details for the policy pages, and the owner passcode are edited in the site settings and published to GitHub.</p>
      </div>
    </section>
  );
}

function OwnerSignIn() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useStore();
  if (!open) return <p className="owner-link"><button type="button" className="linklike" onClick={() => setOpen(true)}>Site owner sign-in</button></p>;
  return (
    <form className="card owner-signin" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError('');
      const r = await signIn(code);
      setBusy(false);
      if (!r.ok) { setError(r.reason === 'slow' ? 'Too many tries. Wait 15 minutes.' : r.reason === 'no-owner' ? 'This site has no owner passcode set.' : 'That passcode isn’t right.'); return; }
      setCode(''); toast(r.server ? 'Signed in as the site owner' : 'Signed in as the owner on this device');
    }}>
      <div className="card-body" style={{ display: 'grid', gap: 10 }}>
        <h2>Site owner sign-in</h2>
        <p className="muted" style={{ margin: 0 }}>Only the owner of this website has the passcode.</p>
        <div className="owner-row">
          <input className="input" type="password" autoComplete="current-password" aria-label="Owner passcode" placeholder="Owner passcode" value={code} onChange={e => setCode(e.target.value)} autoFocus />
          <button type="submit" className="btn btn-primary" disabled={busy || code.trim().length < 6}>{busy ? 'Checking…' : 'Sign in'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </form>
  );
}

const GOAL_TEXT: Record<string, string> = { subs: 'Cancel forgotten subscriptions & trials', bills: 'Lower monthly bills', cashflow: 'Track cash flow & save more', household: 'Manage shared household costs' };
const PAY_TEXT: Record<string, string> = { week: 'Weekly', biweek: 'Every 2 weeks', month: 'Monthly', irregular: 'Irregular' };

/** Profile and Advisor answers, with quick edits. All on this device. */
function ProfileCard() {
  const { data, dispatch } = useStore();
  const { open } = useUi();
  const p = data.profile;
  return (
    <section className="card" id="profile">
      <div className="card-head"><h2>Profile & Advisor</h2>{p && <button type="button" className="btn btn-sm" onClick={() => open({ kind: 'onboarding', step: 1 })}><I.Edit />Edit</button>}</div>
      <div className="card-body stack">
        {!p ? <>
          <p className="muted">Add your name and answer four quick questions, and the Advisor and dashboard focus on what matters to you. It stays on this device.</p>
          <div className="acts"><button type="button" className="btn btn-primary" onClick={() => open({ kind: 'onboarding', step: 0 })}><I.User />Set up my profile</button></div>
        </> : <>
          <dl className="kv">
            <dt>Name</dt><dd>{[p.firstName, p.lastName].filter(Boolean).join(' ')}</dd>
            <dt>Email</dt><dd>{p.email || <span className="muted">Not added</span>}</dd>
            <dt>Main goal</dt><dd>{GOAL_TEXT[p.goal] ?? (p.goalOther || <span className="muted">Not answered</span>)}</dd>
            <dt>Paid</dt><dd>{PAY_TEXT[p.pay] ?? <span className="muted">Not answered</span>}{p.nextPayday && p.pay !== 'irregular' ? ` · next ${p.nextPayday}` : ''}</dd>
          </dl>
          <Switch label="Household mode" hint={p.household === 'partner' ? `Mark costs as shared${p.partnerName ? ` with ${p.partnerName}` : ''}, and switch between My view and Household view.` : 'Turn on if you share costs with a partner or spouse.'}
            checked={p.household === 'partner'} onChange={v => dispatch({ type: 'profile', profile: { ...p, household: v ? 'partner' : 'solo' } })} />
          <div className="acts">
            <button type="button" className="btn" onClick={() => open({ kind: 'onboarding', step: 2 })}><I.Sparkle />Advisor questions</button>
            <button type="button" className="btn" onClick={() => open({ kind: 'rules' })}><I.Wand />Categories & rules</button>
          </div>
        </>}
      </div>
    </section>
  );
}
