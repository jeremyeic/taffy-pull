#!/usr/bin/env python3
"""Bake the candies, mallows, pans and slab (sculpted in tools/art.html) into src/art/*.webp, which build.py folds into the page.
Needs Playwright: ../games-ios/.venv/bin/python tools/art.py [names...]   A sheet for looking at goes to shots/art.png."""
import base64, os, sys
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(R, 'src', 'art'); os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(R, 'shots'), exist_ok=True)
S = dict(zoom=1.23, shadow=.55)                       # a candy fills 208 of its 256 pixels: one cell
JOBS = {'c0': (0, 256, 256, S), 'c1': (1, 256, 256, S), 'c2': (2, 256, 256, S), 'c3': (3, 256, 256, S), 'c4': (4, 256, 256, S), 'c5': (5, 256, 256, S), 'swirl': (6, 256, 256, S),
        'mallow': (8, 320, 320, dict(zoom=1.23, shadow=.6)), 'gold': (9, 320, 320, dict(zoom=1.23, shadow=.6)), 'pin': (10, 256, 256, dict(zoom=1.23, shadow=.6)), 'fizz': (11, 256, 256, dict(zoom=1.23, shadow=.25)),
        'pan0': (20, 1120, 152, dict(zoom=1.0, q=.9)), 'pan1': (21, 1120, 152, dict(zoom=1.0, q=.9)), 'slab': (22, 1008, 1296, dict(zoom=1.0, q=.86))}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']); pg = b.new_page(viewport={'width': 1400, 'height': 1000}); pg.on('pageerror', lambda e: print('page:', e)); pg.on('console', lambda m: print('page:', m.text))
    pg.goto('file://' + os.path.join(R, 'tools', 'art.html')); pg.wait_for_function('window.ready', timeout=60000)
    for n in sys.argv[1:] or JOBS:
        i, w, h, o = JOBS[n]; d = pg.evaluate('a => bake(...a)', [i, w, h, o]); raw = base64.b64decode(d.split(',')[1]); open(os.path.join(OUT, n + '.webp'), 'wb').write(raw); print(f'{n:8} {len(raw) / 1024:6.1f} KB')
    f = lambda n: 'data:image/webp;base64,' + base64.b64encode(open(os.path.join(OUT, n + '.webp'), 'rb').read()).decode() if os.path.exists(os.path.join(OUT, n + '.webp')) else ''
    pg.set_content('<body style="margin:0;padding:20px;background:#f3ebe4;width:1360px">' + ''.join(f'<img src="{f(n)}" height=190>' for n in list(JOBS)[:11]) + ''.join(f'<img src="{f(n)}" height=56>' for n in list(JOBS)[:9]) + f'<br><img src="{f("pan0")}" width=660> <img src="{f("pan1")}" width=660><img src="{f("slab")}" height=420>'); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(R, 'shots', 'art.png'), full_page=True); b.close()
