// Two devices playing whole matches over a bad line: delay, jitter, lost and overtaken packets, outages, pauses, reloads and clocks that
// disagree. They must end every round with the same board, and never drift apart.
// With REST the devices sleep as the page does (rest() in ui.js): with no round running they are only stepped when due() says so, when a packet
// came or when their player did something.
const RESTS = typeof REST === 'number', HALTED = ['paused', 'theypaused', 'away', 'left', 'version'];
let bad = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { bad++; print('FAIL ' + m); } };
const N = typeof MATCHES === 'number' ? MATCHES : 60;
let sums = { winds: 0, rounds: 0, rebases: 0, reloads: 0, outs: 0, pauses: 0, ms: 0, leaps: 0, steps: 0, skipped: 0 };
for (let g = (typeof FROM === 'number' ? FROM : 0), g1 = g + N; g < g1; g++) {
  let z = (g * 7919 + 12345) >>> 0; const rnd = () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return (z >>> 8) / 16777216; };
  Math.random = rnd;
  const lag = [20, 60, 120, 250][g % 4], jit = lag * [.2, 1, 2][g % 3], drop = [0, 0, .1, .3][(g >> 2) % 4], rough = g % 5 > 1;
  let T = 1000; const wire = []; const skew = [rnd() * 1e6, rnd() * 1e6], drift = [1, 1 + (rnd() - .5) * 4e-4];
  const clockOf = i => T * drift[i] + skew[i];
  const S = [null, null], up = [true, true]; let out = 0;              // out: no line until then
  const mk = i => SES.make({ mode: 'net', seat: i, names: i ? ['', 'Ben'] : ['Ana', ''], send: o => { if (T < out || rnd() < drop) return; wire.push({ to: 1 - i, at: T + lag / 2 + rnd() * jit, o: JSON.stringify(o) }); } });
  S[0] = mk(0); S[1] = mk(1);
  const next = [0, 0], results = [{}, {}], prev = [0, 0]; let end = 0, asleep = [0, 0], again = 0;
  const limit = 1000 * 60 * 16;
  for (; T < limit && !end; T += 16) {
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= T) { const w = wire.splice(i, 1)[0]; if (S[w.to] && T >= asleep[w.to]) { S[w.to].recv(JSON.parse(w.o), clockOf(w.to)); S[w.to].nap = 0; } }
    for (const i of [0, 1]) {
      const s = S[i]; if (!s || T < asleep[i]) continue;
      const now = clockOf(i); if (s.nap > T) sums.skipped++; else { s.frame(now); sums.steps++; }
      const L = s.live;
      if (RESTS && !(s.nap > T)) { if (L && L.t !== s.stood) { s.stood = L.t; s.stir = T; } s.nap = !L && !(s.match.k && s.countdown(now) > 60) || L && (s.over() || HALTED.includes(s.status(now))) && T - s.stir >= 500 ? T + Math.min(1000, s.due(now)) : 0; }
      if (L) {
        if (L.t - prev[i] > 6 && prev[i] > 0 && !s.fresh) { sums.leaps++; if (L.t - prev[i] > 20 && !s.stats.desyncs) ok(false, `match ${g} jumped ${L.t - prev[i]} steps`); } s.fresh = 0; prev[i] = L.t;
        if (s.playing() && L.t >= next[i]) { const m = BOT.choose(L, i, 1 + (g + i) % 3, rnd); if (m) { s.act(i, m); next[i] = L.t + 18 + rnd() * 40 | 0; } else next[i] = L.t + 6; }
        if (next[i] > L.t + 90) next[i] = L.t;
        const o = s.over(), rid = s.match.k + '#' + s.match.u; if (o && !results[i][rid]) { results[i][rid] = o.p + o.how + o.t + '.' + E.hash(s.base); if (i === 0) sums.rounds++; }
      }
      if (s.status(now) !== 'alone' && !s.isReady(i) && (!L || s.over()) && s.champion() < 0 && rnd() < .05) { s.ready(i); s.nap = 0; }
      if (rough && L && !s.over()) {
        const r = rnd();
        if (r < .00010) { s.pause(true); s.nap = 0; sums.pauses++; s.wake = T + 500 + rnd() * 6000; }
        else if (r < .00016) { asleep[i] = T + 300 + rnd() * 8000; s.nap = 0; }       // the app went to the background
        else if (r < .00022) { S[i] = mk(i); next[i] = 0; prev[i] = -1; sums.reloads++; asleep[i] = T + 200 + rnd() * 2500; }
      }
      if (s.wake && T > s.wake) { s.wake = 0; s.pause(false); s.nap = 0; }
    }
    if (rough && T > out && rnd() < .00012) { out = T + 200 + rnd() * 9000; sums.outs++; }
    if (S[0].champion() >= 0 && S[1].champion() >= 0 && S[0].match.k === S[1].match.k) end = T;
  }
  sums.ms += T;
  const tag = `match ${g} (lag ${lag}, jitter ${jit | 0}, lost ${drop}${rough ? ', rough' : ''})`;
  ok(end, tag + ' finishes: ' + JSON.stringify([S[0].match, S[1].match, S[0].live && S[0].live.t, S[1].live && S[1].live.t, S[0].stats, S[1].stats, S[0].status(clockOf(0)), S[1].status(clockOf(1)), S[0].paused, S[1].paused]));
  if (end) {
    // by the round's own id: both reloading at once is a new match, with a round 1 of its own
    ok(S[0].champion() === S[1].champion() && S[0].wins().join() === S[1].wins().join(), tag + ' same winner');
    for (const k in results[0]) if (results[1][k]) sums.both = (sums.both || 0) + 1, ok(results[0][k] === results[1][k], tag + ' round ' + k + ' ends the same: ' + results[0][k] + ' / ' + results[1][k]);
  }
  ok(!S[0].stats.desyncs && !S[1].stats.desyncs, tag + ' never drifted: ' + S[0].stats.desyncs + ' ' + S[1].stats.desyncs);
  sums.winds += S[0].stats.winds + S[1].stats.winds; sums.rebases += S[0].stats.rebases;
}
print(JSON.stringify(sums)); print(bad ? bad + ' FAILED' : 'all passed: ' + checks + ' checks');
