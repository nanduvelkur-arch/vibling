// Vibling desktop app (Windows and macOS).
// It serves the same web app from inside the app on http://localhost:47321, so it works offline, keeps its data
// in one place, and Google sign-in can allow that address. site.json (the owner's published settings) is read from
// the live website when there's a connection, so About page, prices and help stay current without a new download.
const { app, BrowserWindow, shell, ipcMain, Notification } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const WEB = path.join(__dirname, 'web');
const PORTS = [47321, 47322, 47323];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.ico': 'image/x-icon' };

let origin = '';
let liveUrl = '';
try { liveUrl = JSON.parse(fs.readFileSync(path.join(WEB, 'site.json'), 'utf8'))?.config?.siteUrl || ''; } catch (e) {}

async function siteJson() {
  if (/^https:\/\//.test(liveUrl)) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(new URL('site.json', liveUrl), { signal: ctl.signal, cache: 'no-store' }); clearTimeout(t);
      if (r.ok) { const txt = await r.text(); JSON.parse(txt); return txt; }
    } catch (e) {}
  }
  return fs.readFileSync(path.join(WEB, 'site.json'), 'utf8');
}

function serve(port) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      try {
        let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        if (p === '/') p = '/index.html';
        if (p === '/site.json') { const t = await siteJson(); res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }); return res.end(t); }
        const f = path.normalize(path.join(WEB, p));
        if (!f.startsWith(WEB + path.sep)) { res.writeHead(403); return res.end(); }
        fs.readFile(f, (err, buf) => {
          if (err) { res.writeHead(404); return res.end('Not found'); }
          res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
          res.end(buf);
        });
      } catch (e) { res.writeHead(500); res.end(); }
    });
    srv.once('error', reject);
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

function fromApp(e) { return !!origin && String(e.senderFrame?.url || '').startsWith(origin + '/'); }

let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, minHeight: 560, title: 'Vibling', backgroundColor: '#eaf4ff', show: false,
    icon: path.join(WEB, 'icons', 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  // Google sign-in opens in a small window; every other link opens in the person's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/accounts\.google\.com\//.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 500, height: 680, autoHideMenuBar: true } };
    if (/^(https?|mailto|sms|tel|webcal):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(origin + '/')) return;
    e.preventDefault();
    if (/^(https?|mailto|sms|tel|webcal):/.test(url)) shell.openExternal(url);
  });
  win.loadURL(origin + '/#/payments');
  win.on('closed', () => { win = null; });
}

/* notifications */
ipcMain.handle('vb:notify', (e, msg) => {
  if (!fromApp(e) || !Notification.isSupported()) return false;
  const n = new Notification({ title: String(msg?.title || 'Vibling').slice(0, 80), body: String(msg?.body || '').slice(0, 300) });
  n.on('click', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  n.show(); return true;
});

/* Mac Calendar (macOS only). The scripts are fixed here; the page only passes dates and event data. */
function osa(script) {
  return new Promise((resolve, reject) => {
    const p = spawn('osascript', ['-l', 'JavaScript', '-'], { timeout: 180000 });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve(out.trim()) : reject(new Error((err || 'Calendar didn\u2019t answer').slice(0, 300))));
    p.stdin.end(script);
  });
}
ipcMain.handle('vb:macPull', async (e, arg) => {
  if (!fromApp(e) || process.platform !== 'darwin') throw new Error('unavailable');
  const from = Number(arg?.from), to = Number(arg?.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 4e10) throw new Error('Bad date range');
  const js = `const C=Application('Calendar');const a=new Date(${from}),b=new Date(${to});const out=[];
C.calendars().forEach(c=>{let n='';try{n=c.name()}catch(e){return}if(n==='Vibling')return;try{const q=c.events.whose({_and:[{startDate:{_greaterThan:a}},{startDate:{_lessThan:b}}]});
const t=q.summary(),s=q.startDate(),e=q.endDate(),l=q.alldayEvent(),u=q.uid();for(let i=0;i<t.length&&i<600;i++)out.push({cal:n,title:t[i],s:s[i].getTime(),e:e[i].getTime(),all:l[i],id:u[i]})}catch(x){}});JSON.stringify(out)`;
  return JSON.parse((await osa(js)) || '[]');
});
ipcMain.handle('vb:macPush', async (e, list) => {
  if (!fromApp(e) || process.platform !== 'darwin') throw new Error('unavailable');
  if (!Array.isArray(list)) throw new Error('Bad data');
  const data = list.slice(0, 1500).map(x => ({ t: String(x?.t || '').slice(0, 200), s: Number(x?.s), e: Number(x?.e), a: !!x?.a }))
    .filter(x => Number.isFinite(x.s) && Number.isFinite(x.e) && x.e >= x.s);
  const js = `const C=Application('Calendar');let c=C.calendars.whose({name:'Vibling'})();if(!c.length){try{C.Calendar({name:'Vibling'}).make()}catch(e){C.calendars.push(C.Calendar({name:'Vibling'}))}c=C.calendars.whose({name:'Vibling'})()}c=c[0];
const old=c.events();for(let i=old.length-1;i>=0;i--){try{C.delete(old[i])}catch(e){}}
const D=${JSON.stringify(data)};D.forEach(x=>{c.events.push(C.Event({summary:x.t,startDate:new Date(x.s),endDate:new Date(x.e),alldayEvent:x.a}))});String(D.length)`;
  return Number(await osa(js)) || 0;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId('app.vibling.desktop');
    for (const port of PORTS) { try { await serve(port); origin = 'http://localhost:' + port; break; } catch (e) {} }
    if (!origin) { const { dialog } = require('electron'); dialog.showErrorBox('Vibling', 'Vibling couldn\u2019t start because another program is using its port. Close other copies of Vibling and try again.'); app.quit(); return; }
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
