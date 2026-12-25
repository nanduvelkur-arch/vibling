/**
 * Private feedback for the site owner (not public like the forum).
 *   POST /api/feedback { kind, message, contact?, page?, website }   → { ok: true }
 *   GET  /api/feedback                                (owner only)  → { items: [...] } newest first
 *   POST /api/feedback { action: 'delete', id }       (owner only)
 * Stored in the same Upstash database as the forum, in the list "fb" (newest 500 kept).
 * Limits: 5 messages per 10 minutes per address, 200 a day in total. "website" is a hidden field that bots fill in.
 */
const crypto = require('crypto');
const L = require('./_lib');

const KEY = 'fb';
const MAX = 500;
const KINDS = ['idea', 'problem', 'question', 'praise'];
const clean = (s, max) => String(typeof s === 'string' ? s : '').replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, max);

function makeHandler({ env = process.env, fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function handler(req, res) {
    L.cors(res, 'GET, POST, OPTIONS');
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const store = L.storeConfig(env);
    if (!store) return L.send(res, 503, { error: 'not_set_up' });
    const owner = L.isOwner(req, env, now());
    try {
      if (method === 'GET') {
        if (!owner) return L.send(res, 403, { error: 'owner_only' });
        const raw = await L.redis(store, ['LRANGE', KEY, 0, MAX - 1], fetchImpl);
        const items = (raw || []).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
        return L.send(res, 200, { items });
      }
      if (method !== 'POST') return L.send(res, 405, { error: 'method' });
      let body; try { body = await L.readJson(req, 16 * 1024); } catch { return L.send(res, 400, { error: 'body' }); }
      if (!body || typeof body !== 'object') return L.send(res, 400, { error: 'body' });
      if (body.action === 'delete') {
        if (!owner) return L.send(res, 403, { error: 'owner_only' });
        const raw = await L.redis(store, ['LRANGE', KEY, 0, MAX - 1], fetchImpl);
        const hit = (raw || []).find(x => { try { return JSON.parse(x).id === body.id; } catch { return false; } });
        if (hit) await L.redis(store, ['LREM', KEY, 1, hit], fetchImpl);
        return L.send(res, 200, { ok: true });
      }
      if (typeof body.website === 'string' && body.website) return L.send(res, 200, { ok: true }); // a bot: pretend it worked
      const message = clean(body.message, 3000);
      if (message.length < 3) return L.send(res, 400, { error: 'message' });
      if (!(await L.underLimit(store, `rl:fb:${L.clientIp(req)}`, 5, 600, fetchImpl))) return L.send(res, 429, { error: 'slow_down' });
      if (!(await L.underLimit(store, `rl:fb:day:${new Date(now()).toISOString().slice(0, 10)}`, 200, 86400, fetchImpl))) return L.send(res, 429, { error: 'busy' });
      const item = {
        id: crypto.randomBytes(6).toString('hex'), at: now(),
        kind: KINDS.includes(body.kind) ? body.kind : 'idea',
        message, contact: clean(body.contact, 120), page: clean(body.page, 40),
      };
      await L.pipeline(store, [['LPUSH', KEY, JSON.stringify(item)], ['LTRIM', KEY, 0, MAX - 1]], fetchImpl);
      return L.send(res, 200, { ok: true });
    } catch { return L.send(res, 502, { error: 'store' }); }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
