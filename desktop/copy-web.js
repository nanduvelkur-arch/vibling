// Copies the website into this folder so it ships inside the desktop app.
// It uses the built site (../site, made by scripts/build-site.sh): the new Vibling at the root and the
// classic site at /classic/. Without a built site it builds one first, if bash is available.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const src = path.join(root, 'site');
const dst = path.join(__dirname, 'web');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  execFileSync('bash', [path.join(root, 'scripts', 'build-site.sh'), '--skip-tests'], { stdio: 'inherit', cwd: root });
}
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: p => !/\.DS_Store$/.test(p) });
console.log('Copied website into', dst);
