#!/usr/bin/env python3
"""The page doesn't draw for ever: outside a round it slows down and rests (rest() in src/ui.js), and everything still happens on time from there.
A round itself is never slowed down. The waits aren't sat out: UI.age() says how long ago the last thing happened. rest.py [names]
  real               (only when named) sits the waits out, once
  TP_SITE=<folder>   tests the page in another folder"""
import os, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import e2e
from e2e import RELAY, Dev, begin, bots, check, clean, pair, same, sync_playwright
site = ThreadingHTTPServer(('127.0.0.1', 0), partial(e2e.Quiet, directory=os.environ.get('TP_SITE') or e2e.ROOT)); threading.Thread(target=site.serve_forever, daemon=True).start()
e2e.URL = f'http://127.0.0.1:{site.server_address[1]}/index.html'
# __c: pictures, frames asked for, timers set, packets sent, and pictures drawn twice in one frame. __hide: as with the page hidden, no frame comes
# until it is shown again. __watch: for every start and every going on of a round, how late its first step was, in ms after the moment both devices agreed on
e2e.PLAY += """window.__c=[0,0,0,0,0];{let at=-1;const o=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.id==='fx'||this.canvas.id==='hero'){const t=document.timeline.currentTime;__c[0]++;if(t===at)__c[4]++;at=t}return o.apply(this,a)};
const r=window.requestAnimationFrame;window.requestAnimationFrame=f=>{__c[1]++;return r(function g(t){window.__hide?r(g):f(t)})};const s=window.setTimeout;window.setTimeout=(f,...a)=>{__c[2]++;return s(f,...a)};const w=WebSocket.prototype.send;WebSocket.prototype.send=function(d){if(d[0]==='~')__c[3]++;return w.call(this,d)}}
window.__watch=()=>{window.__late=[];window.__said=[];let key='',t0=0,got=0;setInterval(()=>{const {UI}=__TP,S=UI.net||UI.S,L=S&&S.live;if(!L)return;const M=S.match,k=M.k+'.'+M.sv;if(k!==key){key=k;t0=L.t;got=0}if(!got&&L.t>t0){got=1;__late.push(Math.round(Date.now()+(S.stats.off||0)-M.sa-(t0+1)*1000/30))}const n=document.querySelector('.n321');if(n&&__said[__said.length-1]!==n.textContent)__said.push(n.textContent)},4)};"""
def rate(d, sec=2):
    """pictures, frames, timers, packets a second, and how many pictures were doubled"""
    f = lambda: d.p.evaluate('[...__c,Date.now()]'); a = f(); time.sleep(sec); z = f(); s = (z[5] - a[5]) / 1000; return [round((z[i] - a[i]) / s, 1) for i in range(4)] + [z[4] - a[4]]
age = lambda d, ms: d.p.evaluate(f'__TP.UI.age&&__TP.UI.age({ms})')
def rested(d, name, ms=11000, settle=.6):
    age(d, ms); time.sleep(settle); r = rate(d); return check(f'{name}: at rest: no pictures, no frames, no timers', r[:3] == [0, 0, 0], r)
def watch(*D): [d.p.evaluate('__watch()') for d in D]
def on_time(D, name, was=0):
    L = [d.p.evaluate('__late') for d in D]; print('     late by', L, 'ms'); return check(name, all(len(x) > was and abs(x[-1]) < 60 for x in L), L)
# how much of the slab differs between the picture at rest and the first ones after a touch; jump: as if its time had not stood still
DIFF = """async j=>{const c=document.querySelector('#fx'),g=()=>c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=()=>new Promise(r=>requestAnimationFrame(r)),a=g();if(j)__TP.DRAW.slip(-j);dispatchEvent(new PointerEvent('pointerdown'));await n();await n();const b=g();let k=0,all=0;for(let i=0;i<a.length;i+=4){if(b[i+3]>20)all++;if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>60)k++}return k/all*100}"""

def t_home(b):
    d = Dev(b, 'Ann'); time.sleep(1); r = rate(d); check('title screen: 30 pictures a second', 20 <= r[0] <= 36 and not r[4], r)
    x = d.p.locator('#hero').bounding_box(); d.p.mouse.move(x['x'] + x['width'] / 2, x['y'] + x['height'] / 2); d.p.mouse.down(); d.p.mouse.move(x['x'] + 90, x['y'] + x['height'] / 2, steps=4); r = rate(d, 1); check('held: full speed', r[0] > 45 and not r[4], r)
    d.p.mouse.up(); r = rate(d, 1.2); check('let go: full speed while it springs back', r[0] > 45 and not r[4], r); time.sleep(1.2)
    age(d, 25000); r = rate(d, 4); check('slower after 20 seconds', 12 <= r[0] <= 27, r)
    rested(d, 'title screen after a minute', 61000, 2.5); check('with its eyes open', d.ev('DRAW.wink===false'))
    d.p.mouse.move(30, 300); d.p.mouse.move(34, 304); r = rate(d); check('a touch wakes it', 20 <= r[0] <= 36 and not r[4], r)
    rested(d, 'again', 61000, 2.5); d.p.set_viewport_size({'width': 430, 'height': 800}); time.sleep(.3); g = d.ev("(h=>[h.width,h.clientWidth,h.height,h.clientHeight])(document.querySelector('#hero'))"); r = rate(d, 1); check('a resize wakes it, and it is drawn to its new size', r[0] > 15 and g[0] == g[1] and g[2] == g[3], (r, g))
    rested(d, 'again', 61000, 2.5); d.ev("(Object.defineProperty(document,'hidden',{get:()=>window.__hide,configurable:true}),window.__hide=true,document.dispatchEvent(new Event('visibilitychange')))"); time.sleep(.3); d.ev("(window.__hide=false,document.dispatchEvent(new Event('visibilitychange')))"); r = rate(d); check('coming back to the page wakes it', r[0] > 15 and not r[4], r)
    d.tap('#home [data-act=settings]'); time.sleep(.5); r = rate(d); check('behind a sheet: 10 a second', 7 <= r[0] <= 13, r); rested(d, 'behind a sheet after 10 seconds', settle=2)
    d.tap('#sheet [data-act=close]'); r = rate(d, 1.5); check('the sheet closed: moving again', r[0] > 15, r)
def t_pages(b):
    d = Dev(b, 'Ann')
    d.p.locator('h1.logo').click(force=True); time.sleep(4)      # the first touch gets the sounds ready, a bit at a time (sfx.js)
    for act, name in (('solo', 'Practice'), ('duo', 'Same device'), ('online', 'Online')):
        d.tap(f'[data-act={act}]'); time.sleep(.4); r = rate(d, 1.5); check(f'{name}: nothing to draw, nothing runs', r[:3] == [0, 0, 0], r); d.tap('[data-act=back]')
def t_solo(b):
    d = Dev(b, 'Ann'); watch(d); d.tap('[data-act=solo]'); time.sleep(4); rested(d, 'Practice', 65000); d.tap('[data-act=startsolo]'); check('a round starts from there', d.wait('S&&S.playing()', 9)); time.sleep(.3); on_time([d], 'on time')
    age(d, 65000); bots(d); r = rate(d, 4); check('a round is never slowed down: every frame a picture, one each', r[0] > 50 and abs(r[0] - r[1]) < 1.5 and not r[4], r); check('two, one was said (the twist’s name stands where the three would be)', d.p.evaluate('__said.join()') == '2,1', d.p.evaluate('__said'))
    d.p.evaluate('clearInterval(__bi)'); d.wait('E.quiet(S.live)', 9); d.ev("(()=>{const s=S.live,i=E.cell(4,1),j=E.cell(5,5),m=E.cell(3,3);s.k[i]=E.SWIRL;s.own[i]=0;s.sp[i]=0;s.sp[j]=E.FIZZ;s.own[j]=0;s.sp[m]=E.PIN;s.own[m]=0;s.arm[0]=3})()"); time.sleep(.2); d.tap('[data-act=pause]'); time.sleep(.8)
    r = rate(d); check('behind Paused: 10 a second', 7 <= r[0] <= 13, r); rested(d, 'Paused after 10 seconds')
    k = d.p.evaluate(DIFF, 0); time.sleep(.3); age(d, 11000); time.sleep(.5); j = d.p.evaluate(DIFF, 7000); check('a touch wakes it, and nothing has jumped', k < .8 and j > 2 * k, (k, j)); print(f'     changed in the picture: {k:.2f}%, with a jump it would be {j:.2f}%')
    r = rate(d, 1.5); check('awake again', r[0] > 6, r); d.ev('(S.live.arm[0]=S.live.cfg.arm,0)'); d.p.mouse.click(4, 4); rested(d, 'and back to rest'); check('a full arm’s stripes stand still', d.ev("getComputedStyle(document.querySelector('.bar.full .arm>u')).animationPlayState==='paused'")); t = d.ev('S.live.t'); d.p.evaluate('__late.length=0'); d.tap('[data-act=unpause]'); check('Carry on from rest: three, two, one', d.wait("document.querySelector('.n321')", 3)); check('and on', d.wait('S.playing()&&S.live.t>' + str(t + 3), 6)); on_time([d], 'on time')
    r = rate(d); check('at full speed', r[0] > 50 and not r[4] and d.ev("getComputedStyle(document.querySelector('.bar.p0 .arm>u')).animationPlayState==='running'"), r)
    # the result
    d.ev('(S.live.score[0]=3,S.live.score[1]=0,S.live.len=S.live.t+15,0)'); check('the round ends', d.wait("S.over()&&document.querySelector('#over .pop')", 15)); time.sleep(.8); r = rate(d); check('behind the result: 10 a second', 7 <= r[0] <= 13, r); rested(d, 'the result after 10 seconds')
    k = d.ev('S.match.k'); d.p.evaluate('__late.length=0'); d.tap('[data-act=next]'); check('Next round from rest', d.wait(f'S.match.k==={k + 1}&&S.playing()', 9)); time.sleep(.3); on_time([d], 'on time')
def t_lesson(b):
    d = Dev(b, 'Ann'); d.ev('UI.acts.learn()'); d.wait('S&&S.live&&UI.lesson'); age(d, 65000); time.sleep(.5); r = rate(d); check('a lesson step is a round too: never slowed down', r[0] > 50 and not r[4], r)
    d.ev('UI.lessonStep(5)'); d.wait('S.playing()', 5); d.ev("(S.live.score[0]=2,S.live.over={p:0,how:'goal',t:S.live.t},S.live.phase='over',0)")
    check('You’ve got it', d.wait("/You’ve got it/.test(document.querySelector('#over').innerText)", 5)); rested(d, 'the end of the lesson'); d.tap('#over [data-act=home]'); check('and home from there', d.ev("UI.where==='home'")); r = rate(d, 1); check('moving', r[0] > 15, r)
def t_report(b):
    d = Dev(b, 'Ann'); d.tap('[data-act=solo]'); d.tap('[data-act=startsolo]'); d.wait('S&&S.playing()', 9); d.tap('[data-act=pause]'); d.wait("document.querySelector('#over.on')"); d.tap('#over [data-act=report]'); d.p.locator('#report-sheet textarea').fill('From a rested page')
    age(d, 11000); time.sleep(.6); r = rate(d); check('Report a problem over a paused round: no pictures after 10 seconds, a look now and then whether it has closed', r[0] == 0 and r[1] < 6, r); d.p.locator('#report-sheet .go').click(); age(d, 11000)
    d.wait("!document.querySelector('#report-sheet')", 6); t0 = time.time(); check('it closes by itself, and the Paused pop is back without a touch', d.wait("document.querySelector('#over.on')&&document.querySelector('#over').innerText.includes('Paused')", 2), time.time() - t0); rested(d, 'Paused')
def t_pair(b):
    a, c = pair(b, best=2); watch(a, c); [age(x, 65000) for x in (a, c)]; n = [x.p.evaluate('__c[3]') for x in (a, c)]; st = set(); t0 = time.time(); ra, rc = rate(a, 6), None
    while time.time() - t0 < 14: st |= {a.ev('N.status(Date.now())'), c.ev('N.status(Date.now())')}; time.sleep(.2)
    sec = time.time() - t0; n = [round((x.p.evaluate('__c[3]') - k) / sec, 2) for x, k in zip((a, c), n)]; check('the lobby: no pictures, a few frames', ra[0] == 0 and ra[1] < 6, ra); check('both keep saying they are there', st == {'ok'} and all(.6 < x < 1.6 for x in n), (st, n)); print('     packets a second', n)
    begin(a, c); time.sleep(.3); on_time((a, c), 'the round starts on time on both, from a rested lobby'); check('two, one on both', all(x.p.evaluate('__said.join()') == '2,1' for x in (a, c)), [x.p.evaluate('__said') for x in (a, c)])
    bots(a, c, lv=1); [age(x, 65000) for x in (a, c)]; r = rate(a, 3); q = rate(c, 3); check('the round at full speed on both', all(x[0] > 48 and abs(x[0] - x[1]) < 1.5 and not x[4] for x in (r, q)), (r, q))
    for p, o, n in ((c, a, 'Ben'), (a, c, 'Ann')):
        p.tap('[data-act=pause]'); check(f'{n} pauses', o.wait("S.status(Date.now())==='theypaused'", 4)); [age(x, 11000) for x in (p, o)]; time.sleep(4); r, q = rate(p), rate(o)
        check('both at rest: no pictures, the packets as often as in a round', all(x[0] == 0 and x[3] > 4.4 for x in (r, q)), (r, q)); check('and still there for each other', p.ev('S.status(Date.now())') == 'paused' and o.ev('S.status(Date.now())') == 'theypaused')
        [x.p.evaluate('__late.length=__said.length=0') for x in (a, c)]; t = o.ev('S.live.t'); p.tap('[data-act=unpause]'); check(f'{n} carries on', all(x.wait(f'S.playing()&&S.live.t>{t + 3}', 8) for x in (a, c))); on_time((a, c), 'on time on both'); check('after three, two, one', all(x.p.evaluate('__said.join()') == '3,2,1' for x in (a, c)), [x.p.evaluate('__said') for x in (a, c)])
    # the line goes, both wait at rest, and it comes back
    RELAY.go_down(); t0 = time.time(); ok = all(x.wait("S.status(Date.now())==='away'", 9) for x in (a, c)); check('a dropped line: both wait', ok and time.time() - t0 < 6, time.time() - t0); time.sleep(1.2); [age(x, 11000) for x in (a, c)]; time.sleep(.6); r, q = rate(a), rate(c); check('at rest', all(x[0] == 0 and x[1] < 4 for x in (r, q)), (r, q)); time.sleep(2)
    [x.p.evaluate('__late.length=0') for x in (a, c)]; t = a.ev('S.live.t'); RELAY.come_up(); check('and go on when it is back', all(x.wait(f'S.playing()&&S.live.t>{t + 5}', 20) for x in (a, c)), [x.ev('S.status(Date.now())') for x in (a, c)]); on_time((a, c), 'on time on both')
    same(a, c); clean(a, c); [x.wait("document.querySelector('#over .pop')", 4) for x in (a, c)]; time.sleep(1); [age(x, 11000) for x in (a, c)]; time.sleep(.6); r, q = rate(a), rate(c); check('the result: both at rest', all(x[0] == 0 and x[1] < 6 for x in (r, q)), (r, q))
    time.sleep(3); [x.p.evaluate('__late.length=__said.length=0') for x in (a, c)]; c.tap('[data-act=next]'); check('one waits for the other', c.wait("document.querySelector('.pop [data-act=next]').disabled", 3)); age(c, 11000); time.sleep(3); check('at rest', rate(c)[0] == 0); a.tap('[data-act=next]')
    check('round two starts', all(x.wait('S.match.n===2&&S.playing()', 9) for x in (a, c))); time.sleep(.3); on_time((a, c), 'on time on both, one of them from rest'); check('two, one on both', all(x.p.evaluate('__said.join()') == '2,1' for x in (a, c)), [x.p.evaluate('__said') for x in (a, c)])
def t_gone(b):
    """A hidden page sends nothing, as ever: the other device says so after three and a half seconds, and the lobby goes on when it is back"""
    a, c = pair(b); [age(x, 65000) for x in (a, c)]; time.sleep(2); c.p.evaluate("Object.defineProperty(document,'hidden',{get:()=>window.__hide,configurable:true}),window.__hide=true,document.dispatchEvent(new Event('visibilitychange'))"); time.sleep(.2); n = c.p.evaluate('__c[3]'); t0 = time.time(); ok = a.wait("N.status(Date.now())==='away'", 8); s = time.time() - t0
    check('the other device says it lost touch', ok and 2 < s < 5, s); check('in words too', a.wait("document.querySelector('#page').innerText.includes('Lost touch')", 2)); time.sleep(1.5); check('nothing was sent from the hidden page', c.p.evaluate('__c[3]') == n, c.p.evaluate('__c[3]') - n)
    c.p.evaluate("window.__hide=false,document.dispatchEvent(new Event('visibilitychange'))"); check('back at once', a.wait("N.status(Date.now())==='ok'", 2) and c.wait("N.status(Date.now())==='ok'", 2)); begin(a, c)
    # left for good while the other one is at rest
    c.tap('[data-act=pause]'); a.wait("S.status(Date.now())==='theypaused'", 4); age(a, 11000); time.sleep(1); c.tap('[data-act=leave]'); check('the other one is told, from rest', a.wait("/Ben left/.test(document.querySelector('#over').innerText)", 3)); age(a, 11000); time.sleep(.6); r = rate(a); check('and rests', r[0] == 0 and r[1] < 6, r)
def t_real(b):
    d = Dev(b, 'Ann'); time.sleep(66); r = rate(d, 5); check('the title screen really left alone for over a minute: at rest', r[:3] == [0, 0, 0], r)
    d.tap('[data-act=solo]'); d.tap('[data-act=startsolo]'); d.wait('S&&S.playing()', 9); time.sleep(1); d.tap('[data-act=pause]'); time.sleep(12.5); r = rate(d, 5); check('a paused round really left alone: at rest', r[:3] == [0, 0, 0], r)

if __name__ == '__main__':
    T = {k[2:]: v for k, v in globals().items() if k.startswith('t_')}; names = sys.argv[1:] or [k for k in T if k != 'real']
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'])
        for n in names:
            print('== ' + n); e2e.line(); e0 = len(e2e.ERRS)
            try: T[n](b)
            except Exception as e: check(n + ' ran to the end', False, e)
            check('no errors on the pages', len(e2e.ERRS) == e0, e2e.ERRS[e0:e0 + 4]); [c.close() for c in b.contexts]
        b.close()
    print(f'{len(e2e.FAILS)} FAILED: {e2e.FAILS}' if e2e.FAILS else 'all passed'); sys.exit(bool(e2e.FAILS))
