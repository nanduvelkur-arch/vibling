import { useEffect, useMemo, useRef, useState } from 'react';
import { encode } from 'uqr';
import type { Money } from '../domain/cashflow';
import type { AppData, Category, PaymentItem, PlainDate, Profile, Rule } from '../domain/types';
import { normalizeData } from '../domain/validate';
import { isIOS, isIPad, isStandalone, transferText } from '../state/device';
import { useStore } from '../state/store';
import { packList, readAnyTransfer, receiveLink } from '../state/transfer';
import { Dialog, Seg } from './common';
import { I } from './icons';

/* ---------- what's about to come in, from a file, the clipboard, a QR code or a link ---------- */
export interface Incoming { name: string; items: PaymentItem[]; skipped: number; money?: Money; displayName?: string; profile?: Profile; categories?: Category[]; rules?: Rule[] }

export function incomingFrom(raw: Partial<AppData>, name: string, today: PlainDate): Incoming {
  const d = normalizeData(raw, today);
  const m = d.money;
  const hasMoney = !!(m.income || m.flows.length || m.loans.length || m.goals.length || m.assets.length);
  return { name, items: d.items, skipped: Math.max(0, (raw.items?.length ?? 0) - d.items.length), money: hasMoney ? m : undefined, displayName: d.workspace.displayName || undefined,
    profile: d.profile ?? undefined, categories: d.categories.length ? d.categories : undefined, rules: d.rules.length ? d.rules : undefined };
}

/** Preview, then add to (or replace) this device's list. Undo comes with the toast. */
export function ImportDialog({ incoming, onClose }: { incoming: Incoming; onClose: (imported: boolean) => void }) {
  const { data, act, dispatch } = useStore();
  const mine = data.items.filter(i => !i.sample).length;
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const n = incoming.items.length;
  const m = data.money;
  const moneyEmpty = !m.income && !m.flows.length && !m.loans.length && !m.goals.length;
  const takeMoney = !!incoming.money && (moneyEmpty || mode === 'replace');
  const go = () => {
    act({ type: 'import', items: incoming.items, mode }, n ? `Imported ${n} item${n === 1 ? '' : 's'}` : 'Imported your Cash flow numbers');
    if (takeMoney) dispatch({ type: 'money', money: incoming.money! });
    if (incoming.displayName && !data.workspace.displayName) dispatch({ type: 'workspace', workspace: { displayName: incoming.displayName } });
    if (incoming.profile && (!data.profile || mode === 'replace')) dispatch({ type: 'profile', profile: incoming.profile, onboarded: true });
    if (incoming.categories && (!data.categories.length || mode === 'replace')) dispatch({ type: 'categories', categories: incoming.categories });
    if (incoming.rules && (!data.rules.length || mode === 'replace')) dispatch({ type: 'rules', rules: incoming.rules });
    onClose(true);
  };
  return (
    <Dialog title={n ? `Import ${n} item${n === 1 ? '' : 's'}` : 'Import Cash flow numbers'} subtitle={incoming.name} onClose={() => onClose(false)}
      footer={<><span className="grow" /><button type="button" className="btn" onClick={() => onClose(false)}>Cancel</button>
        <button type="button" className={`btn ${mode === 'replace' ? 'btn-danger-solid' : 'btn-primary'}`} data-autofocus onClick={go}>{mode === 'replace' ? 'Replace my list' : 'Import'}</button></>}>
      {mine > 0 && <Seg label="Import mode" full value={mode} onChange={setMode} options={[{ v: 'merge', l: 'Add to my list' }, { v: 'replace', l: 'Replace my list' }]} />}
      <p className="muted">{mine === 0 ? 'Your list here is empty, so these become your list.'
        : mode === 'merge' ? `Adds new items and updates ones you already have. Your other ${mine} item${mine === 1 ? '' : 's'} stay.`
        : `Removes the ${mine} item${mine === 1 ? '' : 's'} on this device and keeps only these. You can undo right after.`}</p>
      {incoming.money && <p className="hint">{takeMoney ? 'Your Cash flow numbers (income, loans, goals) come too.' : 'Cash flow numbers are kept as they are here, because you already have some.'}</p>}
      {incoming.skipped > 0 && <p className="error">{incoming.skipped} item{incoming.skipped === 1 ? '' : 's'} skipped (missing a name or a valid date).</p>}
      {n > 0 && <ul className="feed card import-list">
        {incoming.items.slice(0, 50).map(i => <li key={i.id} className="feed-row"><span className="t">{i.title}</span><span className="s">{i.type === 'trial' ? 'Free trial' : i.type === 'bill' ? 'Bill' : 'Subscription'} · {i.dueDate}</span></li>)}
        {n > 50 && <li className="feed-row muted">and {n - 50} more</li>}
      </ul>}
    </Dialog>
  );
}

/* ---------- QR code ---------- */
/** A QR code as crisp SVG squares. */
export function QrSvg({ text, label }: { text: string; label: string }) {
  const qr = useMemo(() => encode(text, { ecc: 'L', border: 2 }), [text]);
  const d = useMemo(() => {
    let p = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) p += `M${x} ${y}h1v1h-1z`; }));
    return p;
  }, [qr]);
  return (
    <svg className="qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" /><path d={d} fill="#000" />
    </svg>
  );
}

/** Version 40 holds about 2,900 bytes; past ~2,000 a phone camera struggles to read a code off a screen. */
const QR_LIMIT = 2000;

function QrDialog({ onClose }: { onClose: () => void }) {
  const { data } = useStore();
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => { let live = true; void packList(data).then(p => { if (live) setLink(receiveLink(p)); }); return () => { live = false; }; }, [data]);
  const n = data.items.filter(i => !i.sample).length;
  const tooBig = !!link && link.length > QR_LIMIT;
  return (
    <Dialog title="Send my list to a phone" onClose={onClose} footer={<><span className="grow" /><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></>}>
      {!link ? <p className="muted">Making the code…</p> : tooBig ? <>
        <p>Your list ({n} items) is too big for one QR code.</p>
        <p className="muted">Use <b>Copy my list</b> and send it to yourself, or download a backup file and open it on the other device.</p>
      </> : <>
        <div className="qr-wrap"><QrSvg text={link} label={`QR code with your list of ${n} items`} /></div>
        <ol className="pill-steps">
          <li><span className="pill">1</span><span>On your phone, open the <b>Camera</b> and point it at this code.</span></li>
          <li><span className="pill">2</span><span>Tap the link that appears. Vibling opens and asks before adding anything.</span></li>
        </ol>
        <p className="hint"><I.Info width={13} height={13} style={{ verticalAlign: -2 }} /> Using Vibling from your iPhone or iPad <b>Home Screen</b>? Open the app, go to Settings, and tap <b>Scan QR code</b> instead, so the list goes into the app and not Safari.</p>
        <p className="hint"><I.Lock width={13} height={13} style={{ verticalAlign: -2 }} /> The list is inside the code itself. It isn’t uploaded anywhere. Anyone who scans this code can see your list, so only show it to your own phone.</p>
      </>}
    </Dialog>
  );
}

/* ---------- camera scanner ---------- */
type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };

function ScanDialog({ onClose, onText }: { onClose: () => void; onText: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let stream: MediaStream | null = null, raf = 0, stop = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch { setProblem('Vibling couldn’t use the camera. Allow camera access for this site in your settings, or use Copy and Paste instead.'); return; }
      if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
      const v = video.current!;
      v.srcObject = stream; v.setAttribute('playsinline', ''); await v.play().catch(() => {});
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native: Detector | null = BD ? new BD({ formats: ['qr_code'] }) : null;
      const jsQR = native ? null : (await import('jsqr')).default;
      const tick = async () => {
        if (stop) return;
        if (v.readyState >= 2 && ctx) {
          const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          let text = '';
          try {
            if (native) text = (await native.detect(canvas))[0]?.rawValue ?? '';
            else if (jsQR) text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data ?? '';
          } catch { /* keep looking */ }
          if (text && !stop) { stop = true; onText(text); return; }
        }
        raf = requestAnimationFrame(() => void tick());
      };
      void tick();
    })();
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); };
  }, [onText]);
  return (
    <Dialog title="Scan a QR code" onClose={onClose} footer={<><span className="grow" /><button type="button" className="btn" onClick={onClose}>Cancel</button></>}>
      {problem ? <p className="error" role="alert">{problem}</p> : <>
        <div className="scan-view"><video ref={video} muted playsInline aria-label="Camera view" /><span className="scan-frame" aria-hidden="true" /></div>
        <p className="muted">On your other device, open Settings and choose <b>Show QR code</b>, then hold this camera up to it.</p>
      </>}
    </Dialog>
  );
}

/* ---------- the Settings card ---------- */
export function TransferCard() {
  const { data, today, toast } = useStore();
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [qr, setQr] = useState(false);
  const [scan, setScan] = useState(false);
  const mine = data.items.filter(i => !i.sample).length;
  const ios = isIOS(), app = isStandalone();
  const where = ios ? (app ? `this ${isIPad() ? 'iPad' : 'iPhone'} app` : 'Safari') : 'this browser';

  const take = async (text: string, from: string) => {
    const raw = await readAnyTransfer(text);
    if (!raw) { toast('That isn’t a Vibling list. Copy or show it again on the other device.'); return; }
    const inc = incomingFrom(raw, from, today);
    if (!inc.items.length && !inc.money) { toast('That list is empty.'); return; }
    setIncoming(inc);
  };
  const copy = async () => {
    const t = transferText({ ...data, items: data.items.filter(i => !i.sample) });
    try { await navigator.clipboard.writeText(t); toast(ios && !app ? 'Copied. Open Vibling from your Home Screen, go to Settings and tap Paste my list.' : 'List copied. Paste it in Vibling on the other device.'); }
    catch { window.prompt('Copy all of this text, then paste it in Vibling on the other device', t); }
  };
  const paste = async () => {
    let t = '';
    try { t = await navigator.clipboard.readText(); } catch { /* not allowed here: ask instead */ }
    if (!t.trim() || !(await readAnyTransfer(t))) t = window.prompt('Paste the list you copied') || '';
    if (t.trim()) await take(t, 'From the clipboard');
  };
  const canScan = !!navigator.mediaDevices?.getUserMedia;

  return (
    <section className="card transfer-card" id="transfer">
      <div className="card-head"><h2>Move my list</h2><I.Repeat width={16} height={16} className="muted" /></div>
      <div className="card-body stack">
        <p className="muted">Each browser and app keeps its own copy of your list{ios ? <>. On iPhone and iPad, <b>Safari and the Home Screen app don’t share one</b></> : ''}. Move it in a few seconds, with no account. You’re in <b>{where}</b>.</p>
        <div className="transfer-grid">
          <div className="transfer-way">
            <span className="way-ico" aria-hidden="true"><I.Copy /></span>
            <b>Clipboard</b>
            <span className="muted">Best on the same device, like Safari to the Home Screen app.</span>
            <div className="acts">
              <button type="button" className="btn btn-sm" onClick={() => void copy()} disabled={!mine && !data.money.income}><I.Copy />Copy my list</button>
              <button type="button" className="btn btn-sm" onClick={() => void paste()}><I.Upload />Paste my list</button>
            </div>
          </div>
          <div className="transfer-way">
            <span className="way-ico" aria-hidden="true"><I.Qr /></span>
            <b>QR code</b>
            <span className="muted">Best from a computer to a phone. Works offline.</span>
            <div className="acts">
              <button type="button" className="btn btn-sm" onClick={() => setQr(true)} disabled={!mine && !data.money.income}><I.Qr />Show QR code</button>
              {canScan && <button type="button" className="btn btn-sm" onClick={() => setScan(true)}><I.Camera />Scan QR code</button>}
            </div>
          </div>
        </div>
      </div>
      {qr && <QrDialog onClose={() => setQr(false)} />}
      {scan && <ScanDialog onClose={() => setScan(false)} onText={t => { setScan(false); void take(t, 'From a QR code'); }} />}
      {incoming && <ImportDialog incoming={incoming} onClose={() => setIncoming(null)} />}
    </section>
  );
}

/* ---------- arriving from a scanned link: #/receive/<list> ---------- */
export function ReceivePage({ packed }: { packed: string }) {
  const { today } = useStore();
  const [incoming, setIncoming] = useState<Incoming | null | 'bad'>(null);
  // Read the list once: the address is cleaned right after, and later renders must not read it again.
  const [list] = useState(packed);
  useEffect(() => {
    // Take the list out of the address straight away, so it isn't left in history or shared by accident.
    history.replaceState(null, '', location.pathname + location.search + '#/receive');
    void readAnyTransfer(list).then(raw => setIncoming(raw ? incomingFrom(raw, 'From your other device', today) : 'bad'));
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { location.hash = '#/payments'; };
  const safariOnIOS = isIOS() && !isStandalone();
  return (
    <div className="receive">
      <div className="page-head"><div><h1>Receive a list</h1><p className="sub">From Vibling on another device.</p></div></div>
      <section className="card"><div className="card-body stack">
        {incoming === null ? <p className="muted">Reading the list…</p>
          : incoming === 'bad' ? <><p>This link doesn’t hold a Vibling list, or it was cut short.</p><p className="muted">On the other device, open Settings, then <b>Show QR code</b>, and scan it again.</p><div className="acts"><button type="button" className="btn" onClick={leave}>Go to my payments</button></div></>
          : <p className="muted">Check the list, then choose how to add it.</p>}
        {safariOnIOS && <p className="hint"><I.Info width={13} height={13} style={{ verticalAlign: -2 }} /> This opened in Safari. If you use Vibling from your Home Screen, cancel here, open the app, go to Settings and tap <b>Scan QR code</b>.</p>}
      </div></section>
      {incoming && incoming !== 'bad' && <ImportDialog incoming={incoming} onClose={() => { setIncoming(null); leave(); }} />}
    </div>
  );
}
