#!/usr/bin/env python3
"""Two browsers play one round on the live website, through the live relay. ../games-ios/.venv/bin/python tests/live.py [address]"""
import sys, time; from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'https://jeremyeic.github.io/taffy-pull/'
BOT = "(()=>{const {UI,BOT}=__TP;let n=0;setInterval(()=>{const S=UI.S;if(!S||!S.live||!S.playing()||Date.now()<n)return;const q=BOT.choose(S.live,S.seat,2,Math.random);if(q)S.act(S.seat,q);n=Date.now()+BOT.wait(2,Math.random)*33},30)})()"
bad = 0
def check(n, ok, d=''):
    global bad; bad += not ok; print('ok  ' if ok else 'FAIL', n, d if not ok else '')
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu']); P = []; errs = []; sent = [0]
    def page(name, url):
        c = b.new_context(viewport={'width': 393, 'height': 760}, device_scale_factor=2, has_touch=True); g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e)))
        g.on('websocket', lambda w: w.on('framesent', lambda *_: sent.__setitem__(0, sent[0] + 1))); g.add_init_script("localStorage.getItem('taffy.prefs')||localStorage.setItem('taffy.prefs',JSON.stringify({learned:true,name:'%s'}))" % name); g.goto(url); g.wait_for_function("window.__TP&&document.querySelector('#modes button')"); P.append(g); return g
    a = page('Ann', URL); a.click('[data-act=online]'); a.click('[data-act=host]'); a.wait_for_function("__TP.UI.net"); a.wait_for_timeout(1500); gid = a.evaluate('__TP.UI.game.gid'); print('    code', gid)
    d = page('Ben', URL + '?g=' + gid)
    for g in P: g.wait_for_function("__TP.UI.net&&__TP.UI.net.status(Date.now())==='ok'", timeout=20000)
    check('they find each other', True)
    for g in P: g.wait_for_selector('[data-act=ready]'); g.click('[data-act=ready]')
    for g in P: g.wait_for_function("__TP.UI.S&&__TP.UI.S.playing()", timeout=20000); g.evaluate(BOT)
    t = time.time(); s0 = sent[0]
    for g in P: g.wait_for_function("__TP.UI.S.over()", timeout=260000)
    el = time.time() - t; a.wait_for_timeout(800); r = [g.evaluate("[JSON.stringify(__TP.UI.S.over()),__TP.E.hash(__TP.UI.S.base),__TP.UI.S.stats.desyncs,Math.round(__TP.UI.S.rtt),__TP.UI.S.stats.winds]") for g in P]
    check('the round ends the same on both', r[0][:2] == r[1][:2] and not r[0][2] and not r[1][2], r); check('no page errors', not errs, errs)
    print(f'     round trip {r[0][3]} ms, wound back {r[0][4]} and {r[1][4]} times, {el:.0f} s, {(sent[0]-s0)/el:.1f} frames a second from both together = {(sent[0]-s0)/20:.0f} requests of the daily 100,000'); b.close()
sys.exit(bad)
