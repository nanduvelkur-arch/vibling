/**
 * iPhone and iPad: Vibling works as a Home Screen app (a web app that opens full screen, without Safari's bars).
 * Two things matter there: a Home Screen app keeps its own storage, separate from Safari, so a list made in Safari
 * has to be moved over once; and notifications only work in the Home Screen app (iOS and iPadOS 16.4 or later),
 * shown through the service worker.
 */
import type { AppData } from '../domain/types';

export const isIOS = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isIPad = (): boolean => /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isStandalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Ask the browser to keep our storage. Home Screen apps on iPhone and iPad are kept; this helps elsewhere too. */
export function keepStorage() {
  try { void navigator.storage?.persist?.(); } catch { /* not supported */ }
}

/** Show a notification the way each platform allows: through the service worker where it's ready (needed on
 *  iPhone, iPad and Android), otherwise directly. */
export async function notify(title: string, options: NotificationOptions) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, { icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', ...options }); return; }
  } catch { /* fall through */ }
  try { new Notification(title, options); } catch { /* not allowed here */ }
}

/* ---- moving a list from Safari into the Home Screen app ---- */
const PREFIX = 'VIBLING-LIST-1:';

export function transferText(data: AppData): string {
  const { items, money, prefs, workspace } = data;
  const json = JSON.stringify({ items, money, prefs, workspace });
  return PREFIX + btoa(unescape(encodeURIComponent(json)));
}

export function readTransfer(text: string): Partial<AppData> | null {
  const t = text.trim();
  if (!t.startsWith(PREFIX)) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(t.slice(PREFIX.length))))); } catch { return null; }
}
