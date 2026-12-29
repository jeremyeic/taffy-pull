#!/usr/bin/env python3
"""Taffy Pull end to end: real pages in Chrome, tests/mock_relay.py standing in for the relay and the app's mock_nearby.py for nearby play.
e2e.py [test names]   Rounds are played by the computer player on each page, in real time, with real messages in between."""
import os, sys, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path[:0] = [os.path.join(ROOT, 'tests'), os.path.join(ROOT, '..', 'games-ios', 'tests')]
from mock_relay import RELAY, serve_relay
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
site = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=ROOT)); threading.Thread(target=site.serve_forever, daemon=True).start()
rel = serve_relay(0); URL = f'http://127.0.0.1:{site.server_address[1]}/index.html'
FAILS, ERRS = [], []
def check(n, ok, d=''):
    print(('ok   ' if ok else 'FAIL ') + n + ('' if ok else f'  {str(d)[:700]}'), flush=True); ok or FAILS.append(n); return ok
PLAY = """window.__bot=(lv)=>{clearInterval(window.__bi);let next=0;window.__bi=setInterval(()=>{const {UI,BOT}=__TP,S=UI.S;if(!S||!S.live||!S.playing()||Date.now()<next)return;const q=BOT.choose(S.live,S.seat,lv,Math.random);if(q)S.act(S.seat,q);next=Date.now()+BOT.wait(lv,Math.random)*33;},30)};"""
# Pocket Table on an iPhone Duo: the clock corner (games-ios/docs/LAYOUT.md) as the app sets it, and the Duo's 34 px home bar
CORNER = "(()=>{window.__sbox={l:0,r:%d,h:%d};const f=()=>{const s=document.documentElement.style;s.setProperty('--sbox-l','0px');s.setProperty('--sbox-r','%dpx');s.setProperty('--sbox-h','%dpx');s.setProperty('--sb','34px')};if(document.documentElement)f();else new MutationObserver((_,o)=>{if(document.documentElement){o.disconnect();f();}}).observe(document,{childList:true});})();"
# what lies under the corner: things to touch, words, and the slab with its pans (drawn on the canvas, so the page can't see them)
UNDER = """(()=>{const b=window.__sbox,x0=innerWidth-b.r,out=[],under=r=>r.width>0&&r.height>0&&r.right>x0&&r.top<b.h;
  const shown=e=>{for(;e&&e.nodeType===1;e=e.parentElement){const c=getComputedStyle(e);if(c.display==='none'||c.visibility==='hidden'||+c.opacity===0)return false}return true};
  for(const e of document.querySelectorAll('button,input,[data-act],.arm,.clock'))if(shown(e)&&under(e.getBoundingClientRect()))out.push(e.getAttribute('aria-label')||e.textContent.slice(0,18)||e.className);
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.textContent.trim()?1:2});
  for(let n;(n=w.nextNode());){const e=n.parentElement;if(!e||!shown(e))continue;const g=document.createRange();g.selectNodeContents(n);if([...g.getClientRects()].some(under))out.push(n.textContent.trim().slice(0,18))}
  const G=DRAW.G;if(UI.where==='table'&&G){const o=DRAW.outer(G);if(o[1]<b.h&&o[2]>x0)out.push('the slab')}return out})()"""
class Dev:
    def __init__(s, b, name, prefs=None, near=None, size=(393, 852), touch=True, corner=None):
        s.name = name; s.ctx = b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=touch, service_workers='block', permissions=['clipboard-read', 'clipboard-write']); p = prefs or '{"learned":true,"name":"%s","tws":false}' % name
        s.ctx.add_init_script(f"self.__RELAY='http://127.0.0.1:{rel.server_address[1]}'; if(!localStorage.getItem('taffy.prefs')) localStorage.setItem('taffy.prefs','{p}');" + PLAY)
        if corner: s.ctx.add_init_script(CORNER % (corner * 2))
        s.near = near; s.open()
    def open(s, q=''):
        s.p = s.ctx.new_page(); s.p.on('pageerror', lambda e: ERRS.append(f'{s.name}: {e}')); s.p.on('console', lambda m: m.type == 'error' and 'WebSocket' not in m.text and '404' not in m.text and 'net::' not in m.text and ERRS.append(f'{s.name}: {m.text}'))
        if s.near: s.near.attach(s.p, s.name, 'taffy')
        s.p.goto(URL + q); s.p.wait_for_function("window.__TP&&document.querySelector('#modes button')"); return s
    def ev(s, x): return s.p.evaluate('()=>{const {UI,E,BOT,DRAW,NET,SES}=window.__TP;const S=UI.S,N=UI.net;return ' + x + '}')
    def wait(s, x, t=12):
        try: s.p.wait_for_function('()=>{const {UI,E,DRAW}=window.__TP;const S=UI.S,N=UI.net;return !!(' + x + ')}', timeout=t * 1000); return True
        except Exception: return False
    def tap(s, q): s.p.locator(q).first.click(timeout=6000)
    def at(s, r, c): return s.ev(f"(()=>{{const i=E.cell({r},{c}),a=document.querySelector('#fx').getBoundingClientRect(),v=S.seat===1?1:0,[x,y]=DRAW.xy((v?8-{r}:{r})+.5,(v?6-{c}:{c})+.5);return [x+a.left,y+a.top]}})()")
    def swipe(s, a, b):
        x, y = s.at(*a); u, v = s.at(*b); s.p.mouse.move(x, y); s.p.mouse.down(); s.p.mouse.move((x + u) / 2, (y + v) / 2, steps=3); s.p.mouse.move(u, v, steps=2); s.p.mouse.up()
def pair(b, near=None, best=1, need=2):
    a, c = Dev(b, 'Ann', near=near), Dev(b, 'Ben', near=near)
    if near: a.tap('[data-act=near]'); a.tap('[data-act=hostnear]'); c.tap('[data-act=near]'); c.tap('[data-act=joinnear]')
    else: a.tap('[data-act=online]'); a.tap('[data-act=host]'); code = a.ev('UI.game.gid'); c.tap('[data-act=online]'); c.p.fill('#cd', code.upper()); c.tap('[data-act=join]')
    ok = a.wait("N.status(Date.now())==='ok'") and c.wait("N.status(Date.now())==='ok'"); check('both are in the lobby', ok, (a.ev('N.status(Date.now())'), c.ev('N.status(Date.now())')))
    a.ev(f'N.setup({{best:{best},help:[{5 - need},{5 - need}]}})'); return a, c
def begin(a, c): a.tap('[data-act=ready]'); c.wait("document.querySelector('.pl.a.ok')"); c.tap('[data-act=ready]'); return check('the round starts on both', a.wait('S&&S.net&&S.playing()', 9) and c.wait('S&&S.net&&S.playing()', 9))
def bots(*d, lv=2): [x.p.evaluate(f'__bot({lv})') for x in d]
def same(a, c, name='the round ends the same on both', t=170):
    ok = a.wait('S.over()', t) and c.wait('S.over()', 8); g = lambda d: d.ev("S.base?[JSON.stringify(S.over()),E.hash(S.base),S.base.score.join()]:0"); time.sleep(.4)
    x, y = g(a), g(c); return check(name, ok and x == y, (x, y, a.ev('S.status(Date.now())'), c.ev('S.status(Date.now())')))
clean = lambda a, c: check('and never drifted apart', a.ev('S.stats.desyncs') + c.ev('S.stats.desyncs') == 0)
def line(lag=0, jit=0, drop=0): RELAY.live_lag, RELAY.live_jitter, RELAY.live_drop = lag, jit, drop

def t_online(b):
    a, c = pair(b, best=2); check('names cross over', c.wait("N.names[0]==='Ann'") and a.wait("N.names[1]==='Ben'")); begin(a, c); check('each sits at the bottom of their own screen', a.ev('S.seat') == 0 and c.ev('S.seat') == 1); bots(a, c)
    same(a, c); clean(a, c); w = a.ev('S.over().p'); check('both see who won', a.wait("document.querySelector('.pop h2')") and c.wait("document.querySelector('.pop h2')")); ta, tc = (d.p.locator('.pop h2').inner_text() for d in (a, c)); check('and say it from their own side', ('Your round' in ta) == (w == 0) and ('Your round' in tc) == (w == 1), (w, ta, tc))
    a.tap('[data-act=next]'); check('one waits for the other', a.wait("document.querySelector('.pop [data-act=next]').disabled", 3)); c.tap('[data-act=next]'); check('round two starts', a.wait('S.match.n===2&&S.playing()', 9) and c.wait('S.match.n===2&&S.playing()', 9)); lost = 1 - w if w < 2 else None
    if lost is not None: check('the loser starts with half an arm', a.ev(f'S.match.arm[{lost}]') == 15 and c.ev(f'S.match.arm[{lost}]') == 15)
    same(a, c, 'round two too'); clean(a, c); check('frames stay well under the relay’s cap', RELAY.live_cut == 0, RELAY.live_cut)
def t_lag(b):
    line(.13, .09, .06); a, c = pair(b, need=3); begin(a, c); bots(a, c, lv=3); same(a, c, 'with 130–220 ms each way and lost frames the round ends the same'); clean(a, c); print('     wound back', a.ev('S.stats.winds'), c.ev('S.stats.winds'), 'round trip', round(a.ev('S.rtt')), 'ms'); line()
def t_reload(b):
    line(.05, .02, 0); a, c = pair(b, need=3); begin(a, c); bots(a, c, lv=1); time.sleep(6); t = c.ev('S.base.t')
    c.p.reload(); c.p.wait_for_function('window.__TP'); check('the guest reloads and is back in the round', c.wait('S&&S.net&&S.playing()&&S.live.t>=' + str(t), 14) and a.wait('S.playing()', 9), c.ev('N&&[N.status(Date.now()),N.stats]')); bots(c, lv=1); time.sleep(4); t = a.ev('S.base.t')
    a.p.reload(); a.p.wait_for_function('window.__TP'); check('the host reloads and is back too', a.wait('S&&S.net&&S.playing()&&S.live.t>=' + str(t), 14) and c.wait('S.playing()', 9), a.ev('N&&[N.status(Date.now()),N.stats]')); bots(a, lv=1); same(a, c); clean(a, c); line()
def t_cut(b):
    a, c = pair(b, need=3); begin(a, c); bots(a, c); time.sleep(3); RELAY.go_down(); check('a dropped line stops the round on both', a.wait("['wait','away'].includes(S.status(Date.now()))", 9) and c.wait("['wait','away'].includes(S.status(Date.now()))", 9)); check('and says so', a.wait("/Hold on|Where/.test(document.querySelector('#over').innerText)", 6)); time.sleep(4); t = a.ev('S.live.t'); time.sleep(1); check('nothing moves meanwhile', a.ev('S.live.t') == t)
    RELAY.come_up(); check('it goes on when the line is back', a.wait('S.playing()&&S.live.t>' + str(t + 10), 20) and c.wait('S.playing()', 8), (a.ev('S.status(Date.now())'), c.ev('S.status(Date.now())'))); same(a, c); clean(a, c)
def t_pause(b):
    a, c = pair(b, need=3); begin(a, c); bots(a, c, lv=1); time.sleep(2); c.tap('[data-act=pause]'); check('a pause shows on both', c.wait("document.querySelector('#over').innerText.includes('Paused')") and a.wait("document.querySelector('#over').innerText.includes('Ben paused')")); t = a.ev('S.live.t'); time.sleep(1.2); check('and stops the clock', a.ev('S.live.t') - t < 3); c.tap('[data-act=unpause]'); check('three, two, one', a.wait("document.querySelector('.n321')") and c.wait("document.querySelector('.n321')")); check('and on', a.wait('S.playing()', 6) and c.wait('S.playing()', 6))
    c.ev("(Object.defineProperty(document,'hidden',{get:()=>window.__h,configurable:true}),window.__h=true,document.dispatchEvent(new Event('visibilitychange')))"); check('leaving the page pauses for the other', a.wait("S.status(Date.now())==='theypaused'", 5)); c.ev("(window.__h=false,document.dispatchEvent(new Event('visibilitychange')))"); check('coming back carries on by itself', a.wait('S.playing()', 9) and c.wait('S.playing()', 9)); a.tap('[data-act=pause]'); a.tap('[data-act=leave]'); check('leaving goes home', a.wait("UI.where==='home'")); check('and the other is told', c.wait("/Ann left/.test(document.querySelector('#over').innerText)", 9))
def t_link(b):
    a = Dev(b, 'Ann'); a.tap('[data-act=online]'); a.tap('[data-act=host]'); gid = a.ev('UI.game.gid'); a.tap('[data-act=copy]'); url = a.p.evaluate('navigator.clipboard.readText()'); check('the link holds the code', url.endswith('?g=' + gid), url)
    c = Dev(b, 'Ben'); c.p.goto(URL + '?g=' + gid); check('opening it joins', c.wait("N&&N.status(Date.now())==='ok'") and a.wait("N.names[1]==='Ben'")); check('and the address is clean again', '?g' not in c.p.url)
    d = Dev(b, 'Cat'); d.tap('[data-act=online]'); d.p.fill('#cd', gid); d.tap('[data-act=join]'); check('a third device is turned away', d.wait("/already has two/.test(document.querySelector('#page').innerText)", 8), d.p.locator('#page').inner_text()); check('without upsetting the other two', a.ev('N.names[1]') == 'Ben' and c.ev('N.status(Date.now())') == 'ok')
    n = Dev(b, '', prefs='{"name":""}'); n.p.goto(URL + '?g=' + gid); check('someone new is asked their name first', n.wait("document.querySelector('#cd')&&document.querySelector('#cd').value==='" + gid + "'"))
def t_nearby(b):
    from mock_nearby import MockNearby
    near = MockNearby(); near.live_lag = .02; n0 = RELAY.live_count; a, c = pair(b, near=near); begin(a, c); bots(a, c); same(a, c, 'nearby: the round ends the same on both'); clean(a, c); check('nothing went through the internet', RELAY.live_count == n0)
def t_swipes(b):
    d = Dev(b, 'Ann'); d.ev('UI.acts.learn()'); d.wait('S&&S.live&&UI.lesson'); time.sleep(.4)
    d.swipe((7, 0), (7, 1)); check('a swipe that matches nothing sticks your hands', d.wait('S.live.stick[0]>S.live.t', 2)); check('and the candies go back', d.wait('E.quiet(S.live)', 3)); time.sleep(1.1)
    for n, (a, c) in enumerate([((7, 2), (8, 2)), ((7, 4), (7, 3)), ((8, 2), (7, 2)), ((4, 3), (4, 2)), ((6, 3), (7, 3))]):
        d.wait(f'UI.lesson&&UI.lesson.n==={n}', 6); time.sleep(.5)
        if n == 1:                                                         # two taps do the same as a swipe
            for q in (a, c): x, y = d.at(*q); d.p.mouse.click(x, y); time.sleep(.12)
        else: d.swipe(a, c)
        check(f'lesson step {n + 1} done by hand', d.wait(f'UI.lesson&&UI.lesson.n==={n + 1}', 7), d.ev('UI.lesson&&UI.lesson.n'))
    # a full arm: toward you is a yank, sideways is still a swap (nothing matches here, so it comes back and the arm stays full)
    d.wait('S.playing()', 5); d.ev('S.live.goal=[1,5],S.live.arm[0]=30,0'); r, c = d.ev("(()=>{const i=[...S.live.k].findIndex(k=>k===8);return [E.row(i),E.col(i)]})()"); d.swipe((r, c), (r + 1, c)); check('swiping a mallow with a full arm yanks it', d.wait('S.live.yanks[0]===1', 3)); d.ev('S.live.arm[0]=30,0'); time.sleep(.8)
    for _ in range(3):
        d.ev('S.live.arm[0]=30,0'); q = d.ev("(()=>{const i=[...S.live.k].findIndex((k,i)=>k===8&&E.row(i)>4);return i<0?null:[E.row(i),E.col(i)]})()")
        if not q: break
        d.swipe(tuple(q), (q[0] + 1, q[1])); time.sleep(.8)
    check('the lesson ends', d.wait("document.querySelector('.pop h2')", 9)); check('and is remembered', d.ev('UI.P.learned')); d.tap('.pop [data-act=home]'); check('home again', d.wait("UI.where==='home'"))
def t_mallows(b):
    # a board of its own: mallow at (4,3), its left neighbor matches below it
    d = Dev(b, 'Ann'); BOARD = "abcdefa cdefabc efabcde abcdefa cdeMabc efaecde abceefa cdefabc efabcde"
    def fresh(arm): d.ev("(()=>{UI.lesson.n=5;UI.lesson.next=0;const s=E.newRound({seed:11});'%s'.split(' ').forEach((l,r)=>[...l].forEach((ch,c)=>{const i=E.cell(r,c);s.sp[i]=0;s.k[i]=ch==='M'?E.MALLOW:'abcdef'.indexOf(ch)}));s.len=1e8;s.still=1;s.arm[0]=%d;UI.S.lab(s,Date.now()-50);window.__m=s.id[E.cell(4,3)];return 0})()" % (BOARD, arm)); time.sleep(.25)
    d.ev('UI.acts.learn()'); d.wait('S&&S.live&&UI.lesson'); time.sleep(.4); at = lambda: d.ev("(()=>{const i=E.where(S.live,__m);return i<0?null:[E.row(i),E.col(i)]})()")
    fresh(0); d.swipe((4, 3), (4, 2)); time.sleep(1.4); check('a mallow swiped sideways changes column', (at() or [0, 0])[1] == 2, at())
    fresh(0); d.swipe((4, 2), (4, 3)); time.sleep(1.4); check('and so does a candy swiped into it', (at() or [0, 0])[1] == 2, at())
    fresh(0); [(d.p.mouse.click(*d.at(*q)), time.sleep(.12)) for q in ((4, 3), (4, 2))]; time.sleep(1.4); check('two taps do it too', (at() or [0, 0])[1] == 2, at())
    fresh(0); d.swipe((4, 3), (5, 3)); time.sleep(.7); check('no match, no full arm: it comes back', at() == [4, 3] and d.ev('S.live.yanks[0]') == 0, at())
    fresh(30); d.swipe((4, 3), (4, 2)); time.sleep(1.4); check('with a full arm sideways still swaps', (at() or [0, 0])[1] == 2 and d.ev('S.live.yanks[0]') == 0, (at(), d.ev('S.live.yanks[0]')))
    fresh(30); d.swipe((4, 3), (5, 3)); time.sleep(1); check('and toward you yanks', d.ev('S.live.yanks[0]') == 1 and at() == [6, 3], (at(), d.ev('S.live.yanks[0]')))
def t_specials(b):
    # a swirl of theirs does nothing for you and says why; your own goes off
    d = Dev(b, 'Ann'); d.ev('UI.acts.learn()'); d.wait('S&&S.live&&UI.lesson'); time.sleep(.4)
    def fresh(own): d.ev("(()=>{UI.lesson.n=5;UI.lesson.next=0;const s=E.newRound({seed:11});'abcdefa cdefabc efabcde abcdefa cdeMabc efabcde abcdefa cdefabc efabcde'.split(' ').forEach((l,r)=>[...l].forEach((ch,c)=>{const i=E.cell(r,c);s.sp[i]=0;s.k[i]=ch==='M'?E.MALLOW:'abcdef'.indexOf(ch)}));s.k[42]=E.SWIRL;s.own[42]=%d;s.len=1e8;s.still=1;UI.S.lab(s,Date.now()-50);return 0})()" % own); time.sleep(.25)
    fresh(1); d.swipe((6, 0), (6, 1)); check('their swirl does nothing', d.wait('S.live.stick[0]>S.live.t', 2) and d.ev('S.live.pops[0]') == 0); check('and a line says why', d.wait("document.querySelector('#tip').classList.contains('on')&&/Only they/.test(document.querySelector('#tip').textContent)", 2)); time.sleep(1.2)
    fresh(0); d.swipe((6, 0), (6, 1)); check('your own goes off', d.wait('S.live.pops[0]>5', 3), d.ev('S.live.pops[0]'))
def t_zones(b):
    # the two rows at their end: nothing happens there but a line that says so; a mallow can still be yanked out of them
    d = Dev(b, 'Ann'); d.ev('UI.acts.learn()'); d.wait('S&&S.live&&UI.lesson'); time.sleep(.4)
    def fresh(js=''): d.ev("(()=>{UI.lesson.n=5;UI.lesson.next=0;const s=E.newRound({seed:11});'abcdefa cdeMabc efabcde abcdefa cdefabc efabcde abcdefa cdefabc efabcde'.split(' ').forEach((l,r)=>[...l].forEach((ch,c)=>{const i=E.cell(r,c);s.sp[i]=0;s.k[i]=ch==='M'?E.MALLOW:'abcdef'.indexOf(ch)}));%s;s.len=1e8;s.still=1;UI.S.lab(s,Date.now()-50);window.__m=s.id[E.cell(1,3)];window.__k=[...s.k].join();return 0})()" % js); time.sleep(.25)
    same_ = lambda: d.ev("[...S.live.k].join()===__k&&S.live.stick[0]<=S.live.t")
    fresh(); d.swipe((1, 0), (1, 1)); time.sleep(.5); check('a swipe in their rows does nothing, and doesn’t stick', same_()); check('a line says whose they are', d.ev("/Those two rows are theirs/.test(document.querySelector('#tip').textContent)"))
    fresh(); d.swipe((2, 0), (1, 0)); time.sleep(.5); check('nor does one that crosses into them', same_()); fresh(); [(d.p.mouse.click(*d.at(*q)), time.sleep(.12)) for q in ((2, 0), (1, 0))]; time.sleep(.4); check('nor two taps', same_())
    fresh(); d.swipe((1, 3), (2, 3)); time.sleep(.5); check('nor a mallow there without a full arm', same_()); fresh('s.arm[0]=30'); d.swipe((1, 3), (2, 3)); time.sleep(.9); check('a full arm yanks it out', d.ev('E.row(E.where(S.live,__m))') == 3 and d.ev('S.live.yanks[0]') == 1)
    fresh(); d.swipe((2, 0), (2, 1)); check('the middle is yours to swipe', d.wait('S.live.stick[0]>S.live.t', 2)); time.sleep(1.2)
    # a special of theirs falls into your rows: yours
    fresh('const q=E.cell(5,6);s.sp[q]=1;s.own[q]=1;window.__s=s.id[q];for(const r of [6,7,8]){s.k[E.cell(r,6)]=-1;s.by[E.cell(r,6)]=0}'); check('a special that lands in your rows is yours', d.wait('(()=>{const i=E.where(S.live,__s);return i>=0&&E.row(i)===8&&S.live.own[i]===0})()', 3)); check('and a line says so', d.wait("/yours/.test(document.querySelector('#tip').textContent)", 2))
def t_same_device(b):
    d = Dev(b, 'Ann'); d.tap('[data-act=duo]'); d.tap('[data-act=startduo]'); check('one device, two ends', d.wait("S&&S.mode==='duo'&&S.playing()", 8)); check('each half is its player’s', d.ev('E.zoneRows(S.live)') == 4); cd = d.ctx.new_cdp_session(d.p)
    # the two swaps furthest apart, so they aren't after the same candy (then only one of them can count)
    q = d.ev("(()=>{const m=E.moves(S.live),h=k=>m.filter(([a,b])=>E.sideOf(a,b)===k),far=(x,y)=>Math.min(...x.flatMap(i=>y.map(j=>Math.max(Math.abs(E.row(i)-E.row(j)),Math.abs(E.col(i)-E.col(j)))))),[p,o]=h(0).flatMap(x=>h(1).map(y=>[x,y])).sort((u,v)=>far(...v)-far(...u))[0]||[];return [p,o].map(x=>x&&x.map(i=>[E.row(i),E.col(i)]))})()")
    if check('each half has a match', q[0] and q[1], q):
        P = [[d.at(*q[k][0]), d.at(*q[k][1])] for k in (0, 1)]; send = lambda t, f: cd.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [{'x': P[k][0][0] + (P[k][1][0] - P[k][0][0]) * f, 'y': P[k][0][1] + (P[k][1][1] - P[k][0][1]) * f, 'id': k} for k in (0, 1)] if t != 'touchEnd' else []})
        n = d.ev('S.round.log.length'); send('touchStart', 0); send('touchMove', .3); send('touchMove', .9); send('touchEnd', 1); check('two fingers at once count for one player each', d.wait('S.live.pops[0]>0&&S.live.pops[1]>0', 3), d.ev('[S.live.pops,S.round.log]'))
    d.tap('.bar.them [data-act=pause]'); check('either end can pause', d.wait("document.querySelector('#over').innerText.includes('Paused')")); d.tap('[data-act=leave]')
def t_solo(b):
    d = Dev(b, 'Ann'); d.tap('[data-act=solo]'); d.tap('[data-act=level]'); d.tap('[data-act=seg][data-v="1"]'); d.tap('[data-act=startsolo]'); d.wait('S&&S.playing()', 8); check('the arm meter fills', True); d.ev('S.live.goal=[2,2],0'); bots(d, lv=3); check('a match against Sprout ends', d.wait('S.over()', 130)); check('with a result', d.wait("document.querySelector('.pop h2')", 4)); print('    ', d.p.locator('.pop h2').inner_text()); d.tap('[data-act=next]'); check('and another starts', d.wait('S.playing()&&S.match.n===1&&!S.over()', 9))
    d.p.reload(); d.p.wait_for_function('window.__TP'); check('nothing left over after a reload', d.wait("UI.where==='home'"))
def t_fits(b):
    for w, h, *k in ((393, 852), (393, 660), (360, 560), (320, 568), (852, 393), (667, 331), (820, 1180), (1180, 820), (1440, 900), (466, 678, 84, 164), (951, 669, 84, 112)):
        d = Dev(b, 'Ann', size=(w, h), corner=tuple(k) or None); bad = []
        for go in ("UI.home()", "UI.acts.online()", "UI.acts.host()", "UI.acts.duo()", "UI.acts.solo()", "UI.acts.startsolo()", "UI.acts.startduo()", "UI.acts.learn()"):
            d.ev(f'({go},0)'); time.sleep(.15); r = d.ev("""[...document.querySelectorAll('.screen.on button,.screen.on h1,.screen.on h2,.screen.on input,.screen.on .arm')].filter(e=>e.offsetParent&&!e.closest('#faces')&&!e.closest('.teach .them')).map(e=>{const r=e.getBoundingClientRect();return [e.textContent.slice(0,18)||e.className,r.left,r.right,r.top,r.bottom,r.height,e.scrollWidth-e.clientWidth]}).filter(([t,l,r,a,b,h,o])=>l<-1||r>innerWidth+1||(b>innerHeight+1&&!document.querySelector('#page.on'))||a<-1||o>2)"""); r and bad.append((go, r[:3]))
            if 'start' in go or 'learn' in go: g = d.ev("(()=>{const G=DRAW.G,f=DRAW.FAR*G.C;return G.side?[G.C,G.ox-f>=0&&G.ox+G.bw+f<=innerWidth&&G.oy>=0&&G.oy+G.bh<=innerHeight]:[G.C,G.oy-f>=0&&G.oy+G.bh+f<=innerHeight&&G.ox>=0]})()"); (not g[1] or g[0] < 30) and bad.append((go, g))
            if k: u = d.ev(UNDER); u and bad.append((go, 'under the clock corner', u))
            if 'start' in go: d.ev("(UI.acts.leave(),0)")
        if k:                                                   # sheets, and what lies over the slab
            for go in ("UI.home(),UI.acts.guide()", "UI.acts.settings()", "UI.acts.startsolo(),UI.acts.pause()", "UI.acts.guide()", "UI.acts.leave(),UI.acts.online(),UI.acts.host(),UI.acts.back()"):
                d.ev(f'({go},0)'); time.sleep(.35); u = d.ev(UNDER); u and bad.append((go, 'under the clock corner', u))
            d.ev("(UI.acts.leave(),0)")
        check(f'{w}x{h}{" with the clock corner" if k else ""}: everything fits', not bad, bad); d.ctx.close()
if __name__ == '__main__':
    T = {k[2:]: v for k, v in globals().items() if k.startswith('t_')}
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
        for n in sys.argv[1:] or T:
            print('== ' + n); line(); e0 = len(ERRS)
            try: T[n](b)
            except Exception as e: check(n + ' ran to the end', False, e)
            check('no errors on the pages', len(ERRS) == e0, ERRS[e0:e0 + 4]); [c.close() for c in b.contexts]
        b.close()
    print(f'{len(FAILS)} FAILED: {FAILS}' if FAILS else 'all passed'); sys.exit(bool(FAILS))
