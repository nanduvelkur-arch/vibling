#!/usr/bin/env bash
# Builds the public website into site/:
#   site/          Vibling (the React app in app/), the main site
#   site/classic/  the classic single-file site (web/), with its policy pages, cash flow, forum and owner settings
#   site/next/     a redirect, so old /next/ links land on the main site
# Used by GitHub Pages (.github/workflows/pages.yml), Vercel (vercel.json) and the desktop app (desktop/copy-web.js).
# Pass --skip-tests to build without running the test suite.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "${1:-}" = "--skip-tests" ] || node --test scripts/test-api.cjs scripts/test-forum.cjs scripts/test-desktop.cjs
(cd app && { [ -d node_modules ] || npm ci; } && { [ "${1:-}" = "--skip-tests" ] || npm test; } && npm run build)
rm -rf site
cp -r app/dist site
mkdir -p site/classic site/next
cp -r web/. site/classic/
rm -rf site/classic/next
# The desktop app reads the owner's published settings from here to find the live website.
cp web/site.json site/site.json
cat > site/next/index.html <<'HTML'
<!doctype html><meta charset="utf-8"><title>Vibling</title>
<meta name="robots" content="noindex">
<script>location.replace('../'+location.hash)</script>
<meta http-equiv="refresh" content="0; url=../">
<p>Vibling has moved to the <a href="../">main page</a>.</p>
HTML
echo "Built site/"
