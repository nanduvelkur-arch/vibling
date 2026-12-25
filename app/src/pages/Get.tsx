import { useEffect, useState, type ReactNode } from 'react';
import { isStandalone } from '../state/device';
import { installApp, useCanInstall } from '../state/install';
import { useStore } from '../state/store';
import { I } from '../ui/icons';

/**
 * The Download page. Your own device first, with one button; every other device behind tabs.
 * Version, sizes and SHA-256 checksums come live from the latest GitHub release (falling back to plain links).
 */
type OS = 'mac' | 'windows' | 'ios' | 'android' | 'chrome';
const NAMES: Record<OS, string> = { mac: 'Mac', windows: 'Windows', ios: 'iPhone & iPad', android: 'Android', chrome: 'Chrome / Edge' };
const ICONS: Record<OS, ReactNode> = { mac: <I.Apple />, windows: <I.Windows />, ios: <I.Phone />, android: <I.Phone />, chrome: <I.Globe /> };
const FILE: Partial<Record<OS, string>> = { mac: 'Vibling.dmg', windows: 'Vibling-Setup.exe' };

export function detectOS(): OS | null {
  const ua = navigator.userAgent;
  const plat = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(plat) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Mac/.test(plat) || /Mac OS X/.test(ua)) return 'mac';
  if (/Win/.test(plat) || /Windows/.test(ua)) return 'windows';
  if (/CrOS|Linux/.test(ua)) return 'chrome';
  return null;
}

/* ---------- the latest release, from GitHub ---------- */
interface Asset { url: string; size: number; sha256: string }
interface Release { version: string; date: string; assets: Record<string, Asset> }
const CACHE = 'vibling.release.v1';

function useRelease(repo: string): Release | null {
  const [rel, setRel] = useState<Release | null>(() => {
    try { const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null'); return c && c.repo === repo && Date.now() - c.at < 3600_000 ? c.rel : null; } catch { return null; }
  });
  useEffect(() => {
    if (rel) return;
    let live = true;
    fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      .then(r => (r.ok ? r.json() : null)).then(j => {
        if (!live || !j || typeof j.tag_name !== 'string') return;
        const assets: Record<string, Asset> = {};
        for (const a of Array.isArray(j.assets) ? j.assets : []) {
          if (typeof a?.name === 'string' && /^https:\/\/github\.com\//.test(a.browser_download_url)) {
            assets[a.name] = { url: a.browser_download_url, size: Number(a.size) || 0, sha256: typeof a.digest === 'string' && /^sha256:[0-9a-f]{64}$/.test(a.digest) ? a.digest.slice(7) : '' };
          }
        }
        const r: Release = { version: j.tag_name.replace(/^v/, ''), date: String(j.published_at || ''), assets };
        setRel(r);
        try { sessionStorage.setItem(CACHE, JSON.stringify({ repo, at: Date.now(), rel: r })); } catch { /* fine */ }
      }).catch(() => {});
    return () => { live = false; };
  }, [repo, rel]);
  return rel;
}
const mb = (n: number) => (n ? `${Math.round(n / 1_048_576)} MB` : '');

/* ---------- small pieces ---------- */
const Steps = ({ items }: { items: ReactNode[] }) => (
  <ol className="pill-steps">{items.map((s, i) => <li key={i}><span className="pill">{i + 1}</span><span>{s}</span></li>)}</ol>
);

function Copyable({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="copyable">
      <code>{text}</code>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Copy ${label}`} title="Copy"
        onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>
        {done ? <I.Check /> : <I.Copy />}
      </button>
    </span>
  );
}

/** Tiny drawings of the exact windows people will see, with the button to press ringed. */
function MacMock({ step }: { step: 1 | 2 | 3 }) {
  if (step === 1) return (
    <div className="mock mock-mac" aria-hidden="true">
      <div className="mock-ico"><I.Logo /></div>
      <b>“Vibling” Not Opened</b>
      <span>Apple could not verify “Vibling”…</span>
      <div className="mock-btns"><i>Move to Trash</i><i className="hit">Done</i></div>
    </div>
  );
  if (step === 2) return (
    <div className="mock mock-settings" aria-hidden="true">
      <div className="mock-side"><i /><i /><i className="hit">Privacy &amp; Security</i><i /></div>
      <div className="mock-pane"><i /><i /><i /></div>
    </div>
  );
  return (
    <div className="mock mock-settings" aria-hidden="true">
      <div className="mock-pane wide">
        <span className="mock-line">“Vibling” was blocked to protect your Mac.</span>
        <div className="mock-btns"><i className="hit">Open Anyway</i></div>
      </div>
    </div>
  );
}
function WinMock({ step }: { step: 1 | 2 }) {
  return (
    <div className="mock mock-win" aria-hidden="true">
      <b>Windows protected your PC</b>
      {step === 1 ? <><span>Microsoft Defender SmartScreen prevented an unrecognised app…</span><span className="hit link">More info</span></>
        : <><span>App: Vibling-Setup.exe<br />Publisher: Unknown publisher</span><div className="mock-btns"><i className="hit">Run anyway</i><i>Don’t run</i></div></>}
    </div>
  );
}

/** The calm version of "your computer will warn you": what you'll see, what to press, and why. */
function FirstOpen({ os, repo, asset, file }: { os: 'mac' | 'windows'; repo: string; asset?: Asset; file: string }) {
  const mac = os === 'mac';
  const steps = mac
    ? [{ m: <MacMock step={1} />, t: <>Your Mac shows <b>“Vibling” Not Opened</b>. Click <b>Done</b>.</> },
       { m: <MacMock step={2} />, t: <>Open <b>System Settings</b>, then <b>Privacy &amp; Security</b>.</> },
       { m: <MacMock step={3} />, t: <>Scroll down, click <b>Open Anyway</b>, and enter your Mac password.</> }]
    : [{ m: <WinMock step={1} />, t: <>If a blue <b>Windows protected your PC</b> box appears, click <b>More info</b>.</> },
       { m: <WinMock step={2} />, t: <>Click <b>Run anyway</b>. Vibling installs and opens.</> }];
  return (
    <section className="trust" aria-labelledby={`trust-${os}`}>
      <div className="trust-head">
        <span className="trust-ico" aria-hidden="true"><I.Shield /></span>
        <div>
          <h3 id={`trust-${os}`}>{mac ? 'Your Mac will ask you to confirm, once' : 'Windows may ask you to confirm, once'}</h3>
          <p>{mac ? 'macOS double-checks apps from makers it doesn’t know yet. It’s a normal safety step, and after this Vibling opens like any other app.'
            : 'SmartScreen double-checks apps that are new to it. It’s a normal safety step, and after this Vibling opens from the Start menu like any other app.'}</p>
        </div>
      </div>
      <ol className="micro">
        {steps.map((s, i) => <li key={i}>{s.m}<span className="micro-cap"><span className="pill">{i + 1}</span><span>{s.t}</span></span></li>)}
      </ol>
      {!mac && <p className="hint">If your browser says the file “isn’t commonly downloaded”, choose <b>Keep</b>.</p>}
      <details className="why">
        <summary>Why does this happen?</summary>
        <p>To skip this check, {mac ? 'Apple' : 'Microsoft'} asks app makers to buy a developer certificate{mac ? ' ($99 a year)' : ''}. Vibling is made by two students and we haven’t bought one yet. So instead, everything is in the open:</p>
        <ul>
          <li>All of Vibling’s code is public on <a href={`https://github.com/${repo}`} target="_blank" rel="noopener noreferrer">GitHub</a>, for anyone to read.</li>
          <li>Every download is built by GitHub’s own computers straight from that code, never on our laptops. <a href={`https://github.com/${repo}/actions/workflows/desktop.yml`} target="_blank" rel="noopener noreferrer">See each build</a>.</li>
          <li>Vibling has no account, no ads and no tracking, and your list never leaves your computer unless you choose to send it.</li>
        </ul>
      </details>
      <details className="why">
        <summary>Check your download (optional)</summary>
        <p>Make sure your file is exactly the one GitHub built. {mac ? 'Open Terminal and run:' : 'Open PowerShell and run:'}</p>
        <Copyable label="command" text={mac ? `shasum -a 256 ~/Downloads/${file}` : `Get-FileHash $HOME\\Downloads\\${file}`} />
        {asset?.sha256 ? <><p>The result should be:</p><Copyable label="checksum" text={asset.sha256} /></>
          : <p>Then compare it with the SHA-256 shown next to {file} on the <a href={`https://github.com/${repo}/releases/latest`} target="_blank" rel="noopener noreferrer">release page</a>.</p>}
        <p className="hint">With GitHub’s command-line tool you can also confirm where it was built: <code>gh attestation verify {file} -R {repo}</code></p>
      </details>
    </section>
  );
}

/* ---------- each platform ---------- */
function useInstallButton() {
  const can = useCanInstall();
  const { toast } = useStore();
  return can ? (big?: boolean) => (
    <button type="button" className={`btn btn-primary${big ? ' btn-xl' : ''}`} onClick={async () => { if (await installApp()) toast('Vibling is installed. Open it from your apps.'); }}>
      <I.Download />Install the web app
    </button>
  ) : null;
}

function steps(os: OS): ReactNode[] {
  switch (os) {
    case 'mac': return [<>Open <b>Vibling.dmg</b> from your Downloads.</>, <>Drag <b>Vibling</b> into <b>Applications</b>.</>, <>Open Vibling from Applications.</>];
    case 'windows': return [<>Open <b>Vibling-Setup.exe</b> from your Downloads.</>, <>Vibling installs and opens by itself.</>, <>Later, find it in the <b>Start</b> menu.</>];
    case 'ios': return [
      <>In <b>Safari</b>, tap <b>Share</b> <I.Share width={14} height={14} style={{ verticalAlign: -2 }} /> (bottom on iPhone, top on iPad; tap <b>⋯</b> first if you don’t see it).</>,
      <>Tap <b>Add to Home Screen</b>, keep <b>Open as Web App</b> on, then <b>Add</b>.</>,
      <>Open <b>Vibling</b> from your Home Screen. It runs full screen and works offline.</>];
    case 'android': return [<>Open this page in <b>Chrome</b>.</>, <>Tap the <b>⋮</b> menu.</>, <>Tap <b>Install app</b> (or <b>Add to Home screen</b>).</>];
    case 'chrome': return [
      <>Open this page in <b>Chrome</b> or <b>Edge</b>.</>,
      <>Click the install icon <I.Download width={14} height={14} style={{ verticalAlign: -2 }} /> at the right of the address bar (or <b>⋮</b> → <b>Cast, save, and share</b> → <b>Install page as app</b>; in Edge: <b>⋯</b> → <b>Apps</b>).</>,
      <>Vibling opens in its own window and sits with your other apps.</>];
  }
}

function Platform({ os, repo, rel, hero }: { os: OS; repo: string; rel: Release | null; hero?: boolean }) {
  const install = useInstallButton();
  const file = FILE[os];
  const asset = file ? rel?.assets[file] : undefined;
  const href = asset?.url ?? (file ? `https://github.com/${repo}/releases/latest/download/${file}` : '');
  const meta = os === 'mac' ? [file, mb(asset?.size ?? 0), 'Apple silicon and Intel', 'macOS 11 or later']
    : os === 'windows' ? [file, mb(asset?.size ?? 0), 'Windows 10 and 11, 64-bit'] : [];
  const version = rel ? ` · v${rel.version}` : '';
  const browser = os === 'chrome' || os === 'android';

  const cta = file ? <a className={`btn btn-primary${hero ? ' btn-xl' : ''}`} href={href}><I.Download />Download for {NAMES[os]}{version}</a>
    : browser ? install?.(hero) ?? null : null;

  return (
    <div className={`plat${hero ? ' plat-hero' : ''}`}>
      <div className="plat-main">
        {hero && <span className="plat-badge">{ICONS[os]}Your device</span>}
        <h2>{file ? `Vibling for ${NAMES[os]}` : os === 'ios' ? 'Add Vibling to your Home Screen' : 'Install Vibling as an app'}</h2>
        <p className="muted">{file ? `A real app with its own window and ${os === 'mac' ? 'Dock' : 'Start menu'} icon. It updates itself.`
          : os === 'ios' ? 'No App Store needed. It gets its own icon, opens full screen and can remind you.'
          : 'No store needed. It gets its own icon and window, and works offline.'}</p>
        {cta && <div className="plat-cta">{cta}</div>}
        {meta.length > 0 && <p className="plat-meta tnum">{meta.filter(Boolean).join(' · ')}</p>}
        {browser && !install && <p className="hint">{isStandalone() ? 'You’re already using the installed app.' : 'Your browser hasn’t offered to install yet. Use the steps here, or reload the page once.'}</p>}
        {file && install && <p className="plat-alt">No download? {install()}</p>}
      </div>
      <div className="plat-steps">
        <h3>{file ? 'Install in 3 steps' : 'How to add it'}</h3>
        <Steps items={steps(os)} />
        {os === 'ios' && <p className="hint"><b>Already made a list in Safari?</b> The Home Screen app keeps its own copy. <a href="#/admin">Move my list</a> takes a few seconds.</p>}
        {os === 'chrome' && <p className="hint">The installed app shares your list with this browser, so nothing needs moving.</p>}
      </div>
      {file && <FirstOpen os={os as 'mac' | 'windows'} repo={repo} asset={asset} file={file} />}
    </div>
  );
}

/* ---------- the page ---------- */
export function GetApp({ repo }: { repo: string }) {
  const mine = detectOS();
  const rel = useRelease(repo);
  const others = (['mac', 'windows', 'ios', 'android', 'chrome'] as OS[]).filter(o => o !== mine);
  const [tab, setTab] = useState<OS>(others[0]!);
  const pick = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (n === null) return;
    const o = others[(n + others.length) % others.length]!;
    setTab(o); document.getElementById(`tab-${o}`)?.focus();
  };
  return (
    <div className="get">
      {mine ? <section className="card get-hero"><div className="card-body"><Platform os={mine} repo={repo} rel={rel} hero /></div></section>
        : <p className="muted">Choose your device below.</p>}

      <section className="card get-others-card">
        <div className="card-head"><h2>{mine ? 'Other devices' : 'All devices'}</h2>{rel && <span className="muted small tnum">Latest: v{rel.version}</span>}</div>
        <div className="plat-tabs" role="tablist" aria-label="Devices">
          {others.map((o, i) => (
            <button key={o} id={`tab-${o}`} type="button" role="tab" aria-selected={tab === o} aria-controls={`panel-${o}`} tabIndex={tab === o ? 0 : -1}
              onClick={() => setTab(o)} onKeyDown={e => pick(e, i)}>{ICONS[o]}{NAMES[o]}</button>
          ))}
        </div>
        <div className="card-body" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          <Platform os={tab} repo={repo} rel={rel} />
        </div>
      </section>

      <section className="card"><div className="card-body get-foot">
        <div><b>Or skip installing</b><p className="muted">Vibling works right here in your browser, on any device.</p></div>
        <div><b>Updates</b><p className="muted">The desktop app updates itself, and the web app is always the newest. <a href={`https://github.com/${repo}/releases`} target="_blank" rel="noopener noreferrer">What’s new and all versions</a>.</p></div>
      </div></section>
    </div>
  );
}
