#!/usr/bin/env bash
# Builds the iPhone (web) version from the same files as the APK. GitHub Pages serves docs/. Usage: ./web.sh [folder]
set -euo pipefail
OUT="$(realpath -m "${1:-$(dirname "$0")/docs/app}")"; cd "$(dirname "$0")"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r app/assets/. "$OUT/"; cp web/{native.js,strings.js,web.css,manifest.webmanifest,icon-180.png,icon-192.png,icon-512.png} "$OUT/"
VER=$(grep -oP 'versionName="\K[^"]+' app/AndroidManifest.xml) OUT="$OUT" python3 - <<'PY'
import hashlib, json, os, re
out, ver = os.environ['OUT'], os.environ['VER']
def edit(name, *pairs):
    p = os.path.join(out, name); s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert s.count(a) == 1, (name, a)
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)
old = re.search(r'http-equiv="Content-Security-Policy" content="[^"]*"', open(out + '/index.html', encoding='utf-8').read()).group(0)
# connect-src 'none': the page cannot send readings to any server
edit('index.html',
  (old, '''http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"'''),
  ('initial-scale=1"', 'initial-scale=1, viewport-fit=cover"'),
  ('<link rel="stylesheet" href="style.css">', '''<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="web.css">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<meta name="description" content="A free blood pressure diary for iPhone and iPad. No ads, no account.">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="BP Diary">
<meta name="theme-color" content="#ffffff">
<meta name="referrer" content="no-referrer">'''),
  ('<script src="core.js"></script>', '<script src="strings.js"></script>\n<script src="native.js"></script>\n<script src="core.js"></script>'))
edit('native.js', ('__VERSION__', ver))
files = sorted(os.path.relpath(os.path.join(d, f), out) for d, _, fs in os.walk(out) for f in fs)
h = hashlib.sha256(open('web/sw.js', 'rb').read())
for f in files: h.update(f.encode()); h.update(open(os.path.join(out, f), 'rb').read())
sw = open('web/sw.js', encoding='utf-8').read().replace('__HASH__', h.hexdigest()[:12]).replace('__FILES__', json.dumps(['./'] + [f for f in files if f != 'index.html' and not f.endswith('.txt')]))
open(out + '/sw.js', 'w', encoding='utf-8').write(sw)
PY
echo "Web version: $OUT"
