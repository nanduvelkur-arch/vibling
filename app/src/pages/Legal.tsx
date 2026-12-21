import { useEffect, useState, type ReactNode } from 'react';
import { I } from '../ui/icons';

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
  { id: 'get', label: 'Get the app' },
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
        <p>Short version: <b>your list stays on your device.</b> There are no accounts, we don’t sell data, and there are no ads, trackers or analytics.</p>
        <h2>What stays on your device</h2>
        <ul>
          <li>Your trials, subscriptions and bills, with their prices, dates, links and notes</li>
          <li>Your Cash flow numbers: income, other money in and out, loans and savings goals</li>
          <li>The name you type in Admin, and your settings such as theme and reminder days</li>
        </ul>
        <p>These are saved in your browser’s storage on this device (or in the desktop app). Backups and calendar files are files you download yourself. You can delete items at any time, or clear everything in Admin.</p>
        <h2>Cookies</h2>
        <p>Vibling doesn’t set cookies. It uses your browser’s local storage only to keep your list and settings.</p>
        <h2>Notifications</h2>
        <p>If you turn on browser notifications, your browser shows them on this device. Nothing is sent to us.</p>
        <h2>Services Vibling uses</h2>
        <ul>
          <li><b>Hosting.</b> The website is hosted on GitHub Pages and Vercel, and the app downloads on GitHub. Like any website host, they may log your IP address and browser details. See the {ext('https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub privacy statement')} and the {ext('https://vercel.com/legal/privacy-policy', 'Vercel privacy policy')}.</li>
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
      title: 'Get the app', lede: 'Vibling works in any browser. You can also install it.', body: <GetApp repo={biz.repo} />,
    },
  };
  const p = pages[id];
  useEffect(() => { document.title = `${p.title} · Vibling`; }, [p.title]);
  return (
    <div className="legal">
      <nav className="legal-nav seg" aria-label="Policies">
        {LEGAL_PAGES.map(l => <a key={l.id} href={`#/${l.id}`} aria-current={l.id === id ? 'page' : undefined}>{l.label}</a>)}
      </nav>
      <div className="page-head"><div><h1>{p.title}</h1><p className="sub">{p.lede}</p></div></div>
      <article className="card"><div className="card-body prose legal-doc">{p.body}</div></article>
    </div>
  );
}

function GetApp({ repo }: { repo: string }) {
  const base = `https://github.com/${repo}/releases/latest`;
  return (
    <>
      <div className="legal-cards">
        <section className="card"><div className="card-body stack">
          <h2>Windows 10 and 11</h2>
          <p className="muted">Download, open the installer, and Vibling opens from the Start menu.</p>
          <div className="acts"><a className="btn btn-primary" href={`${base}/download/Vibling-Setup.exe`}><I.Download />Download for Windows</a></div>
        </div></section>
        <section className="card"><div className="card-body stack">
          <h2>Mac</h2>
          <p className="muted">Open the download and drag Vibling to Applications. The first time, if your Mac says it can’t check the app, open System Settings, then Privacy & Security, and choose Open Anyway.</p>
          <div className="acts"><a className="btn btn-primary" href={`${base}/download/Vibling.dmg`}><I.Download />Download for Mac</a></div>
        </div></section>
        <section className="card"><div className="card-body stack">
          <h2>iPhone and iPad</h2>
          <p className="muted">Open this site in Safari, tap Share, then Add to Home Screen.</p>
        </div></section>
        <section className="card"><div className="card-body stack">
          <h2>Android, Chrome and Edge</h2>
          <p className="muted">Open the browser menu and choose Install app or Add to Home screen.</p>
        </div></section>
      </div>
      <p className="muted">All versions: {ext(base, 'release notes and downloads')}.</p>
    </>
  );
}
