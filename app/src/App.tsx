import { useEffect, useState, type ReactNode } from 'react';
import { AboutPage } from './pages/About';
import { AdminPage } from './pages/Admin';
import { CalendarPage } from './pages/CalendarPage';
import { CashFlowPage } from './pages/CashFlow';
import { ForumPage } from './pages/Forum';
import { HelpPage } from './pages/Help';
import { LEGAL_PAGES, LegalPage, type LegalId } from './pages/Legal';
import { PaymentsPage } from './pages/Payments';
import { useCalendarAutoSync } from './state/calendarLink';
import { useOwner } from './state/owner';
import { isStandalone } from './state/device';
/** Opened as an installed app (Home Screen, Android app, Chrome app): no Download button. */
const INSTALLED = isStandalone();
import { InstallHint } from './ui/InstallHint';
import { AnnouncementBar } from './ui/Announcements';
import { Celebration } from './ui/Celebration';
import { FeedbackDialog } from './ui/Feedback';
import { ReceivePage } from './ui/Transfer';
import { StoreProvider, useReminderNotifications, useStore } from './state/store';
import { UiProvider, useUi } from './state/ui';
import { Menu, Toasts } from './ui/common';
import { I } from './ui/icons';
import { ItemDrawer } from './ui/ItemDrawer';
import { BreakdownDialog, CustomizeDrawer, ExportDialog } from './ui/Panels';

type Route = 'payments' | 'calendar' | 'cashflow' | 'forum' | 'about' | 'help' | 'admin' | 'receive' | LegalId;
/** The core workflows get the top bar. Help, Forum and About live in the "?" menu and the footer; Settings is the gear. */
const ROUTES: { id: Route; label: string; short: string; icon: ReactNode }[] = [
  { id: 'payments', label: 'Payments', short: 'Payments', icon: <I.List /> },
  { id: 'calendar', label: 'Calendar', short: 'Calendar', icon: <I.Calendar /> },
  { id: 'cashflow', label: 'Cash flow', short: 'Cash flow', icon: <I.Chart /> },
];
/** Phones: the three core pages plus Settings in the bottom tab bar. */
const TABS: typeof ROUTES = [...ROUTES, { id: 'admin', label: 'Settings', short: 'Settings', icon: <I.Gear /> }];
/** Only the site owner sees Admin; everyone else sees the same page as Settings (their own data and preferences). */
const navLabel = (r: (typeof ROUTES)[number], owner: boolean) => (r.id === 'admin' && owner ? { ...r, label: 'Admin', short: 'Admin', icon: <I.Shield /> } : r);
/** Pages reached from the top bar's buttons rather than its tabs. */
const OTHER_PAGES: Route[] = ['help', 'about', 'forum', 'admin', 'receive'];
/** The desktop app doesn't need a Download button. */
const IN_DESKTOP_APP = /Electron/.test(navigator.userAgent);
const TITLES: Record<Route, string> = { payments: 'My payments', calendar: 'Calendar', cashflow: 'Cash flow', forum: 'Forum', about: 'About', help: 'Help', admin: 'Settings', receive: 'Receive a list', terms: 'Terms of use', privacy: 'Privacy policy', refunds: 'Refund policy', contact: 'Contact', get: 'Download' };
const isLegal = (r: string): r is LegalId => LEGAL_PAGES.some(l => l.id === r);

/** Hash routing (#/calendar) so the app works from any static host, GitHub Pages included. */
function useRoute(): Route {
  const read = (): Route => {
    const raw = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
    const h = (raw === 'settings' ? 'admin' : raw) as Route;
    return ROUTES.some(r => r.id === h) || OTHER_PAGES.includes(h) || isLegal(h) ? h : 'payments';
  };
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { document.title = `${TITLES[route]} · Vibling`; }, [route]);
  return route;
}

/** Global keys: N = add, G then P/C/F/H/A/B = go to a page. Ignored while typing or when a panel is open. */
function useShortcuts() {
  const { overlay, open } = useUi();
  useEffect(() => {
    let g = 0;
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || overlay.kind !== 'none') return;
      const k = e.key.toLowerCase();
      if (Date.now() - g < 1200) {
        const to = ({ p: 'payments', c: 'calendar', f: 'cashflow', h: 'help', a: 'admin', s: 'admin', b: 'about', d: 'get', o: 'forum' } as Record<string, Route>)[k];
        g = 0;
        if (to) { e.preventDefault(); location.hash = `#/${to}`; }
        return;
      }
      if (k === 'g') { g = Date.now(); return; }
      if (k === 'n') { e.preventDefault(); open({ kind: 'item', id: null }); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [overlay.kind, open]);
}

function ThemeButton() {
  const { data, dispatch } = useStore();
  const order = ['system', 'light', 'dark'] as const;
  const t = data.prefs.theme;
  const next = order[(order.indexOf(t) + 1) % 3]!;
  const label = { system: 'Theme: automatic', light: 'Theme: light', dark: 'Theme: dark' }[t];
  return (
    <button type="button" className="btn btn-ghost btn-icon" aria-label={`${label}. Switch to ${next}.`} title={label}
      onClick={() => dispatch({ type: 'prefs', prefs: { theme: next } })}>
      {t === 'light' ? <I.Sun /> : t === 'dark' ? <I.Moon /> : <I.Monitor />}
    </button>
  );
}

function Shell() {
  const route = useRoute();
  const { data, today } = useStore();
  const { overlay, open, close } = useUi();
  useShortcuts();
  useReminderNotifications();
  useCalendarAutoSync(data.items, today, data.prefs.reminderHour);
  const { owner } = useOwner();
  useEffect(() => { if (route === 'admin') document.title = `${owner ? 'Admin' : 'Settings'} · Vibling`; }, [route, owner]);
  const ws = data.workspace;
  const [feedback, setFeedback] = useState(false);
  const editing = overlay.kind === 'item' ? (overlay.id ? data.items.find(i => i.id === overlay.id) ?? null : null) : null;
  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-in">
          <a className="brand" href="#/payments" aria-label="Vibling home"><span className="brand-mark"><I.Logo /></span>Vibling</a>
          <nav className="nav" aria-label="Main">
            {ROUTES.map(r => <a key={r.id} href={`#/${r.id}`} aria-current={route === r.id ? 'page' : undefined}>{r.icon}{r.label}</a>)}
          </nav>
          <div className="top-right">
            {!IN_DESKTOP_APP && !INSTALLED && <a className={`btn btn-download${route === 'get' ? ' on' : ''}`} href="#/get" title="Download Vibling for Mac, Windows, iPhone, iPad or Android"><I.Download /><span className="lbl">Download</span></a>}
            <Menu label="Help, forum and about" icon={<I.Help />} className={`btn btn-ghost btn-icon${['help', 'forum', 'about'].includes(route) ? ' on' : ''}`}>{close => <>
              <a role="menuitem" href="#/help" onClick={close}><I.Help />Help and answers</a>
              <a role="menuitem" href="#/forum" onClick={close}><I.Chat />Community forum</a>
              <button role="menuitem" type="button" onClick={() => { close(); setFeedback(true); }}><I.Megaphone />Send feedback</button>
              <a role="menuitem" href="#/about" onClick={close}><I.Info />About Vibling</a>
              {!IN_DESKTOP_APP && !INSTALLED && <a role="menuitem" href="#/get" onClick={close}><I.Download />Get the apps</a>}
            </>}</Menu>
            <ThemeButton />
            <a className="btn btn-ghost btn-icon tb-settings" href="#/admin" aria-label={owner ? 'Admin and settings' : 'Settings'} title={owner ? 'Admin and settings' : 'Settings'} aria-current={route === 'admin' ? 'page' : undefined}><I.Gear /></a>
            <a className="user" href="#/admin" title="Workspace settings" aria-label={ws.displayName ? `Workspace of ${ws.displayName}` : 'Workspace settings'}>
              <span className="avatar" aria-hidden="true">{ws.displayName.trim().charAt(0).toUpperCase() || 'V'}</span>
              <span className="name">{ws.displayName || 'My workspace'}</span>
            </a>
            <button type="button" className="btn btn-primary" title="Add a trial, subscription or bill (N)" onClick={() => open({ kind: 'item', id: null })}><I.Plus />Add <span className="kbd">N</span></button>
          </div>
        </div>
      </header>
      <main id="main" className="main" tabIndex={-1}>
        <AnnouncementBar />
        {route !== 'get' && <InstallHint />}
        {route === 'payments' && <PaymentsPage />}
        {route === 'calendar' && <CalendarPage />}
        {route === 'cashflow' && <CashFlowPage />}
        {route === 'forum' && <ForumPage />}
        {route === 'about' && <AboutPage />}
        {route === 'help' && <HelpPage />}
        {route === 'receive' && <ReceivePage packed={location.hash.slice('#/receive/'.length)} />}
        {route === 'admin' && <AdminPage />}
        {isLegal(route) && <LegalPage id={route} />}
        <SiteFooter onFeedback={() => setFeedback(true)} />
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map(r => navLabel(r, owner)).map(r => <a key={r.id} href={`#/${r.id}`} aria-current={route === r.id ? 'page' : undefined}>{r.icon}{r.short}</a>)}
      </nav>

      {overlay.kind === 'item' && (overlay.id === null || editing) && <ItemDrawer key={overlay.id ?? 'new'} item={editing} initialType={overlay.type} prefill={overlay.prefill} startAsLoan={overlay.mode === 'loan'} onClose={close} />}
      {overlay.kind === 'customize' && <CustomizeDrawer onClose={close} />}
      {overlay.kind === 'export' && <ExportDialog ids={overlay.ids} onClose={close} />}
      {overlay.kind === 'breakdown' && <BreakdownDialog which={overlay.which} onClose={close} />}
      <Toasts />
      <Celebration />
      {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
    </div>
  );
}

/** Policies and downloads. The forum and the owner's site settings are still in the classic site at /classic/. */
function SiteFooter({ onFeedback }: { onFeedback: () => void }) {
  return (
    <footer className="sitefoot">
      <nav aria-label="Policies and more">
        <a href="#/about">About</a>
        <a href="#/help">Help</a>
        <a href="#/forum">Forum</a>
        <button type="button" className="linklike" onClick={onFeedback}>Send feedback</button>
        {LEGAL_PAGES.map(l => <a key={l.id} href={`#/${l.id}`}>{l.label}</a>)}
        <a href="classic/">Classic Vibling</a>
      </nav>
      <span>© {new Date().getFullYear()} Vibling</span>
    </footer>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <UiProvider>
        <Shell />
      </UiProvider>
    </StoreProvider>
  );
}
