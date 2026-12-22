import { useState } from 'react';
import { normalizeData } from '../domain/validate';
import { isIOS, isIPad, isStandalone, readTransfer, transferText } from '../state/device';
import { useStore } from '../state/store';
import { I } from './icons';
import { installApp, useCanInstall } from '../state/install';

/** Copy the list in Safari, paste it in the Home Screen app (they keep separate storage on iPhone and iPad). */
export function useMoveList() {
  const { data, today, dispatch, toast } = useStore();
  const copy = async () => {
    const t = transferText(data);
    try { await navigator.clipboard.writeText(t); toast('List copied. Open Vibling from your Home Screen and tap “Paste my list”.'); }
    catch { window.prompt('Copy all of this text, then paste it in the Vibling app', t); }
  };
  const paste = async () => {
    let t = '';
    try { t = await navigator.clipboard.readText(); } catch { /* not allowed: ask instead */ }
    if (!readTransfer(t)) t = window.prompt('Paste the list you copied in Safari') || '';
    const raw = readTransfer(t);
    if (!raw) { if (t) toast('That isn’t a Vibling list. Copy it again in Safari.'); return; }
    const d = normalizeData(raw, today);
    dispatch({ type: 'import', items: d.items, mode: 'merge' });
    const m = data.money;
    if (!m.income && !m.flows.length && !m.loans.length && !m.goals.length) dispatch({ type: 'money', money: d.money });
    if (!data.workspace.displayName && d.workspace.displayName) dispatch({ type: 'workspace', workspace: { displayName: d.workspace.displayName } });
    toast(`Moved ${d.items.length} item${d.items.length === 1 ? '' : 's'} into the app`);
  };
  return { copy, paste };
}

const DISMISS = 'vibling.installHint.until';

/** In Safari on iPhone or iPad: a one-line nudge to add Vibling to the Home Screen. */
export function InstallHint() {
  const { data } = useStore();
  const { copy } = useMoveList();
  const [hidden, setHidden] = useState(() => {
    try { return Number(localStorage.getItem(DISMISS) || 0) > Date.now(); } catch { return false; }
  });
  const canInstall = useCanInstall();
  const { toast } = useStore();
  const dismiss = () => { try { localStorage.setItem(DISMISS, String(Date.now() + 30 * 86400000)); } catch { /* storage blocked */ } setHidden(true); };
  if (hidden || isStandalone()) return null;
  if (!isIOS()) {
    // Chrome, Edge and Android offer to install Vibling as an app: show that offer as our own button.
    if (!canInstall) return null;
    return (
      <aside className="install-hint" aria-label="Install Vibling as an app">
        <span className="brand-mark" aria-hidden="true"><I.Logo /></span>
        <div className="install-text">
          <b>Install Vibling as an app</b>
          <span>It gets its own icon and window, opens without the browser, and works offline. Your list comes with it.</span>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={async () => { if (await installApp()) toast('Vibling is installed. Open it from your apps.'); }}><I.Download />Install</button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Not now" title="Not now" onClick={dismiss}><I.X /></button>
      </aside>
    );
  }
  return (
    <aside className="install-hint" aria-label="Add Vibling to your Home Screen">
      <span className="brand-mark" aria-hidden="true"><I.Logo /></span>
      <div className="install-text">
        <b>Use Vibling as an app on your {isIPad() ? 'iPad' : 'iPhone'}</b>
        <span>Tap <span className="kbdish"><I.Share />Share</span>, then <b>Add to Home Screen</b>. It opens full screen and can remind you.</span>
        {data.items.length > 0 && <span className="muted">Your list doesn’t move into the app by itself: <button type="button" className="linklike" onClick={() => void copy()}>copy my list</button>, then paste it in the app.</span>}
      </div>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Not now" title="Not now" onClick={dismiss}><I.X /></button>
    </aside>
  );
}

/** Settings card on iPhone and iPad. */
export function AppOnDevice() {
  const { copy, paste } = useMoveList();
  if (!isIOS()) return null;
  const app = isStandalone();
  const dev = isIPad() ? 'iPad' : 'iPhone';
  return (
    <section className="card">
      <div className="card-head"><h2>{dev} app</h2></div>
      <div className="card-body" style={{ display: 'grid', gap: 12 }}>
        {app ? <p style={{ margin: 0 }}>You’re using Vibling from your Home Screen. If you made a list in Safari first, copy it there (Settings, then “Copy my list”) and paste it here.</p>
          : <p style={{ margin: 0 }}>Add Vibling to your Home Screen: tap <b>Share</b>, then <b>Add to Home Screen</b>. The app keeps its own list, separate from Safari, so copy your list here and paste it in the app.</p>}
        <div className="acts">
          {app ? <button type="button" className="btn btn-primary" onClick={() => void paste()}><I.Upload />Paste my list</button>
            : <button type="button" className="btn btn-primary" onClick={() => void copy()}><I.Download />Copy my list</button>}
          <a className="btn" href="#/get">How to install</a>
        </div>
      </div>
    </section>
  );
}
