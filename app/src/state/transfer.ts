/**
 * Moving a list between devices and browsers without an account or a server.
 *
 * Three ways, one format:
 *  - Copy / Paste: the clipboard text "VIBLING-LIST-1:…" (works between Safari and the Home Screen app on the same
 *    iPhone, which keep separate storage).
 *  - QR code: a link to https://vibling.vercel.app/#/receive/<packed list>. Any phone camera opens it; the list sits
 *    after the "#", which browsers never send to a server. Inside the iPhone Home Screen app, "Scan QR code" reads
 *    the same code with the camera, so the list lands in the app and not in Safari.
 *  - A backup file (JSON or CSV), unchanged.
 *
 * Packed list: "z" + base64url(deflate(JSON)) where the browser can compress, else "j" + base64url(JSON).
 * Sample items and page settings are left out: only the person's own items, Cash flow numbers and name travel.
 */
import type { AppData } from '../domain/types';
import { readTransfer } from './device';

export const SITE = 'https://vibling.vercel.app';
export const RECEIVE = '#/receive/';

type Moving = Pick<AppData, 'items' | 'money' | 'workspace' | 'profile' | 'categories' | 'rules'>;
const portable = (d: AppData): Moving => ({ items: d.items.filter(i => !i.sample), money: d.money, workspace: d.workspace, profile: d.profile, categories: d.categories, rules: d.rules });

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const canCompress = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export async function packList(data: AppData): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(portable(data)));
  if (canCompress()) {
    try { return 'z' + b64url(await pipe(json, new CompressionStream('deflate-raw'))); } catch { /* fall back to plain */ }
  }
  return 'j' + b64url(json);
}

export async function unpackList(packed: string): Promise<Partial<AppData> | null> {
  const p = packed.trim();
  if (p.length < 2 || p.length > 200_000 || !/^[zj][\w-]+$/.test(p)) return null;
  try {
    let bytes: Uint8Array = fromB64url(p.slice(1));
    if (p[0] === 'z') {
      if (!canCompress()) return null;
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
    const j = JSON.parse(new TextDecoder().decode(bytes));
    return j && typeof j === 'object' && Array.isArray(j.items) ? j : null;
  } catch { return null; }
}

export const receiveLink = (packed: string) => `${SITE}/${RECEIVE}${packed}`;

/** Anything a person might paste or scan: the clipboard format, a receive link, or a bare packed list. */
export async function readAnyTransfer(text: string): Promise<Partial<AppData> | null> {
  const t = (text || '').trim();
  if (!t) return null;
  const old = readTransfer(t);
  if (old) return old;
  const i = t.indexOf(RECEIVE);
  return unpackList(i >= 0 ? t.slice(i + RECEIVE.length) : t);
}
