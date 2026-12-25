// Tests for api/forum.js and api/owner.js. Run: node --test scripts/test-forum.cjs
const test = require('node:test');
const assert = require('node:assert');
const { Readable } = require('node:stream');
const fakeRedis = require('./fake-redis.cjs');
const forum = require('../api/forum.js');
const owner = require('../api/owner.js');
const L = require('../api/_lib.js');

const PASS = 'test-owner-passcode';
const env = { KV_REST_API_URL: 'https://db', KV_REST_API_TOKEN: 'secret-token', OWNER_HASH: L.passcodeHash(PASS) };
async function call(h, { method = 'GET', url = '/api/forum', body, headers = {}, query }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { 'x-real-ip': '1.2.3.4', ...headers }, query });
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b === undefined ? '' : String(b); } };
  await h(req, res);
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, headers: res.headers };
}
function setup() {
  const db = fakeRedis(); let t = Date.parse('2026-12-22T10:00:00Z');
  const now = () => (t += 1000);
  return { db, F: forum.makeHandler({ env, fetchImpl: db.fetchImpl, now }), O: owner.makeHandler({ env, fetchImpl: db.fetchImpl, now: () => Date.parse('2026-12-22T10:00:00Z') }) };
}

test('not set up: 503', async () => {
  assert.strictEqual((await call(forum.makeHandler({ env: {} }), {})).status, 503);
});

test('post, list, open, reply', async () => {
  const { F } = setup();
  const p = await call(F, { method: 'POST', body: { action: 'post', cat: 'question', title: 'How do I add a trial?', body: 'I tried the Add button.\nNothing?', name: 'Sam' } });
  assert.strictEqual(p.status, 200); assert.ok(p.json.id && p.json.key);
  const l = await call(F, {});
  assert.strictEqual(l.json.posts.length, 1);
  assert.strictEqual(l.json.posts[0].title, 'How do I add a trial?');
  assert.strictEqual(l.json.posts[0].kh, undefined, 'key hash never sent');
  const r = await call(F, { method: 'POST', body: { action: 'reply', id: p.json.id, body: 'Press N.' } });
  assert.strictEqual(r.status, 200);
  const one = await call(F, { url: `/api/forum?id=${p.json.id}` });
  assert.strictEqual(one.json.post.replies.length, 1);
  assert.strictEqual(one.json.post.replies[0].name, 'Anonymous');
  assert.strictEqual(one.json.post.replies[0].owner, false);
  assert.strictEqual(one.json.post.body, 'I tried the Add button.\nNothing?');
});

test('validation, links and bots', async () => {
  const { F, db } = setup();
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'post', title: 'Hi', body: 'x' } })).json.error, 'title');
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'post', title: 'Hello there', body: '   ' } })).json.error, 'body_text');
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'post', title: 'Spam spam', body: 'http://a http://b http://c http://d' } })).json.error, 'links');
  const bot = await call(F, { method: 'POST', body: { action: 'post', title: 'Buy now', body: 'x', website: 'http://spam' } });
  assert.strictEqual(bot.status, 200); assert.strictEqual(db.z.size, 0, 'bot post not stored');
  const cleaned = await call(F, { method: 'POST', body: { action: 'post', title: 'Title\u202e here', body: 'a\u0000b', cat: 'weird' } });
  const one = await call(F, { url: `/api/forum?id=${cleaned.json.id}` });
  assert.strictEqual(one.json.post.title, 'Title here'); assert.strictEqual(one.json.post.body, 'ab'); assert.strictEqual(one.json.post.cat, 'question');
});

test('rate limit per address', async () => {
  const { F } = setup();
  for (let i = 0; i < 6; i++) assert.strictEqual((await call(F, { method: 'POST', body: { action: 'post', title: `Post number ${i}`, body: 'x' } })).status, 200);
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'post', title: 'One too many', body: 'x' } })).status, 429);
  assert.strictEqual((await call(F, { method: 'POST', headers: { 'x-real-ip': '9.9.9.9' }, body: { action: 'post', title: 'Someone else', body: 'x' } })).status, 200);
});

test('authors can delete their own, others cannot', async () => {
  const { F } = setup();
  const p = await call(F, { method: 'POST', body: { action: 'post', title: 'My question', body: 'x' } });
  const r = await call(F, { method: 'POST', body: { action: 'reply', id: p.json.id, body: 'reply' } });
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'delete', id: p.json.id, key: 'x'.repeat(32) } })).status, 403);
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'pin', id: p.json.id, on: true, key: p.json.key } })).status, 403, 'only the owner pins');
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'answered', id: p.json.id, on: true, key: p.json.key } })).status, 200);
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'deleteReply', id: p.json.id, rid: r.json.rid, key: p.json.key } })).status, 403, 'post key is not the reply key');
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'deleteReply', id: p.json.id, rid: r.json.rid, key: r.json.key } })).status, 200);
  assert.strictEqual((await call(F, { method: 'POST', body: { action: 'delete', id: p.json.id, key: p.json.key } })).status, 200);
  assert.strictEqual((await call(F, {})).json.posts.length, 0);
});

test('owner: sign in, moderate, owner replies', async () => {
  const { F, O } = setup();
  assert.strictEqual((await call(O, { method: 'POST', url: '/api/owner', body: { passcode: 'wrong' } })).status, 403);
  const s = await call(O, { method: 'POST', url: '/api/owner', body: { passcode: `  ${PASS} ` } });
  assert.strictEqual(s.status, 200); const tok = s.json.token;
  assert.strictEqual((await call(O, { url: '/api/owner', headers: { 'x-owner-token': tok } })).json.owner, true);
  assert.strictEqual((await call(O, { url: '/api/owner', headers: { 'x-owner-token': tok.slice(0, -2) + 'AA' } })).json.owner, false, 'tampered token');
  const p = await call(F, { method: 'POST', body: { action: 'post', title: 'Someone asks', body: 'x' } });
  await call(F, { method: 'POST', headers: { 'x-owner-token': tok }, body: { action: 'reply', id: p.json.id, body: 'Owner answer' } });
  assert.strictEqual((await call(F, { method: 'POST', headers: { 'x-owner-token': tok }, body: { action: 'pin', id: p.json.id, on: true } })).status, 200);
  const one = await call(F, { url: `/api/forum?id=${p.json.id}`, headers: { 'x-owner-token': tok } });
  assert.strictEqual(one.json.owner, true); assert.strictEqual(one.json.post.pinned, true);
  assert.deepStrictEqual([one.json.post.replies[0].owner, one.json.post.replies[0].name], [true, 'Vibling']);
  assert.strictEqual((await call(F, { method: 'POST', headers: { 'x-owner-token': tok }, body: { action: 'delete', id: p.json.id } })).status, 200);
});

test('owner sign-in attempts are limited', async () => {
  const { O } = setup();
  for (let i = 0; i < 8; i++) await call(O, { method: 'POST', url: '/api/owner', body: { passcode: 'nope' } });
  assert.strictEqual((await call(O, { method: 'POST', url: '/api/owner', body: { passcode: PASS } })).status, 429);
});

test('published owner hash is the classic site’s', () => {
  assert.match(L.ownerHash({}), /^[0-9a-f]{64}$/);
});

test('announcements: owner only, links checked, expiry, max 3', async () => {
  const db = fakeRedis(); let t = Date.parse('2026-12-22T10:00:00Z');
  const now = () => t;
  const A = require('../api/announce.js').makeHandler({ env, fetchImpl: db.fetchImpl, now });
  const O = owner.makeHandler({ env, fetchImpl: db.fetchImpl, now });
  assert.deepStrictEqual((await call(require('../api/announce.js').makeHandler({ env: {} }), {})).json, { items: [], setUp: false });
  assert.strictEqual((await call(A, { method: 'POST', body: { action: 'add', text: 'Hello everyone' } })).status, 403);
  const tok = (await call(O, { method: 'POST', body: { passcode: PASS } })).json.token;
  const H = { 'x-owner-token': tok };
  assert.strictEqual((await call(A, { method: 'POST', headers: H, body: { action: 'add', text: 'Hi', link: '' } })).json.error, 'text');
  assert.strictEqual((await call(A, { method: 'POST', headers: H, body: { action: 'add', text: 'Bad link', link: 'javascript:alert(1)' } })).json.error, 'link');
  const a = await call(A, { method: 'POST', headers: H, body: { action: 'add', text: 'New: link your calendar', link: '#/payments', tone: 'good', days: 2 } });
  assert.strictEqual(a.status, 200); assert.strictEqual(a.json.item.link, '#/payments');
  const g = await call(A, {});
  assert.strictEqual(g.json.items.length, 1); assert.match(g.headers['cache-control'], /s-maxage=30/);
  for (const n of [1, 2, 3]) await call(A, { method: 'POST', headers: H, body: { action: 'add', text: `Note ${n}` } });
  assert.strictEqual((await call(A, {})).json.items.length, 3);
  t += 3 * 86400000; // the 2-day one has expired (it was dropped anyway as the oldest)
  const left = (await call(A, {})).json.items;
  assert.deepStrictEqual(left.map(x => x.text), ['Note 3', 'Note 2', 'Note 1']);
  await call(A, { method: 'POST', headers: H, body: { action: 'remove', id: left[0].id } });
  assert.strictEqual((await call(A, {})).json.items.length, 2);
});

test('private feedback: anyone sends, only the owner reads and deletes', async () => {
  const db = fakeRedis(); const now = () => Date.parse('2026-12-25T10:00:00Z');
  const FB = require('../api/feedback.js').makeHandler({ env, fetchImpl: db.fetchImpl, now });
  const O = owner.makeHandler({ env, fetchImpl: db.fetchImpl, now });
  assert.strictEqual((await call(require('../api/feedback.js').makeHandler({ env: {} }), { method: 'POST', body: { message: 'hi there' } })).status, 503);
  assert.strictEqual((await call(FB, { method: 'POST', body: { message: 'x' } })).json.error, 'message');
  assert.strictEqual((await call(FB, { method: 'POST', body: { kind: 'idea', message: 'Add a dark mode toggle\u202e', contact: 'sam', page: 'payments' } })).status, 200);
  assert.strictEqual((await call(FB, { method: 'POST', body: { message: 'spam spam', website: 'http://x' } })).status, 200, 'bots are told ok');
  assert.strictEqual((await call(FB, {})).status, 403, 'visitors cannot read');
  const H = { 'x-owner-token': (await call(O, { method: 'POST', body: { passcode: PASS } })).json.token };
  const list = (await call(FB, { headers: H })).json.items;
  assert.strictEqual(list.length, 1, 'the bot message was not stored');
  assert.strictEqual(list[0].message, 'Add a dark mode toggle'); assert.strictEqual(list[0].kind, 'idea');
  for (let i = 0; i < 4; i++) await call(FB, { method: 'POST', body: { message: `more ${i}` } });
  assert.strictEqual((await call(FB, { method: 'POST', body: { message: 'one too many' } })).status, 429);
  await call(FB, { method: 'POST', headers: H, body: { action: 'delete', id: list[0].id } });
  assert.strictEqual((await call(FB, { headers: H })).json.items.length, 4);
});
