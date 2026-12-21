// Tests for api/cal.js (the live calendar feed), with an in-memory stand-in for the Redis store.
// Run: node --test scripts/test-api.cjs
const test = require('node:test');
const assert = require('node:assert');
const { Readable } = require('node:stream');
const { makeHandler, validIcs } = require('../api/cal.js');

function fakeStore() {
  const m = new Map(); const calls = [];
  const fetchImpl = async (url, init) => {
    assert.strictEqual(init.headers.Authorization, 'Bearer T');
    const [cmd, key, val, , ttl] = JSON.parse(init.body); calls.push(cmd);
    let result = null;
    if (cmd === 'GET') result = m.has(key) ? m.get(key) : null;
    if (cmd === 'SET') { m.set(key, val); result = 'OK'; assert.ok(Number(ttl) > 86400); }
    if (cmd === 'DEL') { result = m.delete(key) ? 1 : 0; }
    return { ok: true, json: async () => ({ result }) };
  };
  return { m, calls, fetchImpl };
}
async function call(h, { method = 'GET', url, auth, body, query }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: auth ? { authorization: `Bearer ${auth}` } : {}, query });
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b === undefined ? '' : String(b); } };
  await h(req, res); return res;
}
const env = { KV_REST_API_URL: 'https://db.example', KV_REST_API_TOKEN: 'T' };
const ID = 'AbCdEfGhIjKlMnOpQrStUv', KEY = 'k'.repeat(43), KEY2 = 'z'.repeat(43);
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:x@vibling', 'DTSTART;VALUE=DATE:20270101', 'SUMMARY:Rent · $1\\,200', ' continued', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');

test('validIcs accepts the app’s calendars and refuses anything else', () => {
  assert.ok(validIcs(ICS));
  assert.ok(!validIcs('<html>hi</html>'));
  assert.ok(!validIcs(ICS.replace('SUMMARY', '<script>')));
  assert.ok(!validIcs(ICS.replace('Rent', 'Rent\u0000')));
  assert.ok(!validIcs('BEGIN:VCALENDAR\r\nX:' + 'a'.repeat(600 * 1024) + '\r\nEND:VCALENDAR\r\n'));
});

test('not set up: 503 with a clear reason', async () => {
  const r = await call(makeHandler({ env: {} }), { url: `/api/cal?id=${ID}` });
  assert.strictEqual(r.statusCode, 503);
  assert.match(r.body, /not switched on/);
});

test('upload, read, protect, delete', async () => {
  const s = fakeStore(); const h = makeHandler({ env, fetchImpl: s.fetchImpl, now: () => new Date('2026-12-21T10:00:00Z') });
  assert.strictEqual((await call(h, { url: `/cal/${ID}.ics`, query: { file: `${ID}.ics` } })).statusCode, 404, 'nothing yet');
  assert.strictEqual((await call(h, { method: 'PUT', url: `/api/cal?id=${ID}`, body: { ics: ICS } })).statusCode, 401, 'needs a key');
  const put = await call(h, { method: 'PUT', url: `/api/cal?id=${ID}`, auth: KEY, body: { ics: ICS } });
  assert.strictEqual(put.statusCode, 200); assert.match(put.body, /"ok":true/);
  assert.ok(!s.m.get(`vcal:${ID}`).includes(KEY), 'key itself is not stored');
  const get = await call(h, { url: `/cal/${ID}.ics`, query: { file: `${ID}.ics` } });
  assert.strictEqual(get.statusCode, 200); assert.strictEqual(get.body, ICS);
  assert.match(get.headers['content-type'], /text\/calendar/);
  assert.strictEqual(get.headers['access-control-allow-origin'], '*');
  assert.strictEqual((await call(h, { method: 'PUT', url: `/api/cal?id=${ID}`, auth: KEY2, body: { ics: ICS } })).statusCode, 403, 'other key can’t overwrite');
  assert.strictEqual((await call(h, { method: 'DELETE', url: `/api/cal?id=${ID}`, auth: KEY2 })).statusCode, 403, 'other key can’t delete');
  assert.strictEqual((await call(h, { method: 'PUT', url: `/api/cal?id=${ID}`, auth: KEY, body: { ics: '<b>no</b>' } })).statusCode, 400, 'junk refused');
  assert.strictEqual((await call(h, { method: 'DELETE', url: `/api/cal?id=${ID}`, auth: KEY })).statusCode, 204);
  assert.strictEqual((await call(h, { url: `/cal/${ID}.ics`, query: { file: `${ID}.ics` } })).statusCode, 404, 'gone after unlinking');
});

test('bad ids and preflight', async () => {
  const s = fakeStore(); const h = makeHandler({ env, fetchImpl: s.fetchImpl });
  assert.strictEqual((await call(h, { url: '/api/cal?id=../../x' })).statusCode, 404);
  assert.strictEqual(s.calls.length, 0, 'store not touched for bad ids');
  const o = await call(h, { method: 'OPTIONS', url: `/api/cal?id=${ID}` });
  assert.strictEqual(o.statusCode, 204); assert.match(o.headers['access-control-allow-headers'], /Authorization/);
});

test('store failure is reported, not thrown', async () => {
  const h = makeHandler({ env, fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.strictEqual((await call(h, { url: `/api/cal?id=${ID}` })).statusCode, 502);
});
