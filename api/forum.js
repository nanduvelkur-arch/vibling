/**
 * Vibling forum: questions, problems and ideas anyone can post and reply to, without an account.
 *
 *   GET  /api/forum             newest posts (pinned first), with reply counts
 *   GET  /api/forum?id=<id>     one post with its replies
 *   POST /api/forum             { action: 'post' | 'reply' | 'delete' | 'deleteReply' | 'answered' | 'pin', ... }
 *
 * Whoever writes a post or reply gets a private key back, kept on their device, so they can delete it (and mark
 * their own question answered) later. The site owner (X-Owner-Token from /api/owner) can delete anything, pin posts
 * and mark them answered, and their replies are labelled as the owner's. Limits: 6 posts or replies per 10 minutes
 * per address, 300 a day overall, 3 links per message, and a hidden field that only bots fill in.
 */
const crypto = require('crypto');
const L = require('./_lib');

const CATS = ['question', 'problem', 'idea'];
const ID = /^[\w-]{10,16}$/;
const MAX_POSTS = 2000, MAX_REPLIES = 300;

const rnd = n => crypto.randomBytes(n).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function clean(s, max) {
  return String(typeof s === 'string' ? s : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\n{4,}/g, '\n\n\n').trim().slice(0, max);
}
const links = s => (s.match(/https?:\/\//gi) || []).length;
const publicPost = p => { const { kh, ...rest } = p; return rest; };
const publicReply = r => { const { kh, ...rest } = r; return rest; };

function makeHandler({ env = process.env, fetchImpl = fetch, now = () => Date.now() } = {}) {
  const R = (store, cmd) => L.redis(store, cmd, fetchImpl);
  const P = (store, cmds) => L.pipeline(store, cmds, fetchImpl);

  async function list(store) {
    const ids = (await R(store, ['ZREVRANGE', 'f:ids', '0', '199'])) || [];
    const out = await P(store, [['SMEMBERS', 'f:pinned'], ...ids.flatMap(id => [['GET', `f:p:${id}`], ['LLEN', `f:r:${id}`]])]);
    const pinned = new Set(out[0] || []);
    const posts = [];
    ids.forEach((id, i) => {
      const raw = out[1 + i * 2]; if (!raw) return;
      const p = JSON.parse(raw);
      posts.push({ ...publicPost(p), body: p.body.slice(0, 280), more: p.body.length > 280, replies: Number(out[2 + i * 2]) || 0, pinned: pinned.has(id) });
    });
    posts.sort((a, b) => (b.pinned - a.pinned) || (b.last - a.last));
    return posts;
  }

  async function one(store, id) {
    const [raw, replies, pin] = await P(store, [['GET', `f:p:${id}`], ['LRANGE', `f:r:${id}`, '0', '-1'], ['SISMEMBER', 'f:pinned', id]]);
    if (!raw) return null;
    return { ...publicPost(JSON.parse(raw)), pinned: Number(pin) === 1, replies: (replies || []).map(r => publicReply(JSON.parse(r))) };
  }

  return async function handler(req, res) {
    L.cors(res, 'GET, POST, OPTIONS');
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const store = L.storeConfig(env);
    if (!store) return L.send(res, 503, { error: 'not_set_up' });
    const owner = L.isOwner(req, env, now());
    try {
      if (method === 'GET') {
        const id = String((req.query && req.query.id) || new URL(req.url || '/', 'http://x').searchParams.get('id') || '');
        if (!id) return L.send(res, 200, { posts: await list(store), owner });
        if (!ID.test(id)) return L.send(res, 404, { error: 'not_found' });
        const p = await one(store, id);
        return p ? L.send(res, 200, { post: p, owner }) : L.send(res, 404, { error: 'not_found' });
      }
      if (method !== 'POST') return L.send(res, 405, { error: 'method' });
      let b; try { b = await L.readJson(req, 32 * 1024); } catch { return L.send(res, 400, { error: 'body' }); }
      if (!b || typeof b !== 'object') return L.send(res, 400, { error: 'body' });
      const at = now();

      if (b.action === 'post' || b.action === 'reply') {
        if (b.website) return L.send(res, 200, { ok: true }); // the hidden field: quietly ignore bots
        const ip = L.clientIp(req), day = new Date(at).toISOString().slice(0, 10);
        if (!owner) {
          if (!(await L.underLimit(store, `rl:forum:${ip}`, 6, 600, fetchImpl))) return L.send(res, 429, { error: 'slow_down' });
          if (!(await L.underLimit(store, `rl:forum:day:${day}`, 300, 86400, fetchImpl))) return L.send(res, 429, { error: 'busy' });
        }
        const name = clean(b.name, 40) || (owner ? 'Vibling' : 'Anonymous');
        const key = rnd(24), kh = L.sha256(key);
        if (b.action === 'post') {
          const cat = CATS.includes(b.cat) ? b.cat : 'question';
          const title = clean(b.title, 120).replace(/\n/g, ' '), body = clean(b.body, 5000);
          if (title.length < 4) return L.send(res, 400, { error: 'title' });
          if (!body) return L.send(res, 400, { error: 'body_text' });
          if (links(title + body) > 3) return L.send(res, 400, { error: 'links' });
          if (Number(await R(store, ['ZCARD', 'f:ids'])) >= MAX_POSTS) return L.send(res, 507, { error: 'full' });
          const id = rnd(9);
          const post = { id, cat, title, body, name, owner, at, last: at, answered: false, kh };
          await P(store, [['SET', `f:p:${id}`, JSON.stringify(post)], ['ZADD', 'f:ids', String(at), id]]);
          return L.send(res, 200, { ok: true, id, key });
        }
        const id = String(b.id || '');
        if (!ID.test(id)) return L.send(res, 404, { error: 'not_found' });
        const raw = await R(store, ['GET', `f:p:${id}`]);
        if (!raw) return L.send(res, 404, { error: 'not_found' });
        const body = clean(b.body, 3000);
        if (!body) return L.send(res, 400, { error: 'body_text' });
        if (links(body) > 3) return L.send(res, 400, { error: 'links' });
        if (Number(await R(store, ['LLEN', `f:r:${id}`])) >= MAX_REPLIES) return L.send(res, 507, { error: 'full' });
        const post = JSON.parse(raw); post.last = at;
        const rid = rnd(6);
        await P(store, [['RPUSH', `f:r:${id}`, JSON.stringify({ rid, body, name, owner, at, kh })], ['SET', `f:p:${id}`, JSON.stringify(post)], ['ZADD', 'f:ids', String(at), id]]);
        return L.send(res, 200, { ok: true, rid, key });
      }

      // Moderation: the owner, or the author with their key.
      const id = String(b.id || '');
      if (!ID.test(id)) return L.send(res, 404, { error: 'not_found' });
      const raw = await R(store, ['GET', `f:p:${id}`]);
      if (!raw) return L.send(res, 404, { error: 'not_found' });
      const post = JSON.parse(raw);
      const byKey = typeof b.key === 'string' && b.key.length >= 20 ? L.sha256(b.key) : '';
      const author = !!byKey && L.sameHex(byKey, post.kh);

      if (b.action === 'delete') {
        if (!owner && !author) return L.send(res, 403, { error: 'not_allowed' });
        await P(store, [['DEL', `f:p:${id}`, `f:r:${id}`], ['ZREM', 'f:ids', id], ['SREM', 'f:pinned', id]]);
        return L.send(res, 200, { ok: true });
      }
      if (b.action === 'deleteReply') {
        const replies = (await R(store, ['LRANGE', `f:r:${id}`, '0', '-1'])) || [];
        const hit = replies.find(r => JSON.parse(r).rid === b.rid);
        if (!hit) return L.send(res, 404, { error: 'not_found' });
        if (!owner && !(byKey && L.sameHex(byKey, JSON.parse(hit).kh))) return L.send(res, 403, { error: 'not_allowed' });
        await R(store, ['LREM', `f:r:${id}`, '1', hit]);
        return L.send(res, 200, { ok: true });
      }
      if (b.action === 'answered') {
        if (!owner && !author) return L.send(res, 403, { error: 'not_allowed' });
        post.answered = !!b.on;
        await R(store, ['SET', `f:p:${id}`, JSON.stringify(post)]);
        return L.send(res, 200, { ok: true });
      }
      if (b.action === 'pin') {
        if (!owner) return L.send(res, 403, { error: 'not_allowed' });
        await R(store, b.on ? ['SADD', 'f:pinned', id] : ['SREM', 'f:pinned', id]);
        return L.send(res, 200, { ok: true });
      }
      return L.send(res, 400, { error: 'action' });
    } catch {
      return L.send(res, 502, { error: 'store' });
    }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
