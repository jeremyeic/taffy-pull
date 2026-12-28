// Taffy Pull: the computer player. It sees the same board as you, makes the same swipes, and is only as quick as its level.
const BOT = (() => {
  // see: how many of the matches on the board it notices. pace: steps between swipes. slip: how often it swipes a match that isn't there.
  // plan: 0 takes any match, 1 likes ones that pull a mallow, 2 also weighs what is close to going home, on either side
  const LEVELS = [
    { name: 'Sprout', line: 'Slow hands, easily distracted', pace: 100, vary: 50, see: .3, slip: .16, plan: .5 },
    { name: 'Counter kid', line: 'Knows what the mallows are for', pace: 74, vary: 36, see: .45, slip: .08, plan: 1 },
    { name: 'Taffy hand', line: 'Quick, and pulls where it hurts', pace: 54, vary: 26, see: .65, slip: .04, plan: 2 },
    { name: 'Old master', line: 'Forty summers at the slab', pace: 37, vary: 16, see: .9, slip: .01, plan: 2 },
  ];
  const { W, H, N, row, col, isMallow, toward, homeRow } = E;

  // What would pop if these two changed places? (first pops only, no falling)
  function pops(s, p, a, b) {
    const k = s.k, x = k[a], y = k[b], out = new Set();
    const own = i => s.own[i] === p;
    if (x === E.SWIRL && own(a) || y === E.SWIRL && own(b)) { const c = x === E.SWIRL ? y : x; for (let i = 0; i < N; i++) if (k[i] === c) out.add(i); out.add(a); out.add(b); return out; }
    k[a] = y; k[b] = x;
    for (const g of E.runs(s, i => s.st[i] !== E.POP)) if (g.includes(a) || g.includes(b)) g.forEach(i => out.add(i));
    k[a] = x; k[b] = y;
    const spAt = i => { const j = i === a ? b : i === b ? a : i; return own(j) ? s.sp[j] : 0; };      // only their own go off
    for (const i of [...out]) {
      if (spAt(i) === E.PIN) for (let c = 0; c < W; c++) out.add(E.cell(row(i), c));
      if (spAt(i) === E.FIZZ) for (let r = row(i) - 1; r <= row(i) + 1; r++) for (let c = col(i) - 1; c <= col(i) + 1; c++) if (r >= 0 && r < H && c >= 0 && c < W) out.add(E.cell(r, c));
    }
    return out;
  }
  // How good is it for player p?
  function worth(s, p, a, b, plan) {
    const hit = pops(s, p, a, b), d = toward(p), k = s.k; let v = hit.size * .12;
    if (plan <= 0) return v;
    const at = i => k[i === a ? b : i === b ? a : i];                  // the board with the two changed over
    for (let i = 0; i < N; i++) if (isMallow(at(i))) {
      let n = i === a ? (row(a) - row(b)) * d : i === b ? (row(b) - row(a)) * d : 0; const own = n; for (let r = row(i) + d; r >= 0 && r < H; r += d) if (hit.has(E.cell(r, col(i)))) n++;
      if (s.cfg.nudge && ((col(i) > 0 && hit.has(i - 1)) || (col(i) < W - 1 && hit.has(i + 1)))) n++;
      if (!n) continue;
      const left = Math.abs(homeRow(p) - row(i)) + own, theirs = H - 1 - left, gold = at(i) === E.GOLD ? 2 : 1;      // as it was before the swap
      let g = Math.min(n, left) * 1;
      if (plan > 1) { if (n >= left) g += 4; else g += (4 - Math.min(4, left - n)) * .5; if (theirs <= 2) g += 2.2; }
      v += g * gold;
    }
    if (hit.size >= 4) v += .5;
    if (plan > 1) for (const i of hit) if (s.own[i] === 1 - p) v += .4;      // and rid of one of theirs
    return v;
  }
  // A swipe for player p, or null. rnd() gives 0..1.
  function choose(s, p, level, rnd) {
    const L = typeof level === 'number' ? LEVELS[level] : level;
    if (s.stick[p] > s.t || (s.phase !== 'play' && s.phase !== 'extra')) return null;
    if (s.arm[p] >= s.cfg.arm && L.plan >= .5) {
      let best = null, bv = 0;
      for (let i = 0; i < N; i++) if (isMallow(s.k[i]) && !E.busy(s, col(i)) && !E.holes(s, col(i))) {
        const left = Math.abs(homeRow(p) - row(i)), theirs = H - 1 - left; if (left <= s.cfg.rim) continue; let v = left <= s.cfg.reach && !s.cfg.rim ? 5 : left <= s.cfg.reach + 1 && s.cfg.rim ? 2.5 + rnd() * 2 : theirs <= 1 ? 4 : left <= 4 ? 1 : .5;
        if (L.plan < 2) v = 1 + rnd(); if (s.k[i] === E.GOLD) v *= 1.8;
        if (v > bv) { bv = v; best = i; }
      }
      if (best !== null && (bv >= 4 || L.plan < 2 || rnd() < .1)) return { p, y: s.id[best] };
    }
    if (rnd() < L.slip) { const c = Math.floor(rnd() * (W - 1)), r = Math.floor(rnd() * (H - s.cfg.zone)) + (p ? 0 : s.cfg.zone), a = E.cell(r, c); if (!isMallow(s.k[a]) && !isMallow(s.k[a + 1]) && s.k[a] >= 0 && s.k[a + 1] >= 0) return { p, a: s.id[a], b: s.id[a + 1] }; }
    const can = E.moves(s, p).filter(([a, b]) => s.st[a] === 0 && s.st[b] === 0 && !E.holes(s, col(a)) && !E.holes(s, col(b)));
    const seen = can.filter(() => rnd() < L.see); if (!seen.length) return null;
    let best = null, bv = -1;
    for (const [a, b] of seen) { const v = worth(s, p, a, b, L.plan) + rnd() * (L.plan >= 2 ? .4 : 1.6); if (v > bv) { bv = v; best = [a, b]; } }
    if (p) best = [best[1], best[0]];                                  // as if swiped toward their own end, whichever end that is
    return { p, a: s.id[best[0]], b: s.id[best[1]] };
  }
  const wait = (level, rnd) => { const L = typeof level === 'number' ? LEVELS[level] : level; return Math.max(8, Math.round(L.pace + (rnd() - .5) * 2 * L.vary)); };
  // Points at a match worth making, for the hint: never makes it.
  function hint(s, p) { let best = null, bv = -1; for (const [a, b] of E.moves(s, p)) if (s.st[a] === 0 && s.st[b] === 0) { const v = worth(s, p, a, b, 1); if (v > bv) { bv = v; best = [a, b]; } } return best; }
  return { LEVELS, choose, wait, hint, worth };
})();
