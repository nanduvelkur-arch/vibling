// The desktop app's local web server: serves Vibling on http://localhost, with the files taken from the live
// website when there's a connection (kept in the app's folder), else the last kept copy, else the copy shipped
// inside the app. Separate from main.js so it can be tested without opening a window (scripts/test-desktop.cjs).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.woff2': 'font/woff2', '.map': 'application/json' };
const hash = b => crypto.createHash('sha256').update(b).digest('hex');

/** A file inside `dir`, or null if the path tries to leave it. */
function inside(dir, p) {
  const f = path.normalize(path.join(dir, p));
  return f.startsWith(dir + path.sep) ? f : null;
}
const readLocal = f => { try { return f && fs.statSync(f).isFile() ? fs.readFileSync(f) : null; } catch (e) { return null; } };
// Build files under /assets/ have a content hash in their name, so a kept copy never goes out of date.
const immutable = p => p.startsWith('/assets/');

function makeServer({ web, cache, live, fetchImpl = fetch }) {
  live = live.replace(/\/+$/, '');
  let shownIndex = ''; // the index.html last served, to notice a new version of the website

  async function fetchLive(p, ms = 3500) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
      const r = await fetchImpl(live + p, { signal: ctl.signal, cache: 'no-store', redirect: 'follow' }); clearTimeout(t);
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (p.endsWith('.json')) JSON.parse(buf.toString('utf8')); // never keep a broken settings file
      if (p.endsWith('.html') && !/<html/i.test(buf.toString('utf8', 0, 2000))) return null; // a captive portal or error page
      const f = inside(cache, p);
      if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', buf); fs.renameSync(f + '.tmp', f); }
      return buf;
    } catch (e) { return null; }
  }
  const local = p => readLocal(inside(cache, p)) || readLocal(inside(web, p));
  async function load(p) {
    if (immutable(p)) return local(p) || fetchLive(p, 15000);
    return (await fetchLive(p)) || local(p);
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (p.endsWith('/')) p += 'index.html';
      if (!inside(web, p)) { res.writeHead(403); return res.end(); }
      const buf = await load(p);
      if (!buf) { res.writeHead(404); return res.end('Not found'); }
      if (p === '/index.html') shownIndex = hash(buf);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream',
        'Cache-Control': immutable(p) ? 'public, max-age=31536000, immutable' : 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    } catch (e) { res.writeHead(500); res.end(); }
  });

  return {
    listen: port => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); }),
    close: () => new Promise(r => server.close(r)),
    /** true when the live website has a different index.html from the one being shown */
    async hasUpdate() {
      const buf = await fetchLive('/index.html', 8000);
      return !!buf && !!shownIndex && hash(buf) !== shownIndex;
    },
  };
}

module.exports = { makeServer, inside };
