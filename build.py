#!/usr/bin/env python3
"""Build the standalone site from src/ (GitHub Pages serves the repo root): index.html, sw.js, manifest, icons.
The cache name in sw.js changes on every build so devices pick up new versions. Icons need Pillow (../games-ios/.venv/bin/python).
The candies in src/art are baked by tools/art.py from tools/art.html."""
import base64, hashlib, json, os, re, time
ROOT = os.path.dirname(os.path.abspath(__file__)); S = lambda *p: os.path.join(ROOT, 'src', *p); O = lambda f: os.path.join(ROOT, f); rd = lambda *p: open(S(*p), encoding='utf-8').read()
def include(m):
    text = rd(m.group(1)); assert '</script' not in text.lower(), m.group(1); return text
src = re.sub(r'/\*@@INCLUDE ([\w.-]+)@@\*/', include, rd('taffy.src.html')).replace('/*@@STYLE@@*/', rd('style.css'))
art = {f[:-5]: 'data:image/webp;base64,' + base64.b64encode(open(S('art', f), 'rb').read()).decode() for f in sorted(os.listdir(S('art'))) if f.endswith('.webp')}
src = src.replace('/*@@ART@@*/', 'const ART = ' + json.dumps(art) + ';')
version = os.environ.get('TP_VERSION') or time.strftime('%Y%m%d-%H%M') + '-' + hashlib.sha256(src.encode()).hexdigest()[:8]
html = src.replace('@@VERSION@@', version); assert '@@' not in re.sub(r'/\*@@REPORT-BEGIN@@\*/.*?/\*@@REPORT-END@@\*/', '', html, flags=re.S)   # the shared REPORT block (src/report.js) has its own @@ markers
open(O('index.html'), 'w', encoding='utf-8').write(html)
open(O('sw.js'), 'w').write(f"""// Taffy Pull service worker. Pages: network first (so updates arrive), everything else: cache first.
const CACHE = 'taffy-{version}', CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('taffy-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {{
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.hostname.startsWith('game-relay.')) return;
  if (req.mode === 'navigate') {{ e.respondWith(fetch(req).then(r => {{ if (r.ok) {{ const k = r.clone(); caches.open(CACHE).then(c => c.put('index.html', k)); }} return r; }}).catch(() => caches.match('index.html', {{ignoreSearch: true}}))); return; }}
  e.respondWith(caches.open(CACHE).then(async c => {{ const hit = await c.match(req, {{ignoreSearch: url.origin === location.origin}}); if (hit) return hit; const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }}));
}});
""")
json.dump({"name": "Taffy Pull", "short_name": "Taffy Pull", "description": "A live candy tug-of-war for two devices: one slab, no turns, first to bring five mallows home.", "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#ffeedd", "theme_color": "#fff3e4",
  "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]}, open(O('manifest.webmanifest'), 'w'), indent=2)
if os.path.exists(S('icon.png')):
    from PIL import Image
    im = Image.open(S('icon.png')).convert('RGB')
    for name, size in (('icon-512.png', 512), ('icon-192.png', 192), ('apple-touch-icon.png', 180)): im.resize((size, size), Image.LANCZOS).save(O(name), optimize=True)
else: print('no src/icon.png yet: icons skipped')
print('built', version, os.path.getsize(O('index.html')) // 1024, 'KB')
