import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { isStandalone, keepStorage } from './state/device';
import { listenForInstall } from './state/install';

// Home Screen app (iPhone, iPad, Android) and desktop app: let CSS adjust spacing for the status bar and home indicator.
if (isStandalone()) document.documentElement.dataset.standalone = '';
keepStorage();
listenForInstall(); // Chrome's install offer can come before React has started

// Classic-only pages (owner code, setup) moved to /classic/ when this app became the main site:
// old links to them keep working. Policies and downloads (#terms, #privacy, ...) are pages of this app.
const CLASSIC = /^#\/?(start|code)\b/;
const toClassic = () => {
  // The classic site called Cash flow "money": old links open the Cash flow page here.
  if (/^#\/?money\b/.test(location.hash)) history.replaceState(null, '', '#/cashflow');
  else if (CLASSIC.test(location.hash)) location.replace(`classic/${location.hash.replace(/^#\//, '#')}`);
};
toClassic();
addEventListener('hashchange', toClassic);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline support and "Add to Home Screen" on phones and iPads (production builds only).
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
