import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Classic-only pages (forum, cash flow, owner code, setup) moved to /classic/ when this app became the main site:
// old links to them keep working. Policies and downloads (#terms, #privacy, ...) are pages of this app.
const CLASSIC = /^#\/?(forum|cashflow|money|start|code)\b/;
const toClassic = () => { if (CLASSIC.test(location.hash)) location.replace(`classic/${location.hash.replace(/^#\//, '#')}`); };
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
