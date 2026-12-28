// Rounds between two computer players, with what makes a round good or bad counted. Run by run.py play.
Object.assign(E.CFG, KNOB.cfg || {}); Object.assign(E.T, KNOB.T || {});
const out = [];
for (let g = 0; g < GAMES; g++) {
  const seed = SEED0 + (KNOB.seed || 0) + g * 7919; let r = seed >>> 0; const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return (r >>> 8) / 16777216; };
  const swap = g & 1, LV = x => typeof x === 'object' ? x : x, L = swap ? [LB, LA] : [LA, LB];       // both levels play from both ends
  const s = E.newRound({ seed, twist: TWIST }), next = [20 + rnd() * 30 | 0, 20 + rnd() * 30 | 0];
  const o = { lead: 0, saves: 0, nope: 0, robbed: 0, slip: 0, shake: 0, casc: 0, cascHome: 0, yankHome: 0, stolen: 0, m1: 0, m2: 0, m3: 0, turns: 0, open: 0, low: 99 };
  let leader = -1, opens = 0, half = -1, all = 0, casc = 0; const maker = {}, dir = {}, edge = {}, born = {}, lives = []; let behind = [0, 0];
  const lastPull = {}; let homes = 0;
  for (let i = 0; i < E.N; i++) if (E.isMallow(s.k[i])) born[s.id[i]] = 0;
  while (!s.over && s.t < 9000) {
    const inp = [];
    for (const p of [0, 1]) if (s.t >= next[p]) { const m = BOT.choose(s, p, L[p], rnd); if (m) { inp.push(m); next[p] = s.t + BOT.wait(L[p], rnd); } else next[p] = s.t + 6; }
    E.step(s, inp);
    let chain = false;
    for (const e of s.ev) {
      if (o[e.e] !== undefined && typeof o[e.e] === 'number' && ['nope', 'robbed', 'slip', 'shake'].includes(e.e)) o[e.e]++;
      if (e.e === 'made') { maker[e.id] = e.p; o['m' + e.what]++; }
      if (e.e === 'roll' || e.e === 'fizz') if (maker[e.id] !== undefined && maker[e.id] !== e.p) o.stolen++;
      if (e.e === 'match') { all += e.cells.length; if (!e.mine) casc += e.cells.length; for (const c of e.cells) lastPull['m' + E.col(c)] = e.mine ? 'swap' : 'casc'; }
      if (e.e === 'pull' || e.e === 'yank' || e.e === 'carry' && e.n > 0) {
        if (dir[e.id] !== undefined && dir[e.id] !== e.p) o.turns++; dir[e.id] = e.p; lastPull[e.id] = e.e === 'yank' ? 'yank' : lastPull['m' + E.col(e.i)];
        const rr = E.row(e.i); if (edge[e.id] !== undefined && edge[e.id] !== e.p) { o.saves++; delete edge[e.id]; } if (rr === 1) edge[e.id] = 1; if (rr === 7) edge[e.id] = 0;
      }
      if (e.e === 'arrive') born[e.id] = s.t;
      if (e.e === 'home') { homes++; lives.push(s.t - (born[e.id] || 0)); if (lastPull[e.id] === 'casc') o.cascHome++; if (lastPull[e.id] === 'yank') o.yankHome++; }
    }
    const d = s.score[0] - s.score[1]; if (d) { const l = d > 0 ? 0 : 1; if (leader >= 0 && leader !== l) o.lead++; leader = l; behind[1 - l] = 1; }
    if (s.t === 1800 && d) half = d > 0 ? 0 : 1;
    if (s.t % 30 === 0 && E.quiet(s)) { const n = E.moves(s).length; o.open += n; opens++; o.low = Math.min(o.low, n); }
  }
  o.open /= opens || 1; o.casc = casc / (all || 1); o.cascHome /= homes || 1; o.yankHome /= homes || 1; o.turns /= (homes || 1); o.life = lives.reduce((a, b) => a + b, 0) / (lives.length || 1);
  o.made = o.m1 + o.m2 + o.m3; o.yanks = s.yanks[0] + s.yanks[1];
  const w = s.over ? s.over.p : 2, fix = x => x > 1 || x < 0 ? x : swap ? 1 - x : x;
  o.seat = w; o.w = fix(w); o.half = fix(half); o.behind = w < 2 ? behind[w] : 0; o.how = s.over ? s.over.how : 'stuck'; o.t = s.t; o.s = swap ? [s.score[1], s.score[0]] : [...s.score];
  out.push(o);
}
print(JSON.stringify(out));
