import { useSyncExternalStore } from 'react';
import { apiHost } from './api';

/**
 * Site owner on this device. Only the person with the owner passcode is the owner: the passcode's hash is
 * published in site.json (shared with the classic site); the passcode itself is never stored or sent anywhere
 * except to the site's own server, which checks it and hands back a 30-day token for forum moderation.
 * Everyone else sees Settings instead of Admin.
 */
interface OwnerState { owner: boolean; token: string | null; exp: number }
const STORAGE = 'vibling.owner.v1';
const OFF: OwnerState = { owner: false, token: null, exp: 0 };

function read(): OwnerState {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE) || 'null');
    if (v && v.owner === true) {
      const fresh = typeof v.token === 'string' && Number(v.exp) > Date.now();
      return { owner: true, token: fresh ? v.token : null, exp: fresh ? Number(v.exp) : 0 };
    }
  } catch { /* nothing saved */ }
  return OFF;
}
let state = read();
const subs = new Set<() => void>();
function set(s: OwnerState) {
  state = s;
  try { if (s.owner) localStorage.setItem(STORAGE, JSON.stringify(s)); else localStorage.removeItem(STORAGE); } catch { /* storage blocked */ }
  subs.forEach(f => f());
}
addEventListener('storage', e => { if (e.key === STORAGE) { state = read(); subs.forEach(f => f()); } });

export function useOwner(): OwnerState {
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state);
}
export const ownerToken = () => state.token;

async function hash(code: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vibling-owner:' + code.trim()));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function publishedHash(): Promise<string> {
  try {
    const r = await fetch('site.json', { cache: 'no-cache' });
    const h = r.ok ? (await r.json())?.config?.ownerHash : '';
    return typeof h === 'string' && /^[0-9a-f]{64}$/.test(h) ? h : '';
  } catch { return ''; }
}

export type SignIn = { ok: true; server: boolean } | { ok: false; reason: 'wrong' | 'no-owner' | 'slow' };

/** Check the passcode here first; then get a moderation token from the server (if its database is connected). */
export async function signIn(passcode: string): Promise<SignIn> {
  const want = await publishedHash();
  if (!want) return { ok: false, reason: 'no-owner' };
  if ((await hash(passcode)) !== want) return { ok: false, reason: 'wrong' };
  let token: string | null = null;
  try {
    const r = await fetch(`${apiHost()}/api/owner`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }) });
    if (r.status === 429) return { ok: false, reason: 'slow' };
    if (r.ok) token = (await r.json())?.token ?? null;
  } catch { /* server unreachable: owner on this device only, no moderation */ }
  const exp = token ? Number(token.split('.')[0]) : 0;
  set({ owner: true, token, exp });
  return { ok: true, server: !!token };
}

export function signOut() { set(OFF); }
