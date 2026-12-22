/**
 * Shared helpers for Vibling's small server (Vercel functions). Files starting with "_" aren't served.
 * Storage is the Upstash Redis database connected to the Vercel project, reached over its REST API.
 */
const crypto = require('crypto');

function storeConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: String(url).replace(/\/+$/, ''), token: String(token) } : null;
}

async function redis(store, command, fetchImpl = fetch) {
  const r = await fetchImpl(store.url, {
    method: 'POST', headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error(`store answered ${r.status}`);
  const j = await r.json();
  if (j && j.error) throw new Error(`store error: ${j.error}`);
  return j ? j.result : null;
}

/** Several commands in one round trip. Returns their results in order. */
async function pipeline(store, commands, fetchImpl = fetch) {
  if (!commands.length) return [];
  const r = await fetchImpl(`${store.url}/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error(`store answered ${r.status}`);
  const j = await r.json();
  return (Array.isArray(j) ? j : []).map(x => (x && x.error ? null : x ? x.result : null));
}

function cors(res, methods) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Owner-Token');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req, max = 64 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return JSON.parse(req.body);
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8'));
    return req.body;
  }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

function clientIp(req) {
  const h = req.headers || {};
  return String(h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'unknown').trim().slice(0, 64);
}

/** Counts a hit for `key` in a window; true while under `max`. */
async function underLimit(store, key, max, windowSeconds, fetchImpl) {
  const [n] = await pipeline(store, [['INCR', key], ['EXPIRE', key, String(windowSeconds), 'NX']], fetchImpl);
  return Number(n) <= max;
}

const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function sameHex(a, b) {
  const x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ---- site owner ---- */
// The owner passcode's hash lives in the published site settings (web/site.json), the same one the classic site uses:
// sha256("vibling-owner:" + passcode). OWNER_HASH in the project's environment variables overrides it.
function ownerHash(env = process.env) {
  if (/^[0-9a-f]{64}$/.test(env.OWNER_HASH || '')) return env.OWNER_HASH;
  try { const h = require('../web/site.json').config.ownerHash; return /^[0-9a-f]{64}$/.test(h || '') ? h : ''; } catch { return ''; }
}
const passcodeHash = code => sha256('vibling-owner:' + String(code).trim());
function ownerSecret(env = process.env) { return env.OWNER_SECRET || env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || ''; }
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A signed owner token, valid for 30 days. Tied to the current passcode: changing it signs everyone out. */
function makeOwnerToken(env = process.env, now = Date.now()) {
  const exp = String(now + 30 * 86400 * 1000);
  const mac = crypto.createHmac('sha256', ownerSecret(env) + ':' + ownerHash(env)).update('owner:' + exp).digest();
  return `${exp}.${b64u(mac)}`;
}
function isOwner(req, env = process.env, now = Date.now()) {
  const t = String((req.headers && req.headers['x-owner-token']) || '');
  const m = /^(\d{13})\.([\w-]{43})$/.exec(t);
  if (!m || !ownerSecret(env) || !ownerHash(env) || Number(m[1]) < now) return false;
  const want = b64u(crypto.createHmac('sha256', ownerSecret(env) + ':' + ownerHash(env)).update('owner:' + m[1]).digest());
  return want.length === m[2].length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(m[2]));
}

module.exports = { storeConfig, redis, pipeline, cors, send, readJson, clientIp, underLimit, sha256, sameHex, ownerHash, passcodeHash, makeOwnerToken, isOwner };
