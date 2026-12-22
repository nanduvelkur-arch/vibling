/**
 * Site owner sign-in for the main site.
 *   POST /api/owner { passcode }   → { token } when the passcode matches the published owner hash
 *   GET  /api/owner                → { owner: true|false } for the token in X-Owner-Token
 * Only the passcode's hash is published; attempts are limited to 8 per 15 minutes per address.
 */
const L = require('./_lib');

function makeHandler({ env = process.env, fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function handler(req, res) {
    L.cors(res, 'GET, POST, OPTIONS');
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    if (method === 'GET') return L.send(res, 200, { owner: L.isOwner(req, env, now()) });
    if (method !== 'POST') return L.send(res, 405, { error: 'method' });
    const store = L.storeConfig(env);
    if (!store) return L.send(res, 503, { error: 'not_set_up' });
    if (!L.ownerHash(env)) return L.send(res, 503, { error: 'no_owner' });
    try {
      if (!(await L.underLimit(store, `rl:owner:${L.clientIp(req)}`, 8, 900, fetchImpl))) return L.send(res, 429, { error: 'slow_down' });
      let body; try { body = await L.readJson(req, 4096); } catch { return L.send(res, 400, { error: 'body' }); }
      const code = body && typeof body.passcode === 'string' ? body.passcode : '';
      if (!code || !L.sameHex(L.passcodeHash(code), L.ownerHash(env))) return L.send(res, 403, { error: 'passcode' });
      return L.send(res, 200, { token: L.makeOwnerToken(env, now()) });
    } catch { return L.send(res, 502, { error: 'store' }); }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
