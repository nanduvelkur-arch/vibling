import { useRef, useState } from 'react';
import { csvToRawItems, toCsv } from '../domain/csv';
import { backupJson, lastBackup, markBackedUp } from '../state/backup';
import { CURRENCIES } from '../domain/money';
import { LEGACY_KEY, fromLegacy } from '../domain/legacy';
import type { PaymentItem } from '../domain/types';
import { normalizeData, normalizeItem } from '../domain/validate';
import { STORAGE_KEY, useStore } from '../state/store';
import { Dialog, download, Seg, Switch } from '../ui/common';
import { I } from '../ui/icons';
import { NotificationSwitch } from '../ui/Panels';
import { signIn, signOut, useOwner } from '../state/owner';
import { AppOnDevice } from '../ui/InstallHint';
import { AnnouncementEditor } from '../ui/Announcements';
import { FeedbackInbox } from '../ui/Feedback';

interface Pending { name: string; items: PaymentItem[]; skipped: number }

export function AdminPage() {
  const { data, today, dispatch, act, toast, storageOk } = useStore();
  const { owner } = useOwner();
  const [pending, setPending] = useState<Pending | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmClear, setConfirmClear] = useState(false);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const hasSample = data.items.some(i => i.sample);
  const bytes = new Blob([localStorage.getItem(STORAGE_KEY) ?? '']).size;
  const legacy = (() => { try { return fromLegacy(JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null'), today); } catch { return []; } })();

  async function readFile(f: File) {
    if (f.size > 5_000_000) { toast('That file is too big (over 5 MB)'); return; }
    const text = await f.text();
    let raw: unknown[] = [];
    try {
      if (/\.csv$/i.test(f.name) || /^\s*id,|^\s*"?id"?,/i.test(text)) raw = csvToRawItems(text);
      else {
        const j = JSON.parse(text);
        raw = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : [];
      }
    } catch { toast('Couldn’t read that file. Use a Vibling JSON backup or CSV export.'); return; }
    const items = raw.map(r => normalizeItem(r, today)).filter((x): x is PaymentItem => !!x);
    if (!items.length) { toast('No items found in that file'); return; }
    setPending({ name: f.name, items, skipped: raw.length - items.length });
  }

  return (
    <>
      <div className="page-head">
        <div><h1>{owner ? 'Admin' : 'Settings'}</h1><p className="sub">{owner ? 'Your site, and your own workspace, data and privacy on this device.' : 'Your workspace, data and privacy. Everything here applies to this device only.'}</p></div>
      </div>
      <div className="admin-grid">
        {owner && <OwnerCard />}
        {owner && <AnnouncementEditor />}
        {owner && <FeedbackInbox />}
        <AppOnDevice />
        <section className="card">
          <div className="card-head"><h2>Workspace</h2></div>
          <div className="card-body">
            <label className="field"><span>Your name</span>
              <input className="input" value={data.workspace.displayName} maxLength={40} onChange={e => dispatch({ type: 'workspace', workspace: { displayName: e.target.value } })} />
              <span className="hint">Shown in the header. It never leaves this device.</span>
            </label>
            <label className="field"><span>Main currency</span>
              <select className="select" value={data.workspace.defaultCurrency} onChange={e => dispatch({ type: 'workspace', workspace: { defaultCurrency: e.target.value } })}>
                {CURRENCIES.map(c => <option key={c}>{c}</option>)}
              </select>
              <span className="hint">Summary totals use this currency. Items in other currencies are listed separately.</span>
            </label>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Export and import</h2></div>
          <div className="card-body">
            <div className="acts">
              <button type="button" className="btn" onClick={() => backupJson(data, today)}><I.Download />Backup (JSON)</button>
              <button type="button" className="btn" onClick={() => { download(`vibling-${today}.csv`, toCsv(data.items), 'text/csv'); markBackedUp(); }}><I.Download />Spreadsheet (CSV)</button>
            </div>
            <div className={`dropzone${over ? ' over' : ''}`} role="button" tabIndex={0}
              onClick={() => file.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.current?.click(); } }}
              onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void readFile(f); }}>
              <I.Upload width={18} height={18} style={{ verticalAlign: -4, marginRight: 6 }} />Drop a JSON backup or CSV here, or <u>choose a file</u>
              <input ref={file} type="file" accept=".json,.csv,application/json,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ''; }} />
            </div>
            <span className="hint">CSV columns match the export. Items with the same ID are updated, not duplicated.</span>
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
            <dl className="kv">
              <dt>Last backup</dt><dd>{lastBackup() ? new Date(lastBackup()).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never on this device'}</dd>
              <dt>Stored here</dt><dd>{data.items.length} item{data.items.length === 1 ? '' : 's'} · {(bytes / 1024).toFixed(1)} KB</dd>
              <dt>Storage</dt><dd>{storageOk ? 'Saving normally' : <span style={{ color: 'var(--cancel)' }}>Can’t save. Private browsing or storage full?</span>}</dd>
              <dt>Cookies</dt><dd>None</dd>
            </dl>
            <NotificationSwitch />
            <div className="acts">
              <button type="button" className="btn" onClick={() => act({ type: 'prefs', prefs: normalizeData({}, today).prefs }, 'Page settings reset')}><I.Undo />Reset page settings</button>
            </div>
          </div>
        </section>

        <section className="card danger-card">
          <div className="card-head"><h2>Clear everything</h2></div>
          <div className="card-body">
            <p className="muted">Removes every item from this browser. Download a backup first if you might want them back.</p>
            <div className="acts"><button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)} disabled={!data.items.length}><I.Trash />Clear all items</button></div>
          </div>
        </section>

        {legacy.length > 0 && <section className="card">
          <div className="card-head"><h2>Earlier version</h2></div>
          <div className="card-body" style={{ display: 'grid', gap: 12 }}>
            <p className="muted" style={{ margin: 0 }}>This browser still has {legacy.length} item{legacy.length === 1 ? '' : 's'} from the earlier version of Vibling.</p>
            <div className="acts">
              <button type="button" className="btn" onClick={() => setPending({ items: legacy, skipped: 0, name: 'From the earlier version in this browser' })}>
                <I.Upload />Bring over {legacy.length} item{legacy.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </section>}
      </div>
      {!owner && <OwnerSignIn />}

      {pending && (
        <Dialog title={`Import ${pending.items.length} item${pending.items.length === 1 ? '' : 's'}`} subtitle={pending.name} onClose={() => setPending(null)}
          footer={<><span className="grow" /><button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button>
            <button type="button" className={`btn ${mode === 'replace' ? 'btn-danger-solid' : 'btn-primary'}`} data-autofocus onClick={() => {
              act({ type: 'import', items: pending.items, mode }, `Imported ${pending.items.length} item${pending.items.length === 1 ? '' : 's'}`);
              setPending(null);
            }}>{mode === 'replace' ? 'Replace my items' : 'Import'}</button></>}>
          <Seg label="Import mode" full value={mode} onChange={setMode} options={[{ v: 'merge', l: 'Add to my items' }, { v: 'replace', l: 'Replace my items' }]} />
          <p className="muted">{mode === 'merge' ? `Adds new items and updates ones with the same ID. You keep your other ${data.items.length} items.` : `Removes your current ${data.items.length} items and keeps only the imported ones. You can undo right after.`}</p>
          {pending.skipped > 0 && <p className="error">{pending.skipped} row{pending.skipped === 1 ? '' : 's'} skipped (missing a name or a valid date).</p>}
          <ul className="feed card" style={{ maxHeight: 200, overflowY: 'auto' }}>
            {pending.items.slice(0, 50).map(i => <li key={i.id} className="feed-row" style={{ cursor: 'default', gridTemplateColumns: '1fr auto' }}><span className="t">{i.title}</span><span className="s">{i.type} · {i.dueDate}</span></li>)}
          </ul>
        </Dialog>
      )}
      {confirmClear && (
        <Dialog title="Clear all items?" onClose={() => setConfirmClear(false)}
          footer={<><span className="grow" /><button type="button" className="btn" data-autofocus onClick={() => setConfirmClear(false)}>Keep them</button>
            <button type="button" className="btn btn-danger-solid" onClick={() => { act({ type: 'clearAll' }, 'All items cleared'); setConfirmClear(false); }}>Clear {data.items.length} items</button></>}>
          <p className="muted">This removes all {data.items.length} items from this browser. Your page settings stay. You can undo for a few seconds afterwards.</p>
        </Dialog>
      )}
    </>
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
