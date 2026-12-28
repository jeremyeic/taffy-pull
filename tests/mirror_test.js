// Fair from both ends: every round is played twice, the second time turned half way round with the players exchanged. After every step
// the two boards must still be each other's mirror image. Coin flips (whose turn it is to be first, where a mallow arrives) are mirrored too (run.py, `mirrored`).
let bad = 0, steps = 0, games = 0; const why = {};
const F = i => E.N - 1 - i;
for (let g = 0; g < 400; g++) {
  let r = g * 7919 + 3; const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return (r >>> 8) / 16777216; };
  const o = { seed: g * 31 + 11, twist: Object.keys(E.TWISTS)[g % 5] }; MIR.on = 0; const a = E.newRound(o); MIR.on = 1; const b = E.newRound(o); const next = [20, 20]; games++;
  while (!a.over && a.t < 6000) {
    const q = []; for (const p of [0, 1]) if (a.t >= next[p]) { const m = BOT.choose(a, p, 2, rnd); next[p] = a.t + 8 + rnd() * 40 | 0; if (m) q.push(m); }
    const c = q.map(m => m.y ? { p: 1 - m.p, y: b.id[F(E.where(a, m.y))] } : { p: 1 - m.p, a: b.id[F(E.where(a, m.a))], b: b.id[F(E.where(a, m.b))] });
    MIR.on = 0; E.step(a, q); MIR.on = 1; E.step(b, c); steps++;
    if (a.ev.some(e => e.e === 'shake')) break;                       // a shuffle is a coin flip of its own
    let d = ''; const sw = x => x < 2 ? 1 - x : x;
    for (let i = 0; i < E.N && !d; i++) if (a.k[i] !== b.k[F(i)]) d = 'candy'; else if (a.sp[i] !== b.sp[F(i)]) d = 'special'; else if (a.own[i] !== sw(b.own[F(i)])) d = 'owner'; else if (a.st[i] !== b.st[F(i)]) d = 'moving'; else if (a.k[i] === E.EMPTY && a.by[i] !== sw(b.by[F(i)])) d = 'by';
    if (!d) for (const f of ['score', 'arm', 'pops', 'stick']) if (a[f][0] !== b[f][1] || a[f][1] !== b[f][0]) d = f;
    if (d) { bad++; const k = d + ' after ' + [...new Set(a.ev.map(e => e.e))].join('+'); why[k] = (why[k] || 0) + 1; if (bad < 4) print(`round ${g} step ${a.t} ${o.twist}: ${d} ` + JSON.stringify(a.ev).slice(0, 700)); break; }
  }
}
if (steps < 1e5) { bad++; print('too few steps ' + steps); }
print(bad ? `FAIL ${bad} of ${games} rounds differ: ` + JSON.stringify(why) : `all passed: ${games} rounds, ${steps} steps the same from both ends`);
