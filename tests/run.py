#!/usr/bin/env python3
"""Rules and balance in macOS's jsc (no Node needed).
  run.py                      the tests (rules_test.js, mirror_test.js, sync_test.js)
  run.py sync N [rest]        N whole matches over bad lines; rest: on devices that sleep while no round is running, as the page does
  run.py play LEVEL LEVEL N [twist] ['{"cfg":{"zone":3}}']   N rounds between two computer players, and what they were like"""
import os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
def mirrored(e):
    # for mirror_test.js: every coin flip in the rules can be turned round
    a = 'const c = kind === GOLD && free.includes(3) ? 3 : free[rnd(s, free.length)]'; assert 's.t & 1' in e and a in e
    return 'const MIR = { on: 0 };\n' + e.replace('s.t & 1', '((s.t & 1) ^ MIR.on)').replace(a, 'const z_ = rnd(s, free.length), c = kind === GOLD && free.includes(3) ? 3 : free[MIR.on ? free.length - 1 - z_ : z_]')
def run(test, head='', src=('engine.js', 'bot.js', 'session.js')):
    js = head + '\n'.join(open(os.path.join(R, 'src', f), encoding='utf-8').read() for f in src if os.path.exists(os.path.join(R, 'src', f))) + '\n' + open(os.path.join(R, 'tests', test), encoding='utf-8').read()
    if test == 'mirror_test.js': js = mirrored(js)
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t: t.write(js)
    p = subprocess.run([JSC, t.name], capture_output=True, text=True); os.unlink(t.name); return p
if __name__ == '__main__':
    if sys.argv[1:2] == ['play']:
        import json
        a, b, n = sys.argv[2], sys.argv[3], int(sys.argv[4]); tw = sys.argv[5] if len(sys.argv) > 5 else 'plain'; extra = sys.argv[6] if len(sys.argv) > 6 else '{}'
        with ThreadPoolExecutor(6) as ex: out = list(ex.map(lambda k: run('play.js', f"const LA={a},LB={b},GAMES={n // 6 + 1},SEED0={k * 100003 + 5},TWIST='{tw}',KNOB={extra};\n"), range(6)))
        rows = []
        for p in out:
            if p.returncode or not p.stdout.strip(): print(p.stdout[-2000:], p.stderr[-2000:]); sys.exit(1)
            rows += json.loads(p.stdout.strip().splitlines()[-1])
        m = lambda f: sum(f(r) for r in rows) / len(rows)
        q = lambda f, x: sorted(f(r) for r in rows)[int(x * (len(rows) - 1))]
        print(f"{len(rows)} rounds {tw} L{a} v L{b} {extra}")
        print(f"  A wins {m(lambda r: r['w'] == 0):.3f}  draw {m(lambda r: r['w'] == 2):.3f}  near seat wins {m(lambda r: r['seat'] == 0):.3f}   by goal {m(lambda r: r['how'] == 'goal'):.2f} time {m(lambda r: r['how'] == 'time'):.2f} extra {m(lambda r: r['how'] == 'extra'):.2f} lean {m(lambda r: r['how'] == 'lean'):.2f}")
        print(f"  seconds mean {m(lambda r: r['t']) / 30:.0f}  10% {q(lambda r: r['t'], .1) / 30:.0f}  50% {q(lambda r: r['t'], .5) / 30:.0f}  90% {q(lambda r: r['t'], .9) / 30:.0f}   score {m(lambda r: r['s'][0]):.2f}-{m(lambda r: r['s'][1]):.2f}  margin {m(lambda r: abs(r['s'][0] - r['s'][1])):.2f}")
        print(f"  lead changes {m(lambda r: r['lead']):.2f}  winner was behind {m(lambda r: r['behind']):.2f}  half-time leader wins {sum(r['half'] == r['w'] for r in rows if r['half'] >= 0) / max(1, sum(r['half'] >= 0 for r in rows)):.2f}")
        print(f"  near misses (one row from home, then pulled back) {m(lambda r: r['saves']):.1f}   direction changes per mallow {m(lambda r: r['turns']):.1f}   seconds a mallow lives {m(lambda r: r['life']) / 30:.1f}")
        print(f"  matches open {m(lambda r: r['open']):.1f}  lowest {m(lambda r: r['low']):.1f}  shakes {m(lambda r: r['shake']):.2f}   pops from cascades {m(lambda r: r['casc']):.2f}  homes by cascade {m(lambda r: r['cascHome']):.2f} by yank {m(lambda r: r['yankHome']):.2f}")
        print(f"  specials {m(lambda r: r['made']):.1f} (pin {m(lambda r: r['m1']):.1f} fizz {m(lambda r: r['m2']):.1f} swirl {m(lambda r: r['m3']):.2f})  switched, then set off {m(lambda r: r['stolen']):.2f}  yanks {m(lambda r: r['yanks']):.1f}  stuck {m(lambda r: r['nope']):.1f}  robbed {m(lambda r: r['robbed']):.1f} slips {m(lambda r: r['slip']):.1f}")
        sys.exit()
    if sys.argv[1:2] == ['sync']:
        with ThreadPoolExecutor(6) as ex: out = list(ex.map(lambda k: run('sync_test.js', f'const MATCHES={int(sys.argv[2]) // 6 + 1},FROM={k * 100000 + int(sys.argv[3] if sys.argv[3:] and sys.argv[3].isdigit() else 0)}' + (',REST=1' if 'rest' in sys.argv else '') + ';\n'), range(6)))
        for p in out: print(p.stdout + p.stderr)
        sys.exit(any(p.returncode or 'all passed' not in p.stdout for p in out))
    bad = 0
    for t, h in (('rules_test.js', ''), ('mirror_test.js', ''), ('sync_test.js', ''), ('sync_test.js', 'const REST=1;\n')):
        if not os.path.exists(os.path.join(R, 'tests', t)): continue
        p = run(t, h); print('== ' + t + (' (with rests)' if h else '') + '\n' + p.stdout + p.stderr); bad |= p.returncode or 'FAIL' in p.stdout or 'all passed' not in p.stdout
    sys.exit(1 if bad else 0)
