#!/usr/bin/env python3
"""Renders every sound and all the music, measures them, then works the switches in a live page.
  ../games-ios/.venv/bin/python tests/sfx_check.py           everything (about two minutes)
  ../games-ios/.venv/bin/python tests/sfx_check.py levels    just the table of levels, with the LV line the effects would need
  ../games-ios/.venv/bin/python tests/sfx_check.py live      just the live page"""
import functools, http.server, json, math, os, re, sys, threading
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# loudness wanted, in dB: the loudest 125 ms above 250 Hz, which is about what a phone speaker plays. What happens all the time is quiet,
# what decides the game is loud
WANT = {'lift': -27.5, 'tap': -26, 'swap': -25, 'tick': -23.5, 'shuffle': -21.5, 'react': -21, 'robbed': -21, 'nope': -20.5, 'pop': -20.5, 'pull': -20.5, 'join': -20, 'roll': -20, 'made': -19.5, 'fizz': -19.5,
        'full': -18.5, 'count': -18.5, 'golden': -18, 'swirl': -17.5, 'level': -17.5, 'lose': -17.5, 'yank': -16.5, 'go': -16.5, 'time': -16.5, 'home': -16, 'gold': -15, 'win': -14.5}
THEIRS = -6.5                                                     # and the other player's, against yours: 47% as loud
LEN = {'tap': (.03, .2), 'lift': (.03, .2), 'swap': (.06, .25), 'nope': (.15, .4), 'robbed': (.15, .4), 'pop': (.1, .4), 'tick': (.04, .3), 'pull': (.2, .5), 'yank': (.45, 1), 'home': (.5, 1.6), 'gold': (.7, 2.2), 'golden': (.8, 2), 'swirl': (.7, 1.8), 'win': (1.6, 3.5), 'lose': (1.6, 3.2), 'level': (1, 2.4)}      # seconds; anything else .15 to 1.7
SLOW = ('golden', 'level', 'win', 'swirl', 'made', 'full')        # these may build up; everything else has to answer the finger at once
MUSIC = {'home': -34, 'play': -36, 'rush': -34.5, 'extra': -36}   # the music's average over its first minute
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=R)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/tests/sfx.html'
# counts audio contexts, and records everything that reaches a live page's speaker
TAP = """(() => { const C = AudioContext; window.MADE = 0; window.AudioContext = class extends C { constructor(...a){ super(...a); window.MADE++; } };
  const con = AudioNode.prototype.connect; window.REC = []; window.CTX = null;
  const REC_JS = "registerProcessor('rec', class extends AudioWorkletProcessor { process([i]){ const L = i[0], R = i[1] || L, o = new Float32Array(128); if (L) for (let k = 0; k < 128; k++) o[k] = (L[k] + R[k]) / 2; this.port.postMessage({t: currentTime, a: o}); return true; } })";
  AudioNode.prototype.connect = function(d, ...a){ const c = this.context;      // recorded on the audio thread, so a busy page can't tear it
    if (d instanceof AudioDestinationNode && !(c instanceof OfflineAudioContext) && !c.__rec && this instanceof WaveShaperNode){ c.__rec = true; window.CTX = c;
      c.audioWorklet.addModule(URL.createObjectURL(new Blob([REC_JS], {type: 'text/javascript'}))).then(() => { const n = new AudioWorkletNode(c, 'rec', {numberOfOutputs: 0}); n.port.onmessage = e => { REC.push(e.data); if (REC.length > 12000) REC.shift(); }; con.call(this, n); }); }
    return con.call(this, d, ...a); };
  window.span = (t0, t1) => { let e = 0, n = 0, j = 0, pk = 0, p = null; for (const r of REC) if (r.t >= t0 && r.t < t1) for (const x of r.a){ e += x * x; n++; pk = Math.max(pk, Math.abs(x)); if (p !== null) j = Math.max(j, Math.abs(x - p)); p = x; } return {rms: 20 * Math.log10(Math.max(1e-7, Math.sqrt(e / Math.max(1, n)))), jump: j, peak: pk, n}; };
})();"""
bad = []
def ok(c, what):
    print(('ok    ' if c else 'FAIL  ') + what)
    if not c: bad.append(what)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True); pg = b.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None)
    pg.on('request', lambda r: errs.append('asked for ' + r.url) if not re.search(r'/tests/sfx\.html|/src/sfx\.js|favicon|^blob:', r.url) else None)
    pg.route('**/favicon.ico', lambda r: r.fulfill(status=204)); pg.add_init_script(TAP); pg.goto(URL); J = pg.evaluate; names = J('SFX.names')
    src = open(os.path.join(R, 'src/sfx.js'), encoding='utf-8').read(); LIVE, TABLE = 'live' in sys.argv, 'levels' in sys.argv
    M = lambda n, sec, o={}: J('a => measure(...a)', [n, sec, o]); new, far = {}, {}; av = lambda X, k: sum(x[k] for x in X) / len(X)
    if not LIVE:
        print(f"{'':9}{'raw pk':>7}{'peak':>7}{'phone':>7}{'want':>7}{'theirs':>7}{'length':>7}{'rise':>6}{'centre':>7}{'harsh':>6}{'<250':>6}   theirs: centre, length")
        for n in names:
            sec = 4 if n in ('win', 'lose') else 2.6; w = WANT[n]
            A = [M(n, sec, {'raw': True, 'seed': s}) for s in range(1, 6)]; B = [M(n, sec, {'raw': True, 'seed': s, 'me': False}) for s in range(1, 6)]; F = M(n, sec, {'seed': 1}); G = M(n, sec, {'seed': 1, 'me': False})
            now = [float(x) for x in re.search(r"[{ ]" + n + r": \[([\d.]+), ([\d.]+), ([\d.]+)\]", src).groups()]; a, t = av(A, 'phone'), av(B, 'phone'); far[n] = t; small = av(B, 'hard') - av(A, 'hard'); lo, hi = LEN.get(n, (.15, 1.7)); rp = max(x['peak'] for x in A)
            new[n] = [now[0] * 10 ** ((w - a) / 20), now[1], now[2] * 10 ** ((w + THEIRS - t) / 20)]
            print(f"{n:9}{rp:7.2f}{F['peak']:7.2f}{a:7.1f}{w:7.1f}{t - a:7.1f}{av(A, 'len'):7.2f}{av(A, 'rise') * 1000:5.0f}m{av(A, 'centre'):7.0f}{av(A, 'harsh'):6.2f}{av(A, 'low'):6.2f}   {av(B, 'centre'):5.0f} {av(B, 'len'):5.2f}")
            if TABLE: continue
            for who, X in (('', A + [F]), (' (theirs)', B + [G])):
                f = [k for k, c in {'NaN': any(x['nan'] for x in X), 'silent': min(x['peak'] for x in X) < .01, 'peak': X[-1]['peak'] >= .9, 'length': not all((lo if not who else min(lo, .3) * .5) <= x['len'] <= hi for x in X), 'starts late': max(x['first'] for x in X) > .012, 'slow to speak': n not in SLOW and max(x['rise'] for x in X) > .05,
                    'never ends': max(x['end'] for x in X) > -70, 'clicks': sum(x['spikes'] for x in X) > 0, 'offset': max(abs(x['dc']) for x in X) > .002, 'shrill': av(X, 'harsh') > .2 or av(X, 'centre') > 2100, 'lost on a phone': av(X, 'low') > (.4 if not who else .5)}.items() if c]
                if f: ok(False, n + who + ': ' + ', '.join(f))
            if rp > (1.1 if w >= -16 else .9): ok(False, f'{n}: leans on the limiter ({rp:.2f})')
            if abs(a - w) > 1.2: ok(False, f'{n}: loudness {a:.1f}, wanted {w}')
            if not (-8.5 < t - a < -5 and small > -10.5 and av(B, 'centre') < av(A, 'centre') * .88): ok(False, f"{n}: theirs should be quieter and duller, and not lost on a small speaker ({t - a:.1f} dB, {small:.1f} over 450 Hz, {av(B, 'centre'):.0f} against {av(A, 'centre'):.0f} Hz)")
        if TABLE: print(', '.join(f"{k}: [{v[0]:.3g}, {v[1]:g}, {v[2]:.3g}]" for k, v in new.items()))
        else: ok(not bad, f"all {len(names)} effects: heard, right length, start at once, end, no clicks, not shrill, at the level wanted, and the other player's about 47% as loud and duller")
        mus = {}
        for m in MUSIC:
            x = M('music:' + m, 60, {'raw': True}); mus[m] = x; print(f"music {m:6} raw peak {x['peak']:.3f}, average {x['all']:.1f} (want {MUSIC[m]}), loudest moment {x['phone']:.1f}, centre {x['centre']:.0f}, harsh {x['harsh']:.3f}, <250 {x['low']:.2f}, spikes {x['spikes']}, round after {J('m => SFX.loop(m)', m):.0f} s")
    if TABLE: b.close(); sys.exit()
    # ---- the names, the notes, the pile ----
    table = re.search(r'\| name \| when \|\n\|[-| ]+\n((?:\|.*\n)+)', open(os.path.join(R, 'DESIGN.md'), encoding='utf-8').read()).group(1)
    asked = [w for row in table.splitlines() for w in re.sub(r'`.*', '', row.split('|')[1]).replace(' ', '').split(',') if w]
    ok(sorted(names) == sorted(asked), f'the {len(asked)} names are the ones in DESIGN.md'); ok('</scr' + 'ipt' not in src and 'fetch(' not in src and 'import ' not in src, 'plain script')
    if not LIVE:
        for me in (True, False):
            f = [J('a => ring(...a)', [n, me, n]) for n in range(1, 12)]; st = [12 * math.log2(y / x) for x, y in zip(f, f[1:])]; pc = [round(69 + 12 * math.log2(x / 440)) % 12 for x in f]
            ok(min(st) > 1.4 and all(q in (5, 7, 9, 10, 0, 2, 4) for q in pc), ('your' if me else 'their') + ' pops climb, in the key of the tune: ' + ' '.join(f'{x:.0f}' for x in f) + ' Hz')
        same = [M('pop', .5, {'seed': s, 'raw': True}) for s in range(1, 9)]; ok(len({round(x['phone'], 2) for x in same}) > 5 and max(x['phone'] for x in same) - min(x['phone'] for x in same) < 3, f"no two pops quite alike ({min(x['phone'] for x in same):.1f} to {max(x['phone'] for x in same):.1f} dB)")
        for n, ks in (('pop', (1, 2, 3, 4, 6, 9, 12)), ('home', (1, 3, 5)), ('pull', (1, 2, 3, 4)), ('tick', (10, 9, 3, 2, 1))):
            for me in (True, False) if n != 'tick' else (True,):
                X = [[M(n, 2, {'raw': True, 'seed': s, 'n': k, 'me': me}) for s in range(1, 6)] for k in ks]; lv = [av(x, 'phone') for x in X]; w = WANT[n] + (0 if me else THEIRS)
                ok(all(abs(q - w) < (2.2 if n != 'tick' or k > 3 else 5) for q, k in zip(lv, ks)) and all(av(x, 'centre') < 2150 and av(x, 'harsh') < .1 and max(y['peak'] for y in x) < .9 for x in X), f"{'your' if me else 'their'} {n}, n = {', '.join(map(str, ks))}: {' '.join(f'{q:.0f}' for q in lv)} dB, centre {' '.join(str(round(av(x, 'centre'))) for x in X)} Hz")
        floor = min((v, n) for n, v in far.items() if n in ('pop', 'pull', 'made', 'roll', 'fizz', 'swirl', 'yank', 'home', 'gold'))      # what matters of what they do
        for m in ('play', 'rush'): ok(floor[0] - mus[m]['all'] > 7 and floor[0] > mus[m]['phone'] - 1.5, f"{m}: even the other player's quietest ({floor[1]}) stands {floor[0] - mus[m]['all']:.1f} dB over the music, {floor[0] - mus[m]['phone']:.1f} against its loudest moment")
        for m, x in mus.items():
            pops, fx = WANT['pop'], sorted(WANT.values())[len(WANT) // 2]
            ok(abs(x['all'] - MUSIC[m]) < 1.2 and x['spikes'] == 0 and x['phone'] < pops - 2.5 and x['all'] < fx - 11, f"{m}: {fx - x['all']:.0f} dB under a middling effect, and its loudest moment {pops - x['phone']:.1f} dB under a pop")
        nt = J("m => SFX.render('music:' + m, SFX.loop(m) + 4).then(a => a.notes)", 'play'); BAR = 2; sig = lambda k: tuple((round((x['t'] - .06 - k * BAR) * 4) , x['on'], x['m']) for x in nt if k * BAR <= x['t'] - .05 < (k + 1) * BAR)
        ok(J("SFX.loop('play')") >= 32 and len({sig(k) for k in range(8, 16)} & {sig(k) for k in range(0, 8)}) <= 4, f"play goes {J('SFX.loop(`play`)') / BAR:.0f} bars before it repeats ({len({sig(k) for k in range(72)})} of them different)")
        twelve = [{'at': 1, 'play': q, 'n': 3, 'me': i % 2 == 0} for i, q in enumerate(('home', 'yank', 'pop', 'pop', 'gold', 'pull', 'swirl', 'fizz', 'roll', 'made', 'full', 'go'))]
        for what, L in (('twelve effects at once over the rush', twelve), ('the same, all yours', [{**x, 'me': True} for x in twelve]), ('every effect there is, twice', [{'at': 1, 'play': q, 'me': me} for q in names for me in (True, False)])):
            L = [{'at': 0, 'music': 'rush'}] + L; x = M(L, 5); r = M(L, 5, {'raw': True}); ok(x['peak'] < .98 and not x['nan'] and r['peak'] < 5, f"{what}: {r['peak']:.2f} before the limiter, {x['peak']:.3f} after")
        busy = J("BUSY.map(([t, play, n, me]) => ({at: t / 1000, play, n: n || undefined, me}))"); x = M([{'at': 0, 'music': 'play'}] + busy, 11); r = M([{'at': 0, 'music': 'play'}] + busy, 11, {'raw': True}); ok(x['peak'] < .9 and r['peak'] < 1.6, f"ten busy seconds of two players: {r['peak']:.2f} before the limiter, {x['peak']:.3f} after")
        q = J("(async () => { const e = async raw => rms(await SFX.render('tap', .3, {v: .2, raw, seed: 4})); return await e(false) / await e(true); })()"); ok(.95 < q < 1.05, f'the limiter leaves quiet sounds alone (x{q:.3f})')
        # ---- the joins ----
        for x, y in (('play', 'rush'), ('home', 'play'), ('rush', 'extra'), ('extra', 'home'), ('rush', 'play')):
            r = J("async ([x, y]) => { const L = [{at: 0, music: x}, {at: 9.13, music: y}], a = await trace(L, 16, .5), n = (await SFX.render(L, 16)).notes, m = (await SFX.render('music:' + x, 16)).notes, own = (await trace('music:' + y, 16, .5)).lv.slice(1); return {...a, n, m, low: Math.min(...own)}; }", [x, y]); lv = r['lv'][2:]
            bpm = {k: float(v) for k, v in re.findall(r'(\w+): \{bpm: (\d+)', src)}; beat = lambda k: 60 / bpm[k]; on = sorted({round(q['t'], 2) for q in r['n']}); gap = max(v - u for u, v in zip(on, on[1:]) if 8 < u < 11); T = next(.06 + k * beat(x) for k in range(99) if .06 + k * beat(x) >= 9.18 - 1e-6); landed = min(abs(q['t'] - T) for q in r['n'])
            ok(not r['nan'] and not r['spikes'] and landed < .012 and gap <= max(beat(x), beat(y)) * 1.12 and min(lv[14:19]) > min(min(lv[:14]), r['low']) - 3 and max(r['jump'][17:22]) < max(r['jump']) * 1.01 + 1e-6, f"{x} to {y}: on the beat at {T:.2f} s ({landed * 1000:.0f} ms off), widest gap {gap:.2f} s, {' '.join(str(round(q)) for q in r['lv'][16:24])} dB across it")
            if (x, y) == ('play', 'rush'):
                tune = lambda ns: [q['m'] for q in ns if q['on'] == 'mar']; A, Z = tune(r['n']), tune(r['m']); ok(len(A) > len(Z) and A[:len(Z)] == Z, f'and the tune goes straight on, note for note ({len(Z)} of them), only faster ({len(A)} in the same time)')
        r = J("async () => { const L = [{at: 0, music: 'play'}]; for (let i = 0; i < 8; i++) L.push({at: 3 + i * .11, music: ['rush', 'extra', null, 'home'][i % 4]}); L.push({at: 4.2, music: 'play'}); const a = await SFX.render(L, 12), n = a.notes.filter(x => x.t > 5.5), bas = n.filter(x => x.on === 'bas').map(x => x.t); return {peak: a.peak, sp: spikes(a), gaps: bas.slice(1).map((x, i) => x - bas[i])}; }"); ok(r['sp'] == 0 and r['peak'] < .9 and min(r['gaps']) > .4, 'changing its mind nine times in a second leaves one band playing')
    # ---- a live page ----
    J("SFX.play('pop'); SFX.music('home'); SFX.hold(false)"); pg.wait_for_timeout(200); ok(J('MADE') == 0 and J('SFX.stats().state') == 'none', 'nothing exists before the first touch')
    pg.mouse.click(5, 5); pg.wait_for_timeout(2500); ok(J('MADE') == 1 and J('SFX.stats().state') == 'running', 'a touch starts it'); lvl = lambda s=1: J(f'span(CTX.currentTime - {s}, CTX.currentTime).rms')
    ok(lvl() > -55, f'music asked for before the touch is playing ({lvl():.0f} dB)')
    def silent(js, what, back, wait=2600):
        J("SFX.play('gold'); SFX.play('win')"); pg.wait_for_timeout(300); loud = lvl(.15); t = J(f'(() => {{ const t = CTX.currentTime; {js}; return t; }})()'); pg.wait_for_timeout(700); s = J(f'span({t} + .12, {t} + .6)'); st = J('SFX.stats()')
        ok(loud > -40 and s['rms'] < -70, f"{what}: {loud:.0f} dB, then {s['rms']:.0f} a tenth of a second later"); J(back); pg.wait_for_timeout(wait); return st
    J('SFX.musicOn(false)'); pg.wait_for_timeout(500); st = silent('SFX.on(false)', 'on(false) with no music', 'SFX.on(true)', 900); ok(st['nodes'] == 0, 'and its voices are freed')
    J("SFX.musicOn(true); SFX.music('play')"); pg.wait_for_timeout(4200); base = J('span(CTX.currentTime - 3, CTX.currentTime)'); ok(base['rms'] > -50, f"musicOn(true) brings it back ({base['rms']:.0f} dB)")
    t = J("(() => { const t = CTX.currentTime; SFX.musicOn(false); return t; })()"); pg.wait_for_timeout(700); s = J(f'span({t} + .15, {t} + .6)'); ok(s['rms'] < -70 and J('SFX.stats().nodes') == 0, f"musicOn(false): {s['rms']:.0f} dB, everything freed")
    J("SFX.musicOn(true)"); pg.wait_for_timeout(2500); J("SFX.play('win')"); pg.wait_for_timeout(400); a = lvl(.2); J('SFX.on(false)'); pg.wait_for_timeout(2700); s = lvl(2); ok(a > base['rms'] + 8 and abs(s - base['rms']) < 5 and J('SFX.stats().fx') == 0, f"on(false) with music on: {a:.0f} dB, then just the music ({s:.0f})"); J('SFX.on(true)')
    st = silent('SFX.hold(true)', 'hold(true)', 'SFX.play("pop"); SFX.init(); 0', 300); ok(st['nodes'] == 0 and st['state'] == 'suspended', 'held: suspended, nothing left over'); pg.mouse.click(5, 5); pg.wait_for_timeout(200); ok(J('SFX.stats().state') == 'suspended' and J('MADE') == 1, 'a touch while held does nothing')
    J('SFX.hold(false)'); pg.wait_for_timeout(2500); ok(J('SFX.stats().state') == 'running' and lvl() > -55 and J('SFX.stats().playing') == 'play', 'let go: the music comes back')
    J('for (let i = 0; i < 7; i++) SFX.hold(i % 2 === 0)'); pg.wait_for_timeout(600); ok(J('SFX.stats().state') == 'suspended', 'hold flicked on and off ends held'); J('SFX.hold(false)'); pg.wait_for_timeout(1500)
    J("Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(400); x = J('SFX.stats().state'); J("SFX.hold(true); SFX.hold(false)"); pg.wait_for_timeout(200); y = J('SFX.stats().state')
    J("Object.defineProperty(document, 'hidden', {value: false, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(1500); ok(x == y == 'suspended' and J('SFX.stats().state') == 'running' and lvl() > -55, 'a hidden page is silent even if nobody calls hold, and comes back')
    J('CTX.suspend()'); pg.wait_for_timeout(1500); ok(J('SFX.stats().state') == 'running' and lvl(.5) > -60, 'stopped from outside (a phone call): it starts itself again')
    for c in ('rush', 'extra', 'home', 'play'):
        J(f"SFX.music('{c}')"); pg.wait_for_timeout(2600); ok(J('SFX.stats().playing') == c and lvl(1.5) > -56, f'live, {c} plays ({lvl(1.5):.0f} dB)')
    J('SFX.music(null)'); pg.wait_for_timeout(3200); st = J('SFX.stats()'); ok(st['nodes'] == 0 and lvl(.5) < -90, 'music(null) fades out and frees everything')
    # ---- how much it asks of a phone ----
    J("SFX.music('rush')"); pg.wait_for_timeout(1200)
    x = J("(async () => { let v = 0, n = 0, ms = 0, k = 0; const t0 = performance.now(); for (const [t, p, q, me] of BUSY){ const w = t - (performance.now() - t0); if (w > 0) await sleep(w); const a = performance.now(); SFX.play(p, {n: q || undefined, me}); ms = Math.max(ms, performance.now() - a); k++; const s = SFX.stats(); v = Math.max(v, s.fx); n = Math.max(n, s.nodes); } return {v, n, ms, k}; })()")
    ok(x['v'] <= 12 and x['n'] < 420 and x['ms'] < 8, f"ten busy seconds over the rush: {x['k']} effects, {x['v']} voices and {x['n']} nodes at most, the slowest took {x['ms']:.1f} ms to start"); pk = J('span(CTX.currentTime - 9, CTX.currentTime).peak'); ok(.1 < pk < .98, f'and peaked at {pk:.2f}')
    J("for (let i = 0; i < 5; i++) for (const n of SFX.names) for (const me of [true, false]) SFX.play(n, {n: i, me})"); st = J('SFX.stats()'); pg.wait_for_timeout(400); x = J('span(CTX.currentTime - .4, CTX.currentTime)'); ok(st['fx'] <= 12 and x['peak'] < .98, f"260 asked for at once: {st['fx']} voices, peak {x['peak']:.2f}"); J('SFX.music(null)'); pg.wait_for_timeout(5500); ok(J('SFX.stats().nodes') == 0, 'and all of it is freed')
    J("for (let i = 0; i < 9; i++) SFX.play('pop', {n: 1 + i, me: i % 2 === 0})"); ok(J('SFX.stats().fx') == 6, 'three of a kind at most from each player')
    J("for (const x of [undefined, null, 'zilch', '__proto__', 'constructor', 7, {}]){ SFX.play(x); SFX.music(x); } SFX.play('tap', null); SFX.play('tap', 'x'); SFX.play('tap', {v: 'x', n: NaN}); for (const n of SFX.names) for (const q of [-4, 0, 2.7, 99, '3', null, Infinity]) SFX.play(n, {v: q, n: q, me: q}); SFX.hold(); SFX.on(true); SFX.musicOn(true); SFX.init(); SFX.init()")
    r = J("Promise.all([SFX.render('zilch', 1), SFX.render(null, 'x'), SFX.render('music:zz', 1), SFX.render([{}], 1)]).then(a => a.map(x => x.length + ':' + x.peak))"); ok(all(x.endswith(':0') for x in r), 'odd arguments are shrugged off'); pg.close(run_before_unload=False)
    for what, js in (('no WebAudio at all', 'delete window.AudioContext; delete window.webkitAudioContext; delete window.OfflineAudioContext;'), ('an old Safari', 'window.webkitAudioContext = AudioContext; delete window.AudioContext; delete window.StereoPannerNode; delete BaseAudioContext.prototype.createStereoPanner;')):
        p2 = b.new_page(); p2.on('pageerror', lambda e: errs.append(str(e))); p2.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); p2.route('**/favicon.ico', lambda r: r.fulfill(status=204)); p2.add_init_script(js); p2.goto(URL); p2.mouse.click(5, 5); p2.click('#mu-play'); p2.click('#fx-home'); p2.click('#sw-hold'); p2.click('#sw-hold'); p2.wait_for_timeout(400); st = p2.evaluate('SFX.stats()')
        ok(st['state'] == ('none' if what.startswith('no') else 'running') and (what.startswith('no') or st['playing'] == 'play'), f'{what}: ' + ('silent, no errors' if what.startswith('no') else 'plays')); p2.close()
    ok(not errs, 'no page errors ' + str(errs[:4])); b.close()
print('SFX CHECK: ' + ('all passed' if not bad else f'{len(bad)} FAILED')); sys.exit(1 if bad else 0)
