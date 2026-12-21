import { useRef, useState } from 'react';
import { csvToRawItems, toCsv } from '../domain/csv';
import { CURRENCIES } from '../domain/money';
import { LEGACY_KEY, fromLegacy } from '../domain/legacy';
import type { PaymentItem } from '../domain/types';
import { normalizeData, normalizeItem } from '../domain/validate';
import { STORAGE_KEY, useStore } from '../state/store';
import { Dialog, download, Seg, Switch } from '../ui/common';
import { I } from '../ui/icons';
import { NotificationSwitch } from '../ui/Panels';

interface Pending { name: string; items: PaymentItem[]; skipped: number }

export function AdminPage() {
  const { data, today, dispatch, act, toast, storageOk } = useStore();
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
        <div><h1>Admin</h1><p className="sub">Workspace, data and privacy. Everything here applies to this browser only.</p></div>
      </div>
      <div className="admin-grid">
        <section className="card">
          <div className="card-head"><h2>Workspace</h2><span className="plan-pill"><i />{data.workspace.role === 'owner' ? 'Owner' : 'Member'} · {data.workspace.plan}</span></div>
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
              <button type="button" className="btn" onClick={() => download(`vibling-backup-${today}.json`, JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2), 'application/json')}><I.Download />Backup (JSON)</button>
              <button type="button" className="btn" onClick={() => download(`vibling-${today}.csv`, toCsv(data.items), 'text/csv')}><I.Download />Spreadsheet (CSV)</button>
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
            <p className="muted">Vibling has no account, no server, no cookies and no analytics. Your items and settings are saved in this browser’s local storage and are only sent anywhere when you download a file.</p>
            <dl className="kv">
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

        <section className="card">
          <div className="card-head"><h2>Classic Vibling</h2></div>
          <div className="card-body" style={{ display: 'grid', gap: 12 }}>
            <p className="muted" style={{ margin: 0 }}>The earlier version of Vibling is still available. Cash flow, the forum, policy pages and the site owner’s settings are there.</p>
            <div className="acts">
              <button type="button" className="btn" disabled={!legacy.length} onClick={() => setPending({ items: legacy, skipped: 0, name: 'From classic Vibling in this browser' })}>
                <I.Upload />{legacy.length ? `Bring over ${legacy.length} item${legacy.length === 1 ? '' : 's'}` : 'Nothing to bring over'}
              </button>
              <a className="btn" href="classic/">Open classic Vibling</a>
              <a className="btn" href="classic/#admin">Site owner settings</a>
            </div>
          </div>
        </section>
      </div>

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
