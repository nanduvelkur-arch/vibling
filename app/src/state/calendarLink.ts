import { useEffect, useSyncExternalStore } from 'react';
import { buildIcs } from '../domain/ics';
import type { PaymentItem, PlainDate } from '../domain/types';

/**
 * "Link to my calendar": a live calendar feed that Apple Calendar, Google Calendar and Outlook subscribe to.
 *
 * The list still lives on this device. While a link is on, the app uploads its calendar file to the feed
 * server (api/cal.js on the Vercel site) whenever the list changes, and calendar apps fetch it from there.
 * The feed id is the private link; the key, which only this device keeps, is what allows changing or
 * deleting it. Both are stored under their own localStorage key, so backups and exports never include them.
 */

export interface CalendarLink { id: string; key: string; host: string; createdAt: string; syncedAt?: string; sig?: string }
export type SyncState = { status: 'off' } | { status: 'syncing' | 'ok'; link: CalendarLink } | { status: 'error'; link: CalendarLink | null; message: string };

const STORAGE = 'vibling.calendarLink.v1';
/** Where the feed lives. The Vercel site serves it for every copy of the app (GitHub Pages, desktop, phones). */
export const DEFAULT_FEED_HOST = 'https://vibling.vercel.app';

function feedHost(): string {
  return /(^|\.)vibling\.vercel\.app$/.test(location.hostname) ? location.origin : DEFAULT_FEED_HOST;
}

function randomToken(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function readLink(): CalendarLink | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE) || 'null');
    if (v && /^[\w-]{22,64}$/.test(v.id) && /^[\w-]{32,128}$/.test(v.key) && /^https:\/\/[^/]+$/.test(v.host)) return v as CalendarLink;
  } catch { /* nothing saved */ }
  return null;
}
function writeLink(l: CalendarLink | null) {
  try { if (l) localStorage.setItem(STORAGE, JSON.stringify(l)); else localStorage.removeItem(STORAGE); } catch { /* storage blocked */ }
}

let state: SyncState = (() => { const l = readLink(); return l ? { status: 'ok', link: l } : { status: 'off' }; })();
const subs = new Set<() => void>();
function set(s: SyncState) { state = s; subs.forEach(f => f()); }
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };

export function useCalendarLink(): SyncState { return useSyncExternalStore(subscribe, () => state); }

export const feedUrl = (l: CalendarLink) => `${l.host}/cal/${l.id}.ics`;
export const webcalUrl = (l: CalendarLink) => feedUrl(l).replace(/^https:/, 'webcal:');
export const googleSubscribeUrl = (l: CalendarLink) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(l))}`;
export const outlookSubscribeUrl = (l: CalendarLink) => `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feedUrl(l))}&name=${encodeURIComponent('Vibling payments')}`;

/** The calendar this device would publish now, and a signature that ignores the timestamp. */
function feedFor(items: PaymentItem[], today: PlainDate, hour: number) {
  const active = items.filter(i => i.status === 'active');
  return { ics: buildIcs(active, today, hour, new Date(), { feed: true }), sig: buildIcs(active, today, hour, new Date(0), { feed: true }) };
}

function explain(status: number | null): string {
  if (status === 503) return 'Calendar linking isn’t available on this website yet. For now, use “Download a file” above.';
  if (status === 403) return 'This link belongs to another device or was replaced. Turn linking off and on again.';
  if (status === 400) return 'Your calendar couldn’t be uploaded. It may be too large.';
  if (status === null) return 'Couldn’t reach the calendar server. Check your connection; Vibling will try again.';
  return 'The calendar server had a problem. Vibling will try again in a few minutes.';
}

async function upload(l: CalendarLink, ics: string): Promise<{ ok: true; at: string } | { ok: false; status: number | null }> {
  try {
    const r = await fetch(`${l.host}/api/cal?id=${encodeURIComponent(l.id)}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${l.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ics }),
    });
    if (!r.ok) return { ok: false, status: r.status };
    const j = await r.json().catch(() => ({}));
    return { ok: true, at: typeof j.at === 'string' ? j.at : new Date().toISOString() };
  } catch { return { ok: false, status: null }; }
}

/** Turn linking on: claim a new private link with the current list. Nothing is saved unless the upload works. */
export async function startLink(items: PaymentItem[], today: PlainDate, hour: number): Promise<boolean> {
  const l: CalendarLink = { id: randomToken(16), key: randomToken(32), host: feedHost(), createdAt: new Date().toISOString() };
  set({ status: 'syncing', link: l });
  const f = feedFor(items, today, hour);
  const r = await upload(l, f.ics);
  if (!r.ok) { set({ status: 'error', link: null, message: explain(r.status) }); return false; }
  const saved = { ...l, syncedAt: r.at, sig: f.sig };
  writeLink(saved); set({ status: 'ok', link: saved });
  return true;
}

/** Turn linking off: delete the server copy (calendars then show nothing new) and forget the link here. */
export async function stopLink(): Promise<boolean> {
  const l = readLink();
  if (l) {
    try {
      const r = await fetch(`${l.host}/api/cal?id=${encodeURIComponent(l.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${l.key}` } });
      if (!r.ok && r.status !== 404 && r.status !== 403) { set({ status: 'error', link: l, message: explain(r.status) }); return false; }
    } catch { set({ status: 'error', link: l, message: explain(null) }); return false; }
  }
  writeLink(null); set({ status: 'off' });
  return true;
}

let busy = false;
/** Upload the list if it changed since the last upload (or force it). */
export async function syncNow(items: PaymentItem[], today: PlainDate, hour: number, force = false): Promise<void> {
  const l = readLink();
  if (!l || busy) return;
  const f = feedFor(items, today, hour);
  if (!force && f.sig === l.sig) { if (state.status !== 'ok') set({ status: 'ok', link: l }); return; }
  busy = true; set({ status: 'syncing', link: l });
  const r = await upload(l, f.ics);
  busy = false;
  if (!r.ok) { set({ status: 'error', link: l, message: explain(r.status) }); return; }
  const saved = { ...l, syncedAt: r.at, sig: f.sig };
  writeLink(saved); set({ status: 'ok', link: saved });
}

/** Mounted once: keeps a linked calendar up to date while the app is open. */
export function useCalendarAutoSync(items: PaymentItem[], today: PlainDate, hour: number) {
  const s = useCalendarLink();
  const linked = s.status !== 'off' && !!(s as { link: CalendarLink | null }).link;
  useEffect(() => {
    if (!linked) return;
    const t = setTimeout(() => { void syncNow(items, today, hour); }, 1500);
    return () => clearTimeout(t);
  }, [items, today, hour, linked]);
  // After a failure, try again every five minutes.
  useEffect(() => {
    if (s.status !== 'error' || !s.link) return;
    const t = setInterval(() => { void syncNow(items, today, hour, true); }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [s.status, items, today, hour]);
  // Another tab turned linking on or off.
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === STORAGE) { const l = readLink(); set(l ? { status: 'ok', link: l } : { status: 'off' }); } };
    addEventListener('storage', on);
    return () => removeEventListener('storage', on);
  }, []);
}
