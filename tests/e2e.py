#!/usr/bin/env python3
"""Taffy Pull end to end: real pages in Chrome, tests/mock_relay.py standing in for the relay and the app's mock_nearby.py for nearby play.
e2e.py [test names]   Rounds are played by the computer player on each page, in real time, with real messages in between."""
import json, os, sys, threading, time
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
# Pocket Table's bridges (games-ios/docs/LAYOUT.md sections 3-5): what the page sends them is kept in window.__sent, also when
# mock_nearby's own bridges are there; audio: window.__appAudio as the app sets it before the page's scripts
APP = """(() => { window.__sent = []; const keep = (n, o) => ({postMessage: m => { try { window.__sent.push([n, JSON.parse(JSON.stringify(m))]); } catch (_) {} if (o) o.postMessage(m); }});
  const w = window.webkit && window.webkit.messageHandlers; if (w) for (const n of ['app', 'nearby']) w[n] = keep(n, w[n]); else window.webkit = {messageHandlers: {app: keep('app'), nearby: keep('nearby')}}; })();"""
class Dev:
    def __init__(s, b, name, prefs=None, near=None, size=(393, 852), touch=True, corner=None, app=False, audio=None, player=None, dpr=1):
        s.name = name; s.ctx = b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=dpr, has_touch=touch, service_workers='block', permissions=['clipboard-read', 'clipboard-write']); p = prefs or '{"learned":true,"name":"%s","tws":false}' % name
        s.ctx.add_init_script(f"self.__RELAY='http://127.0.0.1:{rel.server_address[1]}'; if(!localStorage.getItem('taffy.prefs')) localStorage.setItem('taffy.prefs','{p}');" + PLAY)
        if corner: s.ctx.add_init_script(CORNER % (corner * 2))
        if audio is not None: s.ctx.add_init_script('window.__appAudio=' + audio)
        if player is not None: s.ctx.add_init_script('window.__appPlayer=' + player)       # section 6: the app's one name, before the page's scripts
        s.near, s.app = near, app; s.open()
    def open(s, q=''):
        s.p = s.ctx.new_page(); s.p.on('pageerror', lambda e: ERRS.append(f'{s.name}: {e}')); s.p.on('console', lambda m: m.type == 'error' and 'WebSocket' not in m.text and '404' not in m.text and 'net::' not in m.text and ERRS.append(f'{s.name}: {m.text}'))
        if s.near: s.near.attach(s.p, s.name, 'taffy')
        if s.app: s.p.add_init_script(APP)
        s.p.goto(URL + q); s.p.wait_for_function("window.__TP&&document.querySelector('#modes button')"); return s
    def sent(s, op=None, p=None): return [m for m in (p or s.p).evaluate('window.__sent||[]') if op is None or m[1].get('op') == op]
    def bare(s, q):
        """The app's hidden page (?applist=1, ?appdelete=<code>): it stops on purpose, so that one error is expected"""
        p = s.ctx.new_page(); p.add_init_script(APP); p.on('pageerror', lambda e: 'the list is told' in str(e) or ERRS.append(f'{s.name} {q}: {e}')); p.goto(URL + q); p.wait_for_timeout(700); return p
    def store(s):
        """localStorage as it stands, read from a page of the same site that runs none of the game"""
        p = s.ctx.new_page(); p.goto(URL.replace('index.html', 'manifest.webmanifest')); v = p.evaluate('Object.assign({}, localStorage)'); p.close(); return v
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
def t_app(b):
    """Pocket Table: the kept game told to the app with canDelete, deleted as Leave does (games-ios/docs/LAYOUT.md section 4)"""
    last = lambda d, p=None: (d.sent('ongoing', p) or [[0, {}]])[-1][1]
    a, c = Dev(b, 'Ann', app=True), Dev(b, 'Ben'); a.tap('[data-act=online]'); a.tap('[data-act=host]'); code = a.ev('UI.game.gid'); c.tap('[data-act=online]'); c.p.fill('#cd', code); c.tap('[data-act=join]')
    check('app: both in the lobby', a.wait("N.status(Date.now())==='ok'") and c.wait("N.status(Date.now())==='ok'")); time.sleep(.4); o = a.sent('ongoing')
    check('app: every list says Delete can be offered', o and all(m[1].get('canDelete') is True for m in o), o[-3:])
    check('app: the kept game is listed', [e['id'] for e in last(a)['list']] == [code] and last(a)['list'][0]['mode'] == 'Online', last(a))
    check('app: an unknown game can’t be deleted', a.ev("window.__deleteSaved('zzzzz')") is False and a.ev('UI.game&&UI.game.gid') == code)
    n = len(a.sent('ongoing')); check('app: deleting the open game says yes', a.ev(f"window.__deleteSaved('{code}')") is True)
    check('app: and goes home, as Leave does', a.ev("UI.where==='home'&&!UI.net&&!UI.game&&localStorage.getItem('taffy.game')==='null'&&!document.querySelector('[data-act=resume]')"))
    check('app: the other device is told they left', c.wait("N.status(Date.now())==='left'", 6), c.ev('N.status(Date.now())')); time.sleep(.6)
    check('app: the new list is told once, empty', len(a.sent('ongoing')) == n + 1 and last(a)['list'] == [] and last(a)['canDelete'] is True, a.sent('ongoing')[n:])
    # nearby: Leave closes the nearby road too, and the other device hears it
    from mock_nearby import MockNearby
    near = MockNearby(); x, y = Dev(b, 'Cy', near=near, app=True), Dev(b, 'Di', near=near); x.tap('[data-act=near]'); x.tap('[data-act=hostnear]'); y.tap('[data-act=near]'); y.tap('[data-act=joinnear]')
    check('app: a nearby game, both in the lobby', x.wait("N.status(Date.now())==='ok'") and y.wait("N.status(Date.now())==='ok'")); gid = x.ev('UI.game.gid'); time.sleep(.4)
    check('app: listed as Nearby', [(e['id'], e['mode']) for e in last(x)['list']] == [(gid, 'Nearby')], last(x))
    check('app: deleting it goes home', x.ev(f"window.__deleteSaved('{gid}')") is True and x.ev("UI.where==='home'&&!UI.game"))
    check('app: and closes the nearby road', any(m[1].get('op') == 'close' and m[1].get('gid') == gid for m in x.sent(None) if m[0] == 'nearby')); check('app: the other device hears they left', y.wait("N.status(Date.now())==='left'", 6), y.ev('N.status(Date.now())'))
    near.close()
    # kept but not connected: a new page (as after the app was shut) shows Back to your game
    a.tap('[data-act=online]'); a.tap('[data-act=host]'); code = a.ev('UI.game.gid'); a.p.close(); a.open()
    check('app: a new page keeps the game, not connected', a.ev(f"UI.where==='home'&&!UI.net&&!!document.querySelector('[data-act=resume]')&&JSON.parse(localStorage.getItem('taffy.game')).gid==='{code}'"))
    check('app: deleting it on home', a.ev(f"window.__deleteSaved('{code}')") is True and a.ev("UI.where==='home'&&!document.querySelector('[data-act=resume]')&&localStorage.getItem('taffy.game')==='null'") and last(a)['list'] == [])
    a.tap('[data-act=online]'); a.tap('[data-act=host]'); code = a.ev('UI.game.gid'); a.p.close(); a.open(); a.ev("(UI.acts.solo(),UI.acts.startsolo(),0)"); a.wait("S&&S.mode==='solo'")
    check('app: deleting it while practising', a.ev(f"window.__deleteSaved('{code}')") is True and a.ev("UI.where==='table'&&S&&S.mode==='solo'&&localStorage.getItem('taffy.game')==='null'") and last(a)['list'] == [], a.ev('[UI.where,S&&S.mode]'))
    a.ev("(UI.acts.leave(),0)")
    # ?applist=1 and ?appdelete=<code>: the app's hidden page, when the game isn't open
    a.tap('[data-act=online]'); a.tap('[data-act=host]'); code = a.ev('UI.game.gid'); a.p.close(); s0 = a.store(); check('app: a kept game to delete', bool(s0.get('taffy.game')) and code in s0['taffy.game'])
    p = a.bare('?applist=1'); m = a.sent(None, p); check('?applist=1: one message, the list', len(m) == 1 and m[0][1]['op'] == 'ongoing' and m[0][1]['canDelete'] is True and [e['id'] for e in m[0][1]['list']] == [code], m); p.close()
    check('?applist=1: writes nothing', a.store() == s0)
    p = a.bare('?appdelete=zzzzz'); m = a.sent(None, p); check('?appdelete of another code: the list once, unchanged', len(m) == 1 and [e['id'] for e in m[0][1]['list']] == [code], m); p.close()
    check('?appdelete of another code: writes nothing', a.store() == s0)
    p = a.bare('?appdelete=' + code); m = a.sent(None, p); check('?appdelete: the list once, without it', len(m) == 1 and m[0][1]['op'] == 'ongoing' and m[0][1]['list'] == [] and m[0][1]['canDelete'] is True, m)
    check('?appdelete: nothing drawn or connected', p.evaluate("!window.__TP&&!document.querySelector('#modes button')")); p.close()
    s1 = a.store(); check('?appdelete: only the kept game is gone', s1 == dict(s0, **{'taffy.game': 'null'}), [k for k in set(s0) | set(s1) if s0.get(k) != s1.get(k)])
    a.open(); check('?appdelete: the page then opens with nothing kept', a.ev("UI.where==='home'&&!document.querySelector('[data-act=resume]')"))
    # the website: no app, so ?appdelete does nothing
    w = Dev(b, 'Web'); w.tap('[data-act=online]'); w.tap('[data-act=host]'); code = w.ev('UI.game.gid'); w.p.close(); w.open('?appdelete=' + code)
    check('website: ?appdelete is ignored', w.ev(f"JSON.parse(localStorage.getItem('taffy.game')).gid==='{code}'&&!!document.querySelector('[data-act=resume]')&&!window.__sent"))
def t_audio(b):
    """Pocket Table's Settings: window.__appAudio and the appaudio event on top of the game's own switches (LAYOUT.md section 5)"""
    def up(d):
        d.p.locator('h1.logo').click(force=True); return d.wait("__TP.SFX.stats().state!=='none'", 6)
    run = lambda d: d.wait("__TP.SFX.stats().state==='running'", 4)
    fx = lambda d: d.p.wait_for_timeout(60) or d.p.evaluate("(()=>{const {SFX}=__TP;SFX.play('tap');SFX.play('pop',{n:2});return SFX.stats().fx})()")     # (the same sound twice within 30 ms is one)
    tune = lambda d: d.p.evaluate("__TP.SFX.stats().playing")
    say = lambda d, o: d.p.evaluate(f"(window.__appAudio={o},dispatchEvent(new Event('appaudio')),0)")
    note = lambda d: d.p.locator('#sheet').inner_text().count('Off in Pocket Table’s settings')
    d = Dev(b, 'Ann', app=True, audio='{fx:false,music:true}'); check('audio: the sound starts', up(d) and run(d))
    check('audio: app effects off: no effects, the music plays', fx(d) == 0 and tune(d) == 'home', [fx(d), tune(d)])
    d.tap('[data-act=settings]'); check('audio: the Sounds switch says why, and stays on', note(d) == 1 and d.ev("UI.P.sound===true&&document.querySelector('#sheet [data-k=sound]').getAttribute('aria-checked')==='true'"))
    say(d, '{fx:true,music:true}'); check('audio: switched on in the app, the words go', note(d) == 0); d.tap('#sheet [data-act=close]')
    check('audio: and effects play at once', fx(d) > 0)
    say(d, '{fx:false,music:true}'); check('audio: off again, they stop at once', d.p.evaluate('__TP.SFX.stats().fx') == 0 and fx(d) == 0 and tune(d) == 'home')
    say(d, '{fx:true,music:false}'); check('audio: music off in the app: it stops at once, effects play', tune(d) is None and fx(d) > 0, [tune(d)])
    say(d, '{fx:true,music:true}'); check('audio: music on again: it starts at once', tune(d) == 'home', tune(d))
    say(d, '{fx:false,music:false}'); check('audio: both off: silent', d.wait("__TP.SFX.stats().state==='suspended'", 3) and fx(d) == 0 and tune(d) is None, d.p.evaluate('__TP.SFX.stats()'))
    say(d, '{fx:true,music:true}'); check('audio: both on: back', run(d) and tune(d) == 'home' and fx(d) > 0, d.p.evaluate('__TP.SFX.stats()')); d.ctx.close()
    d = Dev(b, 'Ann', app=True, audio='{fx:true,music:false}'); up(d); run(d); check('audio: app music off from the start: no music, effects play', tune(d) is None and d.p.evaluate('__TP.SFX.stats().music') == 0 and fx(d) > 0)
    d.tap('[data-act=settings]'); check('audio: the Music switch says why, Sounds doesn’t', note(d) == 1 and 'Off in' in d.p.locator('#sheet .set:nth-child(3)').inner_text(), d.p.locator('#sheet').inner_text()); d.ctx.close()
    d = Dev(b, 'Ann', prefs='{"learned":true,"name":"Ann","sound":false,"music":false}', app=True, audio='{fx:true,music:true}'); up(d)
    check('audio: the game’s own switches off, the app’s on: silent', fx(d) == 0 and tune(d) is None, [fx(d), tune(d)])
    say(d, '{fx:true,music:true}'); check('audio: and an appaudio event doesn’t switch them on', fx(d) == 0 and tune(d) is None); d.ctx.close()
    d = Dev(b, 'Web'); up(d); run(d); check('website: effects and music as before', fx(d) > 0 and tune(d) == 'home'); d.tap('[data-act=settings]'); check('website: no word of Pocket Table', 'Pocket Table' not in d.p.locator('#sheet').inner_text())
def t_name(b):
    """Pocket Table's one name for every game (games-ios/docs/LAYOUT.md section 6): __appPlayer before load, appplayer after, {op:'name'} posts"""
    told = lambda d, p=None: [m[1]['name'] for m in d.sent('name', p)]
    saved = lambda d: json.loads(d.store()['taffy.prefs'])['name']
    say = lambda d, n: d.p.evaluate(f"(window.__appPlayer={{name:{json.dumps(n)}}},dispatchEvent(new Event('appplayer')),0)")
    box = lambda d: d.p.evaluate("(document.querySelector('#nm')||{}).value")
    d = Dev(b, 'Ann', app=True, player='{name:"  Jeremy Eichhorn the Great "}'); time.sleep(.3)
    check('app name: this device’s name here, kept as the name box keeps it (trimmed, 14 letters)', d.ev('UI.P.name') == 'Jeremy Eichhor' and saved(d) == 'Jeremy Eichhor', (d.ev('UI.P.name'), saved(d)))
    check('app name: nothing told back', told(d) == [], d.sent())
    d.tap('[data-act=online]'); check('app name: the name box shows it', box(d) == 'Jeremy Eichhor', box(d))
    say(d, ' Zed '); check('appplayer: the box and the saved name follow', box(d) == 'Zed' and d.ev('UI.P.name') == 'Zed' and saved(d) == 'Zed' and told(d) == [], (box(d), saved(d), told(d)))
    d.tap('[data-act=host]'); d.wait("N&&N.status"); time.sleep(.3)
    check('a game hosted now uses it', d.ev('N.names[0]') == 'Zed' and told(d) == [], (d.ev('N.names'), told(d)))
    say(d, 'Yan'); time.sleep(.2); check('appplayer: a game already going keeps its names', d.ev('N.names[0]') == 'Zed' and d.ev('UI.P.name') == 'Yan', d.ev('[N.names,UI.P.name]'))
    d.ctx.close()
    d = Dev(b, 'Ann', app=True, player='{name:""}'); time.sleep(.3)
    check('no app name yet: the saved name is told once', told(d) == ['Ann'] and d.ev('UI.P.name') == 'Ann', d.sent())
    d.open(); time.sleep(.3); check('and again by the next page while the app still has none', told(d) == ['Ann'], d.sent())
    d.tap('[data-act=online]'); d.p.fill('#nm', '  Bea  '); d.tap('[data-act=back]'); time.sleep(.2)
    check('the player types a name and goes on: it is kept as before and told once', saved(d) == 'Bea' and told(d) == ['Ann', 'Bea'], (saved(d), told(d)))
    d.tap('[data-act=online]'); d.tap('[data-act=back]'); time.sleep(.2); check('the same name again: not told again', told(d) == ['Ann', 'Bea'], told(d))
    d.tap('[data-act=online]'); d.p.fill('#nm', ''); d.tap('[data-act=back]'); time.sleep(.2); check('an empty box: not told', told(d) == ['Ann', 'Bea'] and saved(d) == '', (told(d), saved(d)))
    d.ctx.close()
    d = Dev(b, '', app=True, prefs='{"learned":true,"name":"","tws":false}', player='{name:""}'); time.sleep(.3)
    check('no name anywhere: nothing told', told(d) == [], d.sent()); d.ctx.close()
    d = Dev(b, 'Ann', app=True, player='{name:"Zed"}'); s0 = d.store()
    for q in ('?applist=1', '?appdelete=zzzzz'):
        p = d.bare(q); check(f'{q}: no name told, nothing written', told(d, p) == [] and d.store() == s0, (d.sent(None, p), d.store())); p.close()
    d.ctx.close()
    d = Dev(b, 'Ann', app=True); time.sleep(.3)
    check('an app without the one name: as before, nothing told', d.ev('UI.P.name') == 'Ann' and told(d) == [], d.sent())
    d.tap('[data-act=online]'); d.p.fill('#nm', 'Bea'); d.tap('[data-act=back]'); time.sleep(.2); check('and typing a name tells nothing', told(d) == [] and saved(d) == 'Bea', d.sent())
    d.ctx.close()
    d = Dev(b, 'Ann'); check('website: the name as before', d.ev('UI.P.name') == 'Ann'); d.ctx.close()
SHOTS = os.environ.get('REPORT_SHOTS')      # a folder for t_report's two pictures (the sheet from the Paused pop and from home), if given
# the round in a report played again from its seed and swipes: the same slab as the report's
REPLAY = """(r => { const T = r.table, m = T.match, s = E.newRound({seed: m.seed, twist: m.tw, arm: m.arm, goal: m.goal, halves: T.mode === 'duo'}), live = E.unpack(T.round.live);
  while (s.t < live.t && s.phase !== 'over') { const t = s.t + 1; E.step(s, T.round.log.filter(x => x.t === t).sort((a, b) => a.p - b.p || a.n - b.n)); }
  return s.t === live.t && E.hash(s) === E.hash(live); })"""
def t_report(b):
    """Report a problem (games-ios docs/LAYOUT.md section 7): from home (Settings) and from the Paused pop, a round kept paused under it,
    kept while offline, refused, on two devices, and in the app"""
    RELAY.reports.clear(); e0 = len(ERRS)
    def got(n, t=8):
        t0 = time.time()
        while time.time() - t0 < t and len(RELAY.reports) < n: time.sleep(.1)
        return len(RELAY.reports) >= n
    say = lambda d: d.p.evaluate("(()=>{const h=document.querySelector('#report-sheet');return h&&h.shadowRoot?h.shadowRoot.querySelector('.say').textContent:null})()")
    queue = lambda d: json.loads(d.p.evaluate("localStorage.getItem('report.queue.v1')") or '[]')
    def send(d, text): d.p.locator('#report-sheet textarea').fill(text); d.p.locator('#report-sheet .go').click()
    def from_home(d): d.tap('#home [data-act=settings]'); d.tap('#sheet [data-act=report]')
    def from_pause(d, bar='.bar.them'):
        d.tap(bar + ' [data-act=pause]'); d.wait("document.querySelector('#over').innerText.includes('Paused')", 4); d.tap('#over [data-act=report]')
    is_open = lambda d: d.p.locator('#report-sheet').count() == 1
    shot = lambda d, n: SHOTS and (os.makedirs(SHOTS, exist_ok=True), d.p.screenshot(path=os.path.join(SHOTS, n)))
    d = Dev(b, 'Ann', dpr=2); build = d.p.evaluate("document.querySelector('meta[name=build]').content")
    # home: Settings has it; Settings closes, the sheet opens
    from_home(d); check('report: from home (Settings) the sheet opens, Settings closes', is_open(d) and d.p.locator('#report-sheet h2').inner_text() == 'Report a problem' and not d.ev("document.querySelector('#sheet').classList.contains('on')"))
    check('report: Send waits for words', d.p.locator('#report-sheet .go').is_disabled()); time.sleep(.3); shot(d, 'taffy-home.png')
    d.p.keyboard.press('Escape'); check('report: Escape closes it', not is_open(d))
    from_home(d); d.p.locator('#report-sheet .no').click(); check('report: Cancel closes it', not is_open(d) and d.ev("UI.where==='home'"))
    # a kept game holding seat and alert secrets: the report carries the game, never those (the shared block drops them at any depth)
    SECRETS = ('nonce', 'nonces', 'alertIds', 'alertId', 'alertTopic', 'pushToken', 'deviceToken', 'dev')      # dev: this device's id, which holds its seat
    d.p.evaluate("localStorage.setItem('taffy.game', JSON.stringify({road: 'online', gid: 'q7k2m', seat: 0, other: 'Ben', at: Date.now(), nonce: 'n-1', alertIds: ['a1'], deep: {seats: [{nonces: ['n-2'], alertId: 'a2', alertTopic: 't', pushToken: 'p', deviceToken: 'd'}]}}))")
    from_home(d); d.p.locator('#report-sheet input[type=file]').set_input_files(os.path.join(ROOT, 'icon-512.png'))
    d.p.wait_for_function("() => { const i = document.querySelector('#report-sheet').shadowRoot.querySelector('.pic img'); return i && !i.hidden; }")
    send(d, 'The home screen looks odd'); ok = got(1); r = RELAY.reports[0] if ok else {}
    check('report: from home it reaches the relay', ok and r.get('game') == 'taffy' and r.get('where') == 'web' and r.get('text') == 'The home screen looks odd' and r.get('name') == 'Ann', {k: r.get(k) for k in ('game', 'where', 'text', 'name')})
    check('report: with the build, the screen and the picture', bool(build) and r.get('build') == build and r.get('device', {}).get('w') == 393 and (r.get('shot') or '').startswith('data:image/jpeg') and len(r['shot']) < 600000, (r.get('build'), build, len(r.get('shot') or '')))
    st = r.get('state') or {}
    check('report: at home the state says so, with the prefs', st.get('where') == 'home' and st.get('table') is None and (st.get('from') or {}).get('sheet') == 'Settings' and (st.get('prefs') or {}).get('name') == 'Ann', st)
    held = json.dumps(st); check('report: the kept game goes with it, without its secrets', (st.get('kept') or {}).get('gid') == 'q7k2m' and (st.get('kept') or {}).get('deep', {}).get('seats') == [{}] and not [k for k in SECRETS if f'"{k}"' in held], st.get('kept'))
    check('report: the sheet closes after "Sent"', d.wait("!document.querySelector('#report-sheet')", 4)); d.p.evaluate("localStorage.setItem('taffy.game', 'null')"); d.p.reload(); d.p.wait_for_function("window.__TP&&document.querySelector('#modes button')")
    # a round against the computer: the Paused pop has it; the round stays paused under the sheet, the pop steps aside and comes back
    d.tap('[data-act=solo]'); d.tap('[data-act=startsolo]'); check('report: a round starts', d.wait('S&&S.mode==="solo"&&S.playing()', 9)); bots(d, lv=3); time.sleep(4)
    from_pause(d); time.sleep(.3); t = d.ev('S.live.t')
    check('report: from the Paused pop the sheet opens, the pop steps aside', is_open(d) and not d.ev("document.querySelector('#over').classList.contains('on')"), d.ev("document.querySelector('#over').className"))
    shot(d, 'taffy-menu.png'); time.sleep(1)
    check('report: and the round stays paused under it', d.ev('S.paused[0]&&!S.playing()') and d.ev('S.live.t') == t, (d.ev('S.paused'), t, d.ev('S.live.t')))
    d.p.keyboard.press('Escape'); check('report: Escape: the Paused pop is back, still paused', not is_open(d) and d.wait("document.querySelector('#over.on')&&document.querySelector('#over').innerText.includes('Paused')", 3) and d.ev('S.paused[0]') and d.ev('S.live.t') == t)
    d.tap('#over [data-act=report]'); d.p.locator('#report-sheet .no').click(); check('report: Cancel: the same', not is_open(d) and d.wait("document.querySelector('#over.on')&&document.querySelector('#over').innerText.includes('Paused')", 3) and d.ev('S.paused[0]') and d.ev('S.live.t') == t)
    d.tap('#over [data-act=report]'); send(d, 'A swipe went wrong'); ok = got(2); r = RELAY.reports[1] if ok else {}; st = r.get('state') or {}; T = st.get('table') or {}
    check('report: from a round, the round goes with it', ok and st.get('where') == 'table' and (st.get('from') or {}).get('over') == 'paused' and T.get('mode') == 'solo' and T.get('match', {}).get('seed') == d.ev('S.match.seed') and len((T.get('round') or {}).get('log', [])) == d.ev('S.round.log.length') > 0 and T.get('paused') == [True, False], (st.get('where'), st.get('from'), T.get('mode'), len((T.get('round') or {}).get('log', []))))
    check('report: and its seed and swipes play it again to the same slab', ok and d.p.evaluate('(r=>{const {E}=__TP;return (' + REPLAY + ')(r)})', st))
    d.wait("!document.querySelector('#report-sheet')", 4)
    d.tap('#over [data-act=report]'); d.p.locator('#report-sheet input.st').uncheck(); send(d, 'No game please'); ok = got(3)
    check('report: unticked, no game goes', ok and RELAY.reports[2].get('state') is None and RELAY.reports[2].get('text') == 'No game please')
    d.wait("!document.querySelector('#report-sheet')", 4)
    d.p.evaluate('setTimeout(() => { throw new Error("boom in a test"); })'); time.sleep(.3)
    d.tap('#over [data-act=report]'); send(d, 'After an error'); ok = got(4)
    check('report: recent errors go with it', ok and any('boom in a test' in e for e in RELAY.reports[3].get('errors', [])), RELAY.reports[3].get('errors') if ok else None)
    d.wait("!document.querySelector('#report-sheet')", 4)
    # what's typed in the sheet, and a swipe across where the slab is, never reach the game
    look = "[S.live.t,S.round.log.length,JSON.stringify(UI.sel()),JSON.stringify(S.fingers()),S.paused[0],UI.where,document.querySelector('#sheet').className,document.querySelector('#faces').className]"
    before = d.ev(look); d.tap('#over [data-act=report]'); d.p.locator('#report-sheet textarea').click()
    for k in ['t', 'a', 'k', 'e', 'Space', 'Enter', '1', 'Backspace', 'ArrowLeft', 'u']: d.p.keyboard.press(k)
    typed = d.p.locator('#report-sheet textarea').input_value(); check('report: typing in the sheet stays in the sheet', typed == 'take u\n', repr(typed))
    d.swipe((7, 2), (8, 2)); d.swipe((6, 3), (6, 4)); time.sleep(.3)
    check('report: and a swipe over the slab doesn’t reach it', d.ev(look) == before and is_open(d), (before, d.ev(look)))
    d.p.keyboard.press('Escape'); check('report: the game is as it was', d.ev(look) == before, (before, d.ev(look)))
    # an older relay (no /report yet): kept, never "Sent"; one that says it isn't a report: refused and dropped
    RELAY.report_status = 404; d.tap('#over [data-act=report]'); send(d, 'An old relay')
    check('report: a relay without /report: kept, not "Sent"', d.wait("(()=>{const h=document.querySelector('#report-sheet');return h&&/Kept on this device/.test(h.shadowRoot.querySelector('.say').textContent)})()", 8) and len(queue(d)) == 1 and len(RELAY.reports) == 4, (say(d), queue(d)))
    d.wait("!document.querySelector('#report-sheet')", 5)
    RELAY.report_status = 400; d.tap('#over [data-act=report]'); send(d, 'Not a report')
    check('report: refused as not a report: dropped, and it says so', d.wait("(()=>{const h=document.querySelector('#report-sheet');return h&&/refused/.test(h.shadowRoot.querySelector('.say').textContent)})()", 8) and d.p.evaluate("localStorage.getItem('report.queue.v1')") is None, say(d))
    RELAY.report_status = 0; d.wait("!document.querySelector('#report-sheet')", 5)
    # no internet: kept on the device, and sent by itself on the next load once it's back
    RELAY.go_down(); d.tap('#over [data-act=report]'); send(d, 'Sent while offline')
    check('report: offline, it is kept', d.wait("(()=>{const h=document.querySelector('#report-sheet');return h&&/Kept on this device/.test(h.shadowRoot.querySelector('.say').textContent)})()", 8) and len(RELAY.reports) == 4 and len(queue(d)) == 1, (say(d), queue(d)))
    RELAY.come_up(); d.p.reload(); d.p.wait_for_function('window.__TP'); ok = got(5, 12)
    check('report: back online, it goes by itself', ok and RELAY.reports[4].get('text') == 'Sent while offline' and d.p.evaluate("localStorage.getItem('report.queue.v1')") is None, [x.get('text') for x in RELAY.reports])
    d.ctx.close()
    # two devices: the sheet over a paused round does what Pause does there: the other device waits on "paused" until it's carried on
    a, c = pair(b, need=3); begin(a, c); bots(a, c, lv=1); time.sleep(2); from_pause(c, '.bar.them')
    check('report: two devices: the sheet opens over the paused round', is_open(c) and c.ev('S.paused[1]') and not c.ev("document.querySelector('#over').classList.contains('on')"))
    check('report: and the other device sees it paused', a.wait("S.status(Date.now())==='theypaused'&&document.querySelector('#over').innerText.includes('Ben paused')", 5), a.ev('S.status(Date.now())'))
    t = a.ev('S.live.t'); time.sleep(1.2); check('report: and its clock stops', a.ev('S.live.t') - t < 3 and a.ev("S.status(Date.now())==='theypaused'"), (t, a.ev('S.live.t')))
    send(c, 'On two devices'); ok = got(6); st = (RELAY.reports[5].get('state') if ok else None) or {}; T = st.get('table') or {}
    check('report: with the game, its code and both names (not the device id)', ok and '"dev"' not in json.dumps(st) and T.get('mode') == 'net' and T.get('seat') == 1 and T.get('status') == 'paused' and (st.get('game') or {}).get('gid') == c.ev('UI.game.gid') and T.get('names') == ['Ann', 'Ben'], (T.get('mode'), T.get('seat'), T.get('status'), st.get('game'), T.get('names')))
    c.wait("!document.querySelector('#report-sheet')", 4)
    check('report: the Paused pop is back, the other still waits', c.wait("document.querySelector('#over.on')&&document.querySelector('#over').innerText.includes('Paused')", 3) and a.ev("S.status(Date.now())==='theypaused'"))
    c.tap('#over [data-act=unpause]'); check('report: Carry on: on for both', a.wait('S.playing()', 8) and c.wait('S.playing()', 8))
    a.ctx.close(); c.ctx.close()
    # in the app: it takes the picture (op snap: of the slab, the Paused pop stepped aside), then is handed the report (op report)
    A = Dev(b, 'App', app=True); A.tap('[data-act=solo]'); A.tap('[data-act=startsolo]'); A.wait('S&&S.playing()', 9); from_pause(A)
    check('app: it asks for the picture', A.wait("window.__sent.some(m=>m[1].op==='snap')", 3))
    check('app: of the slab: the Paused pop has stepped aside', not A.ev("document.querySelector('#over').classList.contains('on')") and A.ev('S.paused[0]'))
    A.p.evaluate('window.__reportSnapped("data:image/jpeg;base64,/9j/4AAQ")'); A.p.wait_for_selector('#report-sheet input.sh', timeout=3000)
    check('app: no file box, a picture box instead', A.p.locator('#report-sheet input[type=file]').count() == 0)
    n = len(RELAY.reports); A.p.locator('#report-sheet textarea').fill('From the app'); A.p.locator('#report-sheet .go').click()
    check('app: the app is handed it', A.wait("window.__sent.some(m=>m[1].op==='report')", 3))
    m = [x[1] for x in A.sent('report')][0]
    check('app: the game, the words and the picture asked for', m['report']['game'] == 'taffy' and m['report']['text'] == 'From the app' and m['shot'] is True and m['report']['where'] == 'app' and (m['report'].get('state') or {}).get('table', {}).get('mode') == 'solo', {k: m['report'].get(k) for k in ('game', 'text', 'where')})
    time.sleep(.5); check('app: nothing went to the relay from the page', len(RELAY.reports) == n)
    A.p.evaluate('window.__reportDone({sent: true})'); check('app: the app says sent: the sheet says so', A.wait("(()=>{const h=document.querySelector('#report-sheet');return h&&/Sent/.test(h.shadowRoot.querySelector('.say').textContent)})()", 3))
    check('app: then the Paused pop again', A.wait("document.querySelector('#over.on')&&document.querySelector('#over').innerText.includes('Paused')", 4) and A.ev('S.paused[0]'))
    A.ctx.close()
    ERRS[e0:] = [e for e in ERRS[e0:] if 'boom in a test' not in e and 'status of 400' not in e]      # the error made on purpose, and the relay's 400 on purpose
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
