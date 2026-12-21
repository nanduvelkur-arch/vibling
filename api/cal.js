/**
 * Live calendar feed for "Link to my calendar".
 *
 *   GET    /cal/<id>.ics          the feed calendar apps subscribe to (rewritten here by vercel.json)
 *   PUT    /api/cal?id=<id>       upload the latest calendar (JSON { ics }), Authorization: Bearer <key>
 *   DELETE /api/cal?id=<id>       stop linking: deletes the copy, same key
 *
 * The app makes a random feed id (anyone with the link can read the feed, like a private calendar link)
 * and a separate random key that only that device knows. The first upload claims the id; only the same key
 * can change or delete it. The server keeps a hash of the key, never the key itself.
 *
 * Storage is a Redis database from the Vercel Marketplace (Upstash), reached over its REST API, so this file
 * has no dependencies. Vercel adds KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_*) when the
 * database is connected to the project. Without them every request answers 503 and the app explains that
 * linking isn't switched on yet.
 */
const crypto = require('crypto');

const ID = /^[A-Za-z0-9_-]{22,64}$/;
const KEY = /^[A-Za-z0-9_-]{32,128}$/;
const MAX_BYTES = 512 * 1024;
const MAX_EVENTS = 3000;
const KEEP_SECONDS = 60 * 60 * 24 * 400; // an unused feed is removed after about 13 months

function storeConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: String(url).replace(/\/+$/, ''), token: String(token) } : null;
}

async function redis(store, command, fetchImpl = fetch) {
  const r = await fetchImpl(store.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error(`store answered ${r.status}`);
  const j = await r.json();
  if (j && j.error) throw new Error(`store error: ${j.error}`);
  return j ? j.result : null;
}

const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
function sameHash(a, b) {
  const x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex');
  return x.length === 32 && y.length === 32 && crypto.timingSafeEqual(x, y);
}

/** Accept only something shaped like the iCalendar file the app builds: no HTML, no binary, sane size. */
function validIcs(ics) {
  if (typeof ics !== 'string') return false;
  if (Buffer.byteLength(ics, 'utf8') > MAX_BYTES) return false;
  if (!ics.startsWith('BEGIN:VCALENDAR\r\n') || !ics.endsWith('END:VCALENDAR\r\n')) return false;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(ics)) return false;
  const lines = ics.replace(/\r\n[ \t]/g, '').split('\r\n');
  lines.pop(); // after the final CRLF
  let events = 0;
  for (const line of lines) {
    if (!/^[A-Z][A-Z0-9-]*(;[^:\r\n]*)?:/.test(line)) return false;
    if (line === 'BEGIN:VEVENT' && ++events > MAX_EVENTS) return false;
  }
  return true;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readId(req) {
  const u = new URL(req.url || '/', 'http://x');
  const raw = (req.query && (req.query.id || req.query.file)) || u.searchParams.get('id') || u.searchParams.get('file') || '';
  return String(raw).replace(/\.ics$/i, '');
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return JSON.parse(req.body);
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8'));
    return req.body;
  }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BYTES * 2) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

function makeHandler({ env = process.env, fetchImpl = fetch, now = () => new Date() } = {}) {
  return async function handler(req, res) {
    cors(res);
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const id = readId(req);
    if (!ID.test(id)) return send(res, 404, { error: 'not_found' });
    const store = storeConfig(env);
    if (!store) return send(res, 503, { error: 'not_set_up', message: 'Calendar linking is not switched on for this website yet.' });
    const key = `vcal:${id}`;
    try {
      if (method === 'GET' || method === 'HEAD') {
        const raw = await redis(store, ['GET', key], fetchImpl);
        if (!raw) return send(res, 404, 'This Vibling calendar link was turned off.', 'text/plain; charset=utf-8');
        const rec = JSON.parse(raw);
        res.setHeader('Cache-Control', 'no-cache, max-age=0');
        res.setHeader('Content-Disposition', 'inline; filename="vibling.ics"');
        if (rec.at) res.setHeader('Last-Modified', new Date(rec.at).toUTCString());
        if (method === 'HEAD') { res.statusCode = 200; res.setHeader('Content-Type', 'text/calendar; charset=utf-8'); return res.end(); }
        return send(res, 200, rec.ics, 'text/calendar; charset=utf-8');
      }
      if (method !== 'PUT' && method !== 'DELETE') return send(res, 405, { error: 'method' });
      const m = /^Bearer (.+)$/.exec(String(req.headers && req.headers.authorization || ''));
      if (!m || !KEY.test(m[1])) return send(res, 401, { error: 'key' });
      const hash = sha256(m[1]);
      const raw = await redis(store, ['GET', key], fetchImpl);
      const rec = raw ? JSON.parse(raw) : null;
      if (rec && !sameHash(rec.h, hash)) return send(res, 403, { error: 'key' });
      if (method === 'DELETE') {
        if (rec) await redis(store, ['DEL', key], fetchImpl);
        res.statusCode = 204; return res.end();
      }
      let body;
      try { body = await readBody(req); } catch { return send(res, 400, { error: 'body' }); }
      if (!body || !validIcs(body.ics)) return send(res, 400, { error: 'calendar' });
      const at = now().toISOString();
      await redis(store, ['SET', key, JSON.stringify({ h: hash, ics: body.ics, at }), 'EX', String(KEEP_SECONDS)], fetchImpl);
      return send(res, 200, { ok: true, at });
    } catch (e) {
      return send(res, 502, { error: 'store', message: 'The calendar store didn’t answer. Try again in a minute.' });
    }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.validIcs = validIcs;
