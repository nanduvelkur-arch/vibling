import { useEffect, useSyncExternalStore } from 'react';
import { apiHost } from './api';
import { ownerToken } from './owner';

/** Announcements the site owner posts. Everyone sees them as a bar at the top; each person can close one. */
export interface Announcement { id: string; text: string; link: string; tone: 'info' | 'good' | 'warn'; at: number; until: number }
interface State { items: Announcement[]; setUp: boolean | null; dismissed: string[] }

const DISMISSED = 'vibling.announce.closed';
const readDismissed = (): string[] => { try { const v = JSON.parse(localStorage.getItem(DISMISSED) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
let state: State = { items: [], setUp: null, dismissed: readDismissed() };
const subs = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach(f => f()); };

let last = 0;
export async function refreshAnnouncements(fresh = false) {
  last = Date.now();
  try {
    const r = await fetch(`${apiHost()}/api/announce${fresh ? `?fresh=${Date.now()}` : ''}`, { cache: fresh ? 'no-store' : 'default' });
    if (!r.ok) return;
    const j = await r.json();
    set({ items: Array.isArray(j.items) ? j.items : [], setUp: j.setUp !== false });
  } catch { /* offline: keep what we have */ }
}

export function useAnnouncements() {
  useEffect(() => {
    if (!last) void refreshAnnouncements();
    const again = () => { if (document.visibilityState === 'visible' && Date.now() - last > 5 * 60000) void refreshAnnouncements(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state);
}

export function dismissAnnouncement(id: string) {
  const d = [...state.dismissed.filter(x => state.items.some(a => a.id === x)), id];
  try { localStorage.setItem(DISMISSED, JSON.stringify(d)); } catch { /* storage blocked */ }
  set({ dismissed: d });
}

type Result = { ok: true } | { ok: false; error: string };
async function post(body: unknown): Promise<Result> {
  const token = ownerToken();
  if (!token) return { ok: false, error: 'owner_only' };
  try {
    const r = await fetch(`${apiHost()}/api/announce`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Owner-Token': token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || 'store' };
    set({ items: j.items || [], setUp: true });
    return { ok: true };
  } catch { return { ok: false, error: 'offline' }; }
}
export const addAnnouncement = (a: { text: string; link: string; tone: Announcement['tone']; days: number }) => post({ action: 'add', ...a });
export const removeAnnouncement = (id: string) => post({ action: 'remove', id });
