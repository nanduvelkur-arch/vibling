// Tests for desktop/server.js (the desktop app's local server). Run: node --test scripts/test-desktop.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { makeServer } = require('../desktop/server.js');

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'vb-desk-')); }
function put(dir, p, body) { const f = path.join(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }

// A pretend live website: files can be changed, and it can be switched off.
function fakeLive() {
  const files = { '/index.html': '<!doctype html><html>v2</html>', '/site.json': '{"v":2}', '/assets/new-123.js': 'new()' };
  const hits = [];
  let up = true;
  const fetchImpl = async url => {
    const p = new URL(url).pathname; hits.push(p);
    if (!up) throw new Error('offline');
    if (!(p in files)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const b = Buffer.from(files[p]);
    return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  return { files, hits, fetchImpl, set up(v) { up = v; } };
}

async function start(opts) {
  const s = makeServer(opts);
  const srv = await s.listen(0);
  const port = srv.address().port;
  const get = p => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => resolve({ status: r.statusCode, body: b, headers: r.headers })); }).on('error', reject);
  });
  return { s, get };
}

function setup() {
  const web = tmp(), cache = tmp();
  put(web, 'index.html', '<!doctype html><html>v1 shipped</html>');
  put(web, 'site.json', '{"v":1}');
  put(web, 'assets/old-abc.js', 'old()');
  return { web, cache };
}

test('online: the live website wins and is kept for later', async () => {
  const { web, cache } = setup(); const live = fakeLive();
  const { s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl });
  assert.match((await get('/')).body, /v2/);
  assert.match((await get('/site.json')).body, /"v":2/);
  assert.ok(fs.existsSync(path.join(cache, 'index.html')));
  await s.close();
});

test('offline: the kept copy, then the shipped copy', async () => {
  const { web, cache } = setup(); const live = fakeLive();
  let { s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl });
  await get('/'); await s.close();
  live.up = false;
  ({ s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl }));
  assert.match((await get('/')).body, /v2/, 'kept copy from last time');
  await s.close();
  const fresh = setup();
  ({ s, get } = await start({ ...fresh, live: 'https://site.test', fetchImpl: live.fetchImpl }));
  assert.match((await get('/')).body, /v1 shipped/, 'never online: the shipped copy');
  await s.close();
});

test('build files are served locally without asking the website; new ones are fetched once', async () => {
  const { web, cache } = setup(); const live = fakeLive();
  const { s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl });
  assert.strictEqual((await get('/assets/old-abc.js')).body, 'old()');
  assert.ok(!live.hits.includes('/assets/old-abc.js'));
  const r = await get('/assets/new-123.js');
  assert.strictEqual(r.body, 'new()'); assert.match(r.headers['cache-control'], /immutable/);
  await get('/assets/new-123.js');
  assert.strictEqual(live.hits.filter(h => h === '/assets/new-123.js').length, 1);
  await s.close();
});

test('broken files are never kept; paths cannot leave the folder; only GET', async () => {
  const { web, cache } = setup(); const live = fakeLive();
  live.files['/site.json'] = '{broken'; live.files['/index.html'] = 'Please log in to the Wi-Fi';
  const { s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl });
  assert.match((await get('/site.json')).body, /"v":1/);
  assert.match((await get('/')).body, /v1 shipped/);
  assert.strictEqual((await get('/..%2f..%2fetc%2fpasswd')).status, 403);
  assert.strictEqual((await get('/missing.png')).status, 404);
  await s.close();
});

test('notices when the website has a new version', async () => {
  const { web, cache } = setup(); const live = fakeLive();
  const { s, get } = await start({ web, cache, live: 'https://site.test', fetchImpl: live.fetchImpl });
  assert.strictEqual(await s.hasUpdate(), false, 'nothing shown yet');
  await get('/');
  assert.strictEqual(await s.hasUpdate(), false);
  live.files['/index.html'] = '<!doctype html><html>v3</html>';
  assert.strictEqual(await s.hasUpdate(), true);
  live.up = false;
  assert.strictEqual(await s.hasUpdate(), false, 'offline: no reload');
  await s.close();
});
