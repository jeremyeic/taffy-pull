#!/usr/bin/env python3
"""Pictures of the page: shot.py OUT.png WxH 'js to run first' [ms to wait] ['more js' ms ...]   A plain way to look at any screen."""
import os, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
site = ThreadingHTTPServer(('127.0.0.1', 0), partial(Q, directory=ROOT)); threading.Thread(target=site.serve_forever, daemon=True).start()
def shoot(jobs, prefs='{"learned":true,"name":"Ann"}', scale=2):
    """jobs: [(out, w, h, [(js, ms), ...])]"""
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
        for out, w, h, steps in jobs:
            c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, has_touch=True, service_workers='block'); pg = c.new_page(); pg.on('pageerror', lambda e: print('ERROR', out, e)); pg.on('console', lambda m: m.type == 'error' and print('console', out, m.text))
            pg.add_init_script(f"if(!localStorage.getItem('taffy.prefs'))localStorage.setItem('taffy.prefs','{prefs}')"); pg.goto(f'http://127.0.0.1:{site.server_address[1]}/index.html'); pg.wait_for_function("window.__TP&&__TP.UI.where==='home'&&document.querySelector('#modes button')")
            for js, ms in steps:
                r = pg.evaluate('()=>{const {UI,E,BOT,DRAW,NET,SES,SFX}=window.__TP;' + js + '}') if js else None; r is not None and print(out, r); pg.wait_for_timeout(ms)
            os.makedirs(os.path.dirname(out) or '.', exist_ok=True); pg.screenshot(path=out); c.close()
        b.close()
if __name__ == '__main__':
    a = sys.argv; w, h = map(int, a[2].split('x')); r = a[3:]; shoot([(a[1], w, h, [(r[i], int(r[i + 1]) if i + 1 < len(r) else 500) for i in range(0, len(r), 2)] or [('', 600)])])
