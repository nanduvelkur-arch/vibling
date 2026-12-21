/* Vibling offline support: the app opens without a connection.
   The app shell is cached; site.json (the owner's published settings) is fetched fresh when online. */
const CACHE='vibling-v5';
const SHELL=['./','index.html','manifest.webmanifest','site.json','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','icons/favicon-32.png','icons/icon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 /* /next/ is a separate app (Vibling Next) with its own files: leave it to the network so it never overwrites this app's cached page */
 if(u.origin===location.origin&&/\/next\//.test(u.pathname))return;
 if(u.origin!==location.origin){if(u.hostname==='fonts.gstatic.com'||u.hostname==='fonts.googleapis.com')e.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res}).catch(()=>caches.match(r)));return}
 /* pages and site.json: network first, so updates show up; cache when offline */
 if(r.mode==='navigate'||u.pathname.endsWith('/site.json')||u.pathname.endsWith('/index.html')){e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r.mode==='navigate'?'index.html':r,cp))}return res}).catch(async()=>(await caches.match(r))||(await caches.match('index.html'))));return}
 /* everything else: cache first */
 e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res})));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(cs=>{for(const c of cs)if('focus' in c)return c.focus();return self.clients.openWindow('./#trials')}))});
