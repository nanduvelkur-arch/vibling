import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Links to the classic site's pages (policies, downloads, forum, cash flow, owner code) keep working:
// they moved to /classic/ when this app became the main site. Stripe and old bookmarks point at them.
const CLASSIC = /^#\/?(terms|privacy|refunds|contact|get|forum|cashflow|money|start|code)\b/;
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
