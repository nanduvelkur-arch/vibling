// A tiny in-memory stand-in for the Upstash Redis REST API, for tests. Supports the commands Vibling's server uses.
module.exports = function fakeRedis() {
  const kv = new Map(), z = new Map(), sets = new Map(), lists = new Map();
  function run([cmd, ...a]) {
    switch (String(cmd).toUpperCase()) {
      case 'GET': return kv.has(a[0]) ? kv.get(a[0]) : null;
      case 'SET': kv.set(a[0], a[1]); return 'OK';
      case 'DEL': { let n = 0; for (const k of a) { for (const m of [kv, z, sets, lists]) if (m.delete(k)) n++; } return n; }
      case 'INCR': { const v = Number(kv.get(a[0]) || 0) + 1; kv.set(a[0], String(v)); return v; }
      case 'EXPIRE': return 1;
      case 'ZADD': { const m = z.get(a[0]) || new Map(); m.set(a[2], Number(a[1])); z.set(a[0], m); return 1; }
      case 'ZREM': { const m = z.get(a[0]); return m && m.delete(a[1]) ? 1 : 0; }
      case 'ZCARD': return (z.get(a[0]) || new Map()).size;
      case 'ZREVRANGE': { const all = [...(z.get(a[0]) || new Map())].sort((x, y) => y[1] - x[1]).map(x => x[0]); const e = Number(a[2]); return all.slice(Number(a[1]), e < 0 ? undefined : e + 1); }
      case 'SADD': { const s = sets.get(a[0]) || new Set(); s.add(a[1]); sets.set(a[0], s); return 1; }
      case 'SREM': { const s = sets.get(a[0]); return s && s.delete(a[1]) ? 1 : 0; }
      case 'SMEMBERS': return [...(sets.get(a[0]) || [])];
      case 'SISMEMBER': return (sets.get(a[0]) || new Set()).has(a[1]) ? 1 : 0;
      case 'RPUSH': { const l = lists.get(a[0]) || []; l.push(a[1]); lists.set(a[0], l); return l.length; }
      case 'LPUSH': { const l = lists.get(a[0]) || []; l.unshift(...a.slice(1).reverse()); lists.set(a[0], l); return l.length; }
      case 'LTRIM': { const l = lists.get(a[0]) || []; const e = Number(a[2]); lists.set(a[0], l.slice(Number(a[1]), e < 0 ? l.length + e + 1 : e + 1)); return 'OK'; }
      case 'LLEN': return (lists.get(a[0]) || []).length;
      case 'LRANGE': { const l = lists.get(a[0]) || []; const e = Number(a[2]); return l.slice(Number(a[1]), e < 0 ? l.length + e + 1 : e + 1); }
      case 'LREM': { const l = lists.get(a[0]) || []; const i = l.indexOf(a[2]); if (i >= 0) { l.splice(i, 1); return 1; } return 0; }
      default: throw new Error('fake redis: unsupported ' + cmd);
    }
  }
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    const out = /\/pipeline$/.test(url) ? body.map(c => ({ result: run(c) })) : { result: run(body) };
    return { ok: true, status: 200, json: async () => out };
  };
  return { fetchImpl, kv, z, sets, lists };
};
