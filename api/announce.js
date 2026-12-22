/**
 * Site announcements, shown as a bar at the top of Vibling for everyone.
 *   GET  /api/announce                                  → { items: [{ id, text, link, tone, at, until }] }
 *   POST /api/announce { action: 'add', text, link?, tone?, days? }   (owner only) → { item }
 *   POST /api/announce { action: 'remove', id }                        (owner only)
 * Stored in the same Upstash database as the forum, under the key "ann". At most 3 at a time.
 * GET is cached at the edge for 30 seconds, so a new announcement reaches everyone within about half a minute.
 */
const crypto = require('crypto');
const L = require('./_lib');

const KEY = 'ann';
const MAX = 3;
const TONES = ['info', 'good', 'warn'];
const clean = (s, max) => String(typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);
const safeLink = s => {
  const t = clean(s, 500);
  if (!t) return '';
  if (/^#\//.test(t)) return t; // a page inside Vibling, like #/forum
  try { const u = new URL(t); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
};

async function load(store, fetchImpl, now) {
  const raw = await L.redis(store, ['GET', KEY], fetchImpl);
  let list = [];
  try { list = JSON.parse(raw || '[]'); } catch { list = []; }
  return (Array.isArray(list) ? list : []).filter(a => a && (!a.until || a.until > now));
}

function makeHandler({ env = process.env, fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function handler(req, res) {
    L.cors(res, 'GET, POST, OPTIONS');
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const store = L.storeConfig(env);
    if (method === 'GET') {
      if (!store) return L.send(res, 200, { items: [], setUp: false });
      try {
        const items = await load(store, fetchImpl, now());
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
        return res.end(JSON.stringify({ items, setUp: true }));
      } catch { return L.send(res, 200, { items: [], setUp: true }); }
    }
    if (method !== 'POST') return L.send(res, 405, { error: 'method' });
    if (!store) return L.send(res, 503, { error: 'not_set_up' });
    if (!L.isOwner(req, env, now())) return L.send(res, 403, { error: 'owner_only' });
    let body; try { body = await L.readJson(req, 8192); } catch { return L.send(res, 400, { error: 'body' }); }
    if (!body || typeof body !== 'object') return L.send(res, 400, { error: 'body' });
    try {
      const list = await load(store, fetchImpl, now());
      if (body.action === 'add') {
        const text = clean(body.text, 280);
        if (text.length < 3) return L.send(res, 400, { error: 'text' });
        const link = safeLink(body.link);
        if (link === null) return L.send(res, 400, { error: 'link' });
        const days = Number(body.days);
        const item = {
          id: crypto.randomBytes(6).toString('hex'), text, link,
          tone: TONES.includes(body.tone) ? body.tone : 'info', at: now(),
          until: Number.isFinite(days) && days > 0 ? now() + Math.min(days, 365) * 86400000 : 0,
        };
        const next = [item, ...list].slice(0, MAX);
        await L.redis(store, ['SET', KEY, JSON.stringify(next)], fetchImpl);
        return L.send(res, 200, { item, items: next });
      }
      if (body.action === 'remove') {
        const next = list.filter(a => a.id !== body.id);
        await L.redis(store, ['SET', KEY, JSON.stringify(next)], fetchImpl);
        return L.send(res, 200, { items: next });
      }
      return L.send(res, 400, { error: 'action' });
    } catch { return L.send(res, 502, { error: 'store' }); }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
