// Copies the web app (../web) into this folder so it ships inside the desktop app.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'web');
const dst = path.join(__dirname, 'web');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: p => !/platform\.part\.js$|\.DS_Store$/.test(p) });
console.log('Copied web app into', dst);
