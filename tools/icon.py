#!/usr/bin/env python3
"""Draws src/icon.png (1024) from the game's own pictures. Build first; run with ../games-ios/.venv/bin/python tools/icon.py, then build again."""
import base64, os, sys; R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(R, 'tests')); os.chdir(R)
from shot import shoot, site
from playwright.sync_api import sync_playwright
JS = """()=>{const {DRAW}=__TP,N=1024,c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');
 const t=document.createElement('canvas');t.width=t.height=N;const k=t.getContext('2d');DRAW.hero(k,N/devicePixelRatio,N/devicePixelRatio,1000,{x:0,y:-8/devicePixelRatio,vx:0,held:false,z:640/devicePixelRatio});
 const b=g.createLinearGradient(0,0,N,N);b.addColorStop(0,'#fff3d6');b.addColorStop(.5,'#ffd9b8');b.addColorStop(1,'#ffb79a');g.fillStyle=b;g.fillRect(0,0,N,N);g.fillStyle='rgba(255,255,255,.45)';g.beginPath();g.moveTo(170,0);g.lineTo(390,0);g.lineTo(-10,N);g.lineTo(-230,N);g.fill();g.beginPath();g.moveTo(480,0);g.lineTo(610,0);g.lineTo(210,N);g.lineTo(80,N);g.fill();
 g.shadowColor='rgba(120,40,30,.35)';g.shadowBlur=40;g.shadowOffsetY=22;g.drawImage(t,0,0);return c.toDataURL('image/png')}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu']); pg = b.new_page(device_scale_factor=2); pg.goto(f'http://127.0.0.1:{site.server_address[1]}/index.html'); pg.wait_for_function("window.__TP&&document.querySelector('#modes button')")
    open('src/icon.png', 'wb').write(base64.b64decode(pg.evaluate(JS).split(',')[1])); b.close()
