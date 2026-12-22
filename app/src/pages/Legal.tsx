import { useEffect, useState, type ReactNode } from 'react';
import { Important } from '../ui/common';
import { I } from '../ui/icons';
import { installApp, useCanInstall } from '../state/install';

/**
 * Policy pages (Terms, Privacy, Refunds, Contact) and the downloads page.
 * Business details come from the owner's published settings (site.json, config.biz),
 * the same file the classic site uses, so filling them in once covers both.
 */
export type LegalId = 'terms' | 'privacy' | 'refunds' | 'contact' | 'get';
export const LEGAL_PAGES: { id: LegalId; label: string }[] = [
  { id: 'terms', label: 'Terms' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'refunds', label: 'Refunds' },
  { id: 'contact', label: 'Contact' },
  { id: 'get', label: 'Download' },
];
const UPDATED = 'December 21, 2026';
const DEFAULT_REPO = 'nanduvelkur-arch/vibling';

interface Biz { name: string; email: string; place: string; portal: string; repo: string }
const EMPTY: Biz = { name: 'Vibling', email: '', place: '', portal: '', repo: DEFAULT_REPO };

function useBiz(): Biz {
  const [biz, setBiz] = useState<Biz>(EMPTY);
  useEffect(() => {
    let live = true;
    fetch('site.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => {
      const c = j?.config ?? {}, b = c.biz ?? {};
      const s = (v: unknown, re?: RegExp) => (typeof v === 'string' && (!re || re.test(v)) ? v.trim() : '');
      if (live) setBiz({
        name: s(b.name) || EMPTY.name,
        email: s(b.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/),
        place: s(b.place),
        portal: s(b.portal, /^https:\/\//),
        repo: s(c.repo, /^[\w.-]+\/[\w.-]+$/) || DEFAULT_REPO,
      });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return biz;
}

const ext = (href: string, text: ReactNode) => <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;

export function LegalPage({ id }: { id: LegalId }) {
  const biz = useBiz();
  const mail = biz.email ? <a href={`mailto:${biz.email}`}>{biz.email}</a> : null;
  const reach = mail ? <>email {mail}</> : <>reply to your payment receipt email</>;
  const portal = biz.portal ? ext(biz.portal, 'manage your plan') : <>use the “Manage subscription” link in your payment receipt email</>;
  const date = <p className="legal-date">Last updated {UPDATED}</p>;

  const pages: Record<LegalId, { title: string; lede: string; body: ReactNode }> = {
    terms: {
      title: 'Terms of use', lede: 'The rules for using Vibling, in plain words.', body: <>
        {date}
        <p>These terms are an agreement between you and {biz.name} (“we”, “us”) about using Vibling: this website, its installed versions, and the Windows and Mac apps. By using Vibling you agree to them. If you don’t agree, please don’t use it.</p>
        <h2>1. Who can use Vibling</h2>
        <p>You need to be at least 13. If you’re under 18, use Vibling with a parent or guardian’s permission. Paid plans must be bought by an adult who can use the payment method.</p>
        <h2>2. Free use</h2>
        <p>Tracking your trials, subscriptions and bills, the calendar and calendar export are free.</p>
        <h2>3. Paid plans and billing</h2>
        <ul>
          <li>If you buy a paid plan, the price and what it includes are shown before you pay. Payments are handled by Stripe. We never see or store your full card number.</li>
          <li>Plans are charged at the start of each month of service and <b>renew automatically every month until you cancel</b>. Tax is added where the law requires it.</li>
          <li>If we change a price, we’ll tell you at least 30 days before your first payment at the new price. You can cancel before then.</li>
          <li>If a payment fails, Stripe will try again. If it keeps failing, your plan may end.</li>
        </ul>
        <h2>4. Cancelling</h2>
        <p>You can cancel any time: {portal}. After you cancel you won’t be charged again, and your plan stays active until the end of the month you’ve already paid for. Your list is never deleted when a plan ends. Refunds are covered in the <a href="#/refunds">Refund policy</a>.</p>
        <h2>5. Your list and backups</h2>
        <p>Your list is saved on your own device, not on our servers. See the <a href="#/privacy">Privacy policy</a>. If you clear your browser’s data or lose the device, we can’t get the list back, so download a backup from Admin now and then.</p>
        <h2>6. Reminders and amounts</h2>
        <p>Vibling helps you remember dates and add up costs. It doesn’t cancel anything for you, and reminders depend on your device, browser and calendar settings, so they can be late or missed. Always check the real end date and price with the company you’re paying. Totals are estimates to help you plan, not financial, tax or legal advice.</p>
        <h2>7. Fair use</h2>
        <p>Don’t try to break, overload or get around Vibling’s limits or plans, don’t use it to harm anyone, and don’t resell it.</p>
        <h2>8. No guarantees, and limits on our responsibility</h2>
        <p>We work hard to keep Vibling running and accurate, but it’s provided “as is”, without promises that it will always be available or free of mistakes. As far as the law allows, we aren’t responsible for indirect losses, such as a charge you meant to cancel, and our total responsibility to you is limited to what you paid us in the 12 months before the problem. Nothing here takes away rights you have under the law where you live.</p>
        <h2>9. Changes to these terms</h2>
        <p>We may update these terms. We’ll change the date at the top, and if a change affects paid plans, we’ll tell you before it applies. Using Vibling after a change means you accept the new terms.</p>
        {biz.place && <><h2>10. Governing law</h2><p>These terms are governed by the laws of {biz.place}.</p></>}
        <h2>{biz.place ? 11 : 10}. Questions</h2>
        <p>See <a href="#/contact">Contact</a>.</p>
      </>,
    },
    privacy: {
      title: 'Privacy policy', lede: 'What Vibling knows about you, and where it goes.', body: <>
        {date}
        <p>Short version: <b>your list stays on your device</b>, unless you choose to link a calendar. There are no accounts, we don’t sell data, and there are no ads, trackers or analytics.</p>
        <h2>What stays on your device</h2>
        <ul>
          <li>Your trials, subscriptions and bills, with their prices, dates, links and notes</li>
          <li>Your Cash flow numbers: income, other money in and out, loans and savings goals</li>
          <li>The name you type in Admin, and your settings such as theme and reminder days</li>
        </ul>
        <p>These are saved in your browser’s storage on this device (or in the desktop app), and sent nowhere unless you link a calendar (below). Backups and calendar files are files you download yourself. You can delete items at any time, or clear everything in Admin.</p>
        <h2>Linked calendars</h2>
        <p>If you turn on <b>Link to my calendar</b>, a copy of your active trials, subscriptions and bills (names, amounts, dates, reminders, links and notes) is stored on our server so your calendar app (Apple Calendar, Google Calendar, Outlook) can fetch it from a private link. Anyone who has that link can see those events, so keep it private. Your Cash flow numbers are never sent. The copy is replaced each time your list changes, and deleted when you turn the link off, or about 13 months after it was last updated. Your calendar provider keeps its own copy under its privacy policy.</p>
        <p><b>Forum.</b> What you post in the Forum (the title, text and the name you choose, if any) is public: anyone can read it. It is stored on our server, with a one-way code that lets you delete it later from the same device, and a count of recent posts from your network address to stop spam (kept for at most a day). Posts stay until you or the site owner delete them. Don’t post card numbers, passwords or other private details.</p>
        <h2>Cookies</h2>
        <p>Vibling doesn’t set cookies. It uses your browser’s local storage only to keep your list and settings.</p>
        <h2>Notifications</h2>
        <p>If you turn on browser notifications, your browser shows them on this device. Nothing is sent to us.</p>
        <h2>Services Vibling uses</h2>
        <ul>
          <li><b>Hosting.</b> The website is hosted on GitHub Pages and Vercel, and the app downloads on GitHub. Like any website host, they may log your IP address and browser details. See the {ext('https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub privacy statement')} and the {ext('https://vercel.com/legal/privacy-policy', 'Vercel privacy policy')}.</li>
          <li><b>Calendar links.</b> If you link a calendar, the copy described above is stored with {ext('https://upstash.com', 'Upstash')}, a database service, through Vercel, in the same way as the website hosting.</li>
          <li><b>Payments.</b> If you buy a plan, Stripe collects your payment details and email. We can see your name, email, plan, payment history and the last 4 digits of your card in our Stripe account, and we use them only to run your plan, send receipts and help you. See the {ext('https://stripe.com/privacy', 'Stripe privacy policy')}.</li>
          <li><b>Links you open.</b> Links to a service’s website or cancel page open that website, which has its own privacy policy.</li>
        </ul>
        <h2>Children</h2>
        <p>Vibling isn’t meant for children under 13, and we don’t knowingly collect information from them.</p>
        <h2>Your rights</h2>
        <p>You control the data on your device. For information we hold through Stripe, you can ask to see, correct or delete it, as far as the law and our record-keeping duties allow. Just {reach}.</p>
        <h2>Changes</h2>
        <p>If this policy changes, we’ll update the date at the top.</p>
      </>,
    },
    refunds: {
      title: 'Refund policy', lede: 'Cancelling, and when you get money back.', body: <>
        {date}
        <h2>Cancel any time</h2>
        <p>To cancel, {portal}. You won’t be charged again, and your plan stays active until the end of the month you’ve paid for.</p>
        <h2>When we refund</h2>
        <ul>
          <li><b>Changed your mind:</b> ask within <b>14 days</b> of your first payment on a plan and we’ll refund that payment in full.</li>
          <li><b>Charged by mistake:</b> for example a double charge, or a charge after you cancelled. We refund that charge in full. Please ask within 60 days.</li>
          <li>Otherwise, payments for a month that has already started aren’t refunded, but you keep your plan until that month ends.</li>
        </ul>
        <h2>How to ask</h2>
        <p>Please {reach} with the email you paid with and the date of the charge. Refunds go back to your original payment method and usually show up within 5 to 10 business days.</p>
      </>,
    },
    contact: {
      title: 'Contact', lede: 'How to reach the people behind Vibling.', body: <>
        <div className="legal-cards">
          <section className="card"><div className="card-body">
            <h2>Email</h2>
            {mail ? <><p>{mail}</p><p className="muted">For billing, refunds or anything private. We try to reply within a few days.</p></>
              : <p>For billing or refunds, reply to your payment receipt email.</p>}
          </div></section>
          <section className="card"><div className="card-body">
            <h2>Questions and problems</h2>
            <p>Most answers are in <a href="#/help">Help</a>. You can also {ext(`https://github.com/${biz.repo}/issues`, 'post a question or report a problem')} (posts there are public).</p>
          </div></section>
          <section className="card"><div className="card-body">
            <h2>Your plan</h2>
            <p>To change or cancel, {portal}.</p>
          </div></section>
        </div>
        <p className="legal-date">{biz.name}{biz.place ? ` · ${biz.place}` : ''}</p>
      </>,
    },
    get: {
      title: 'Download Vibling', lede: 'Free to download. It also works in any browser without installing.', body: <GetApp repo={biz.repo} />,
    },
  };
  const p = pages[id];
  useEffect(() => { document.title = `${p.title} · Vibling`; }, [p.title]);
  return (
    <div className="legal">
      {id !== 'get' && <nav className="legal-nav seg" aria-label="Policies">
        {LEGAL_PAGES.filter(l => l.id !== 'get').map(l => <a key={l.id} href={`#/${l.id}`} aria-current={l.id === id ? 'page' : undefined}>{l.label}</a>)}
      </nav>}
      <div className="page-head"><div><h1>{p.title}</h1><p className="sub">{p.lede}</p></div></div>
      {id === 'get' ? p.body : <article className="card"><div className="card-body prose legal-doc">{p.body}</div></article>}
    </div>
  );
}

type OS = 'mac' | 'windows' | 'ios' | 'android' | 'chrome';

/** Best guess at the visitor's device, to put the right download first. */
function detectOS(): OS | null {
  const ua = navigator.userAgent;
  const plat = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(plat) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Mac/.test(plat) || /Mac OS X/.test(ua)) return 'mac';
  if (/Win/.test(plat) || /Windows/.test(ua)) return 'windows';
  if (/CrOS|Linux/.test(ua)) return 'chrome'; // Chromebook or Linux: install from the browser
  return null;
}


function GetApp({ repo }: { repo: string }) {
  const base = `https://github.com/${repo}/releases/latest`;
  const os = detectOS();
  const canInstall = useCanInstall();
  const plats: { id: OS; name: string; file?: string; href?: string; size?: string; steps: ReactNode; note: ReactNode }[] = [
    {
      id: 'mac', name: 'Mac', file: 'Vibling.dmg', href: `${base}/download/Vibling.dmg`, size: 'about 170 MB',
      steps: <ol className="dl-steps">
        <li>Click <b>Download for Mac</b>.</li>
        <li>Open <b>Vibling.dmg</b> from your Downloads and drag <b>Vibling</b> into <b>Applications</b>.</li>
        <li>Open Vibling from Applications.</li>
      </ol>,
      note: <Important>
        <p>The first time, your Mac says <b>“Vibling Not Opened”</b> because it can’t check the app yet. That’s expected. To open it:</p>
        <ol className="dl-steps">
          <li>Click <b>Done</b>.</li>
          <li>Open <b>System Settings</b>, then <b>Privacy &amp; Security</b>.</li>
          <li>Scroll down and click <b>Open Anyway</b> next to Vibling, then enter your Mac password.</li>
        </ol>
        <p>You only do this once. If your Mac asks to install Rosetta, click <b>Install</b>.</p>
      </Important>,
    },
    {
      id: 'windows', name: 'Windows 10 and 11', file: 'Vibling-Setup.exe', href: `${base}/download/Vibling-Setup.exe`, size: 'about 80 MB',
      steps: <ol className="dl-steps">
        <li>Click <b>Download for Windows</b>.</li>
        <li>Open <b>Vibling-Setup.exe</b> from your Downloads.</li>
        <li>Vibling installs and opens. Later, find it in the <b>Start</b> menu.</li>
      </ol>,
      note: <Important>
        <p>If Windows shows <b>“Windows protected your PC”</b>, click <b>More info</b>, then <b>Run anyway</b>. If your browser says the file isn’t commonly downloaded, choose <b>Keep</b>.</p>
      </Important>,
    },
    {
      id: 'ios', name: 'iPhone and iPad',
      steps: <ol className="dl-steps">
        <li>Open this website in <b>Safari</b>.</li>
        <li>Tap the <b>Share</b> button <I.Share width={15} height={15} style={{ verticalAlign: -2 }} /> (at the bottom on iPhone, at the top on iPad). If you don’t see it, tap <b>⋯</b> first.</li>
        <li>Scroll down, tap <b>Add to Home Screen</b>, keep <b>Open as Web App</b> on, then tap <b>Add</b>.</li>
        <li>Open <b>Vibling</b> from your Home Screen. It runs full screen, like any app, and works offline.</li>
      </ol>,
      note: <Important>
        <p><b>Your list doesn’t move into the app by itself</b>: the Home Screen app keeps its own storage, separate from Safari. If you already added things in Safari, go to <b>Settings</b> there and tap <b>Copy my list</b>, then open the app and tap <b>Paste my list</b>.</p>
        <p>For reminders, open the app from your Home Screen, then turn on <b>Browser notifications</b> in Customize (iOS and iPadOS 16.4 or later).</p>
      </Important>,
    },
    {
      id: 'chrome', name: 'Chrome or Edge (any computer)',
      steps: <ol className="dl-steps">
        <li>Open this website in <b>Chrome</b> (or Microsoft Edge).</li>
        <li>Click the <b>install icon</b> <I.Download width={15} height={15} style={{ verticalAlign: -2 }} /> at the right end of the address bar. Or open the <b>⋮</b> menu, then <b>Cast, save, and share</b>, then <b>Install page as app</b> (in Edge: <b>⋯</b>, then <b>Apps</b>, then <b>Install this site as an app</b>).</li>
        <li>Click <b>Install</b>. Vibling opens in its own window and appears with your other apps (Start menu, Dock, Launchpad or the Chrome apps page).</li>
      </ol>,
      note: <Important><p>The installed app shares your list with Chrome on this computer, so nothing needs moving. To remove it, open Vibling, then the <b>⋮</b> menu in its window, then <b>Uninstall</b>.</p></Important>,
    },
    {
      id: 'android', name: 'Android',
      steps: <ol className="dl-steps">
        <li>Open this website in <b>Chrome</b>.</li>
        <li>Tap the <b>⋮</b> menu.</li>
        <li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li>
      </ol>,
      note: <Important><p>Add Vibling from the <b>⋮</b> menu while you’re on this website. There’s nothing to download from a store.</p></Important>,
    },
  ];
  const mine = plats.find(p => p.id === os);
  // In-page jumps without touching the address (the part after # is the page route).
  const jump = (id: OS) => document.getElementById(`get-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const others = plats.filter(p => p !== mine);
  return (
    <div className="get">
      <section className="card get-hero"><div className="card-body">
        <span className="brand-mark get-mark"><I.Logo /></span>
        {mine ? <>
          <h2>{mine.href ? `Vibling for ${mine.name}` : mine.id === 'chrome' ? 'Install Vibling from Chrome' : 'Add Vibling to your Home Screen'}</h2>
          {mine.href
            ? <a className="btn btn-primary btn-xl" href={mine.href}><I.Download />Download for {mine.id === 'mac' ? 'Mac' : 'Windows'}</a>
            : canInstall && mine.id !== 'ios' ? <button type="button" className="btn btn-primary btn-xl" onClick={() => void installApp()}><I.Download />Install Vibling</button>
            : <button type="button" className="btn btn-primary btn-xl" onClick={() => jump(mine.id)}>See the steps</button>}
          {mine.file && <p className="muted small">{mine.file} · {mine.size} · free · latest version</p>}
        </> : <h2>Choose your device</h2>}
        <div className="get-others">
          {plats.filter(p => p.href && p !== mine).map(p => <a key={p.id} className="btn" href={p.href}><I.Download />Download for {p.id === 'mac' ? 'Mac' : 'Windows'}</a>)}
          {plats.filter(p => !p.href && p !== mine).map(p => <button type="button" key={p.id} className="btn" onClick={() => jump(p.id)}>{p.name}</button>)}
        </div>
        {canInstall && mine?.href && <p className="get-chrome"><button type="button" className="btn" onClick={() => void installApp()}><I.Download />Install from this browser instead</button></p>}
        <p className="muted small">Or keep using it right here in your browser: nothing to install.</p>
      </div></section>

      <div className="get-grid">
        {[...(mine ? [mine] : []), ...others].map(p => (
          <section key={p.id} id={`get-${p.id}`} className={`card get-card${p === mine ? ' mine' : ''}`}><div className="card-body stack">
            <div className="get-card-head"><h2>{p.name}</h2>{p === mine && <span className="badge">Your device</span>}</div>
            {p.steps}
            {p.note}
            {p.href && <div className="acts"><a className={`btn${p === mine ? ' btn-primary' : ''}`} href={p.href}><I.Download />Download {p.file}</a></div>}
          </div></section>
        ))}
      </div>

      <section className="card"><div className="card-body prose">
        <h2>Updating</h2>
        <p>Download again and install over the old version. Your payments and settings stay. {ext(base, 'What’s new and all versions')}.</p>
      </div></section>
    </div>
  );
}
