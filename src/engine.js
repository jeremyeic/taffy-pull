// Taffy Pull: the rules. A fixed-step simulation, 30 steps a second, whole numbers only: the same seed and the same swipes
// give the same round on every device (src/session.js winds back and replays when a swipe arrives late).
// Row 8 is player 0's end, row 0 is player 1's. A cell is its index r*7+c.
const E = (() => {
  const W = 7, H = 9, N = W * H, MID = 4, TPS = 30;
  // Cell kinds: 0-5 candies, 6 swirl, 8 mallow, 9 golden mallow, -1 empty. Specials ride on a candy: 1 rolling pin, 2 fizz.
  // own: whose special it is (0, 1; 2 nobody's). Only its owner can set one off; popped by the other player it is a plain candy.
  // The cfg.zone rows at each end are that player's: only they swipe there, and a special that lands there is theirs from then on.
  // On one shared device (halves) each swipes only their own half anyway, so there the zone is the half, all but the middle row.
  const SWIRL = 6, MALLOW = 8, GOLD = 9, EMPTY = -1, PIN = 1, FIZZ = 2;
  const IDLE = 0, SWAP = 1, POP = 2, FALL = 3;
  const T = { swap: 5, back: 5, pop: 7, fall: 4, per: 2, fallMax: 11, yank: 9, nudge: 5, wait: 12, stick: 27, spawn: 40, shake: 18, close: 100 };
  // The knobs. A round can bend some of them (TWISTS).
  const CFG = { colors: 6, mallows: 3, goal: 5, secs: 120, rush: 20, arm: 30, reach: 2, rim: 0, zone: 2, behind: 2, nudge: 1, extra: 60 };
  const TWISTS = {
    plain: { name: 'The classic', line: 'Three mallows, first to five.' },
    crowd: { name: 'Full house', line: 'Five mallows at once. First to seven.', mallows: 5, goal: 7 },
    arms: { name: 'Strong arms', line: 'Your arm fills twice as fast. Yank away.', arm: 15, goal: 6 },
    five: { name: 'Sugar rush', line: 'Only five candies, so everything pops.', colors: 5, goal: 6 },
    long: { name: 'Long pull', line: 'A yank drags a mallow three rows.', reach: 3, arm: 30 },
  };
  const cfgOf = twist => Object.assign({}, CFG, TWISTS[twist] || {});

  // ----- numbers -----
  const mix = (a, b) => { let h = Math.imul(a ^ (b + 0x9e3779b9 | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ h >>> 16) | 0; };
  const rnd = (s, n) => { s.rng = mix(s.rng, 0x2545f491); return (s.rng >>> 0) % n; };
  // The candy waiting i-th beyond an end of a column. Turned half way round, both ends hold the same.
  const waiting = (s, c, end, i) => (mix(mix(s.seed, (end ? W - 1 - c : c) * 977 + 13), i * 31 + 7) >>> 4) % s.cfg.colors;
  const cell = (r, c) => r * W + c, row = i => i / W | 0, col = i => i % W;
  const isCandy = k => k >= 0 && k <= 5, isMallow = k => k === MALLOW || k === GOLD;
  const zoneRows = s => s.halves ? MID : s.cfg.zone, zoneOf = (s, i) => row(i) >= H - zoneRows(s) ? 0 : row(i) < zoneRows(s) ? 1 : 2;      // whose zone a cell is in, 2: shared
  const may = (s, p, a, b) => zoneOf(s, a) !== 1 - p && zoneOf(s, b) !== 1 - p;              // may player p swap these two?
  const homeRow = p => p ? 0 : H - 1, toward = p => p ? -1 : 1;

  // ----- a new round -----
  function newRound({ seed, twist = 'plain', arm = [0, 0], goal = null, halves = false }) {   // halves: each player swipes only on their own side (one shared device)
    const cfg = cfgOf(twist), s = {
      seed: seed | 0, rng: mix(seed | 0, 77), cfg, twist, t: 0, len: cfg.secs * TPS,
      k: new Int32Array(N).fill(EMPTY), id: new Int32Array(N), sp: new Int32Array(N), own: new Int32Array(N).fill(2), st: new Int32Array(N),
      t0: new Int32Array(N), t1: new Int32Array(N), fr: new Int32Array(N), fc: new Int32Array(N), by: new Int32Array(N),
      used: new Int32Array(W * 2), swaps: [], pend: [null, null], stick: [0, 0], arm: arm.slice(), score: [0, 0], goal: goal || [cfg.goal, cfg.goal], halves,
      pops: [0, 0], chain: [0, 0], made: [0, 0], yanks: [0, 0], spawnAt: [], tugs: [], gold: 0, nid: 1, phase: 'play', over: null, ev: [],
    };
    const at = cfg.mallows >= 5 ? [1, 2, 3, 4, 5] : [1, 3, 5];
    for (let tries = 0; ; tries++) {
      s.k.fill(EMPTY);
      for (const c of at) s.k[cell(MID, c)] = MALLOW;
      for (let i = 0; i <= N >> 1; i++) if (s.k[i] === EMPTY) { const x = rnd(s, cfg.colors); s.k[i] = x; s.k[N - 1 - i] = x; }
      if (!runs(s, null).length && moves(s).length >= 7 && moves(s, 0).length >= 4) break;      // the board is the same from both ends, so 4 for one is 4 for each
      if (tries > 4000) throw new Error('no deal');
    }
    for (let i = 0; i < N; i++) s.id[i] = s.nid++;
    return s;
  }
  function clone(s) {
    const o = Object.assign({}, s);
    for (const f of ['k', 'id', 'sp', 'own', 'st', 't0', 't1', 'fr', 'fc', 'by', 'used']) o[f] = s[f].slice();
    o.swaps = s.swaps.map(x => Object.assign({}, x)); o.pend = s.pend.map(x => x && Object.assign({}, x)); o.tugs = s.tugs.map(x => Object.assign({}, x));
    for (const f of ['stick', 'arm', 'score', 'goal', 'pops', 'chain', 'made', 'yanks', 'spawnAt']) o[f] = s[f].slice();
    o.over = s.over && Object.assign({}, s.over); o.ev = [];
    return o;
  }

  // ----- matches -----
  // Every line of three or more among the cells that `ok` allows (idle ones when null), as lists of cells.
  function runs(s, ok) {
    const out = [], use = i => isCandy(s.k[i]) && (ok ? ok(i) : s.st[i] === IDLE);
    const scan = (n, len, at) => {
      for (let a = 0; a < n; a++) for (let b = 0; b < len;) {
        const i = at(a, b); let e = b + 1;
        if (use(i)) while (e < len && use(at(a, e)) && s.k[at(a, e)] === s.k[i]) e++;
        if (use(i) && e - b >= 3) { const g = []; for (let x = b; x < e; x++) g.push(at(a, x)); out.push(g); }
        b = e;
      }
    };
    scan(H, W, (r, c) => cell(r, c)); scan(W, H, (c, r) => cell(r, c));
    return out;
  }
  const near = (a, b) => (row(a) === row(b) && Math.abs(col(a) - col(b)) === 1) || (col(a) === col(b) && Math.abs(row(a) - row(b)) === 1);
  // A piece that does nothing by itself for player p: a mallow, or a swirl of the other player's.
  const inert = (s, i, p) => isMallow(s.k[i]) || s.k[i] === SWIRL && s.own[i] !== p;
  // Would changing these two places do something for player p, and may they, as the board stands (still falling candies count as landed)? Without p: for anybody, anywhere.
  function fits(s, a, b, p) {
    const x = s.k[a], y = s.k[b];
    if (x === EMPTY || y === EMPTY || p !== undefined && !may(s, p, a, b)) return false;
    if (inert(s, a, p) || inert(s, b, p)) { if (!isCandy(x) && !isCandy(y)) return false; }     // these change places with a candy, if that candy makes a match
    else {
      if (x === SWIRL || y === SWIRL) return true;
      if (pair(s, a, b, p)) return true;
      if (x === y) return false;
    }
    const look = (i, k) => {
      const r = row(i), c = col(i), same = (r2, c2) => { if (r2 < 0 || r2 >= H || c2 < 0 || c2 >= W) return false; const j = cell(r2, c2); const v = j === a ? y : j === b ? x : s.k[j]; return v === k && s.st[j] !== POP; };
      let n = 1; for (let d = 1; same(r, c + d); d++) n++; for (let d = 1; same(r, c - d); d++) n++; if (n >= 3) return true;
      n = 1; for (let d = 1; same(r + d, c); d++) n++; for (let d = 1; same(r - d, c); d++) n++; return n >= 3;
    };
    return isCandy(y) && look(a, y) || isCandy(x) && look(b, x);
  }
  const pair = (s, a, b, p) => s.sp[a] && s.sp[b] && s.own[a] === p && s.own[b] === p;
  function moves(s, p) {
    const out = [];
    for (let i = 0; i < N; i++) {
      if (col(i) < W - 1 && fits(s, i, i + 1, p)) out.push([i, i + 1]);
      if (row(i) < H - 1 && fits(s, i, i + W, p)) out.push([i, i + W]);
    }
    return out;
  }

  // ----- one step -----
  const where = (s, id) => { for (let i = 0; i < N; i++) if (s.id[i] === id && s.k[i] !== EMPTY) return i; return -1; };
  const holes = (s, c) => { for (let r = 0; r < H; r++) if (s.k[cell(r, c)] === EMPTY) return true; return false; };
  const busy = (s, c) => { for (let r = 0; r < H; r++) if (s.st[cell(r, c)] !== IDLE) return true; return false; };
  const ev = (s, e, o) => { o.e = e; o.t = s.t; s.ev.push(o); };
  const exch = (s, a, b) => { for (const f of ['k', 'id', 'sp', 'own']) { const x = s[f][a]; s[f][a] = s[f][b]; s[f][b] = x; } };
  // Things that happen in the same step, in an order that favors neither end: the players take turns at being first, and each one's go from their own end.
  const fairly = (s, list, who, at) => { if (list.length < 2) return list; const first = s.t & 1, key = new Map(list.map(x => { const p = who(x), i = at(x); return [x, (p === first ? 0 : N * 2) + (p ? i : N - 1 - i)]; })); return list.slice().sort((a, b) => key.get(a) - key.get(b)); };
  const slide = (s, i, fr, fc, st, dur) => { s.st[i] = st; s.t0[i] = s.t; s.t1[i] = s.t + dur; s.fr[i] = fr; s.fc[i] = fc; };

  function step(s, inputs) {
    s.ev = []; if (s.phase === 'over') return s;
    s.t++;
    const fresh = new Map(), done = [];                               // cell -> true where something has just arrived
    // 1. swaps that have arrived
    for (const w of s.swaps) if (w.t1 === s.t) {
      s.st[w.a] = s.st[w.b] = IDLE;
      if (!w.back) { s.by[w.a] = s.by[w.b] = w.p; fresh.set(w.a, 1); fresh.set(w.b, 1); done.push(w); }
    }
    s.swaps = s.swaps.filter(w => w.t1 > s.t);
    // 2. candies that have finished popping, and columns that have landed
    for (let i = 0; i < N; i++) if (s.t1[i] === s.t) {
      if (s.st[i] === POP) { s.k[i] = EMPTY; s.sp[i] = 0; s.own[i] = 2; s.st[i] = IDLE; }
      else if (s.st[i] === FALL) { s.st[i] = IDLE; fresh.set(i, 2); claim(s, i); }
    }
    if (fresh.size) homes(s, fresh, 2);
    if (fresh.size) match(s, fresh, done);
    for (const w of done) if (w.hit) for (const [i, o] of [[w.a, w.b], [w.b, w.a]]) if (isMallow(s.k[i])) {      // a mallow that was swapped, now that the swap counts
      ev(s, 'carry', { p: w.p, i, id: s.id[i], n: (row(i) - row(o)) * toward(w.p) }); homes(s, new Map([[i, 1]]), 1);
    }
    for (const w of done) if (w.hit) for (const i of [w.a, w.b]) if (s.st[i] === IDLE) claim(s, i);
    for (const w of done) if (!w.hit) {                               // nothing matched: back they go
      exch(s, w.a, w.b);
      slide(s, w.a, row(w.b), col(w.b), SWAP, T.back); slide(s, w.b, row(w.a), col(w.a), SWAP, T.back);
      s.swaps.push({ a: w.a, b: w.b, p: w.p, t1: s.t + T.back, back: 1 });
      if (w.ok) ev(s, 'robbed', { p: w.p, i: w.b, id: s.id[w.b] });
      else { s.stick[w.p] = s.t + T.stick; s.pend[w.p] = null; ev(s, 'nope', { p: w.p, i: w.b, id: s.id[w.b], m: isMallow(s.k[w.a]) || isMallow(s.k[w.b]), o: foe(s, w.a, w.p) && (s.k[w.a] === SWIRL || s.sp[w.b] > 0) || foe(s, w.b, w.p) && (s.k[w.b] === SWIRL || s.sp[w.a] > 0) }); }
    }
    for (let c = 0; c < W; c++) if (holes(s, c) && !busy(s, c)) collapse(s, c);
    if (s.tugs.length) s.tugs = fairly(s, s.tugs, x => x.p, x => where(s, x.id)).filter(x => {
      if (x.at > s.t) return true;
      const i = where(s, x.id); if (i < 0) return false;
      const c = col(i); if (busy(s, c) || holes(s, c)) return s.t - x.at < 60;
      if (drag(s, i, x.p, 1, T.nudge)) ev(s, 'pull', { p: x.p, i: where(s, x.id), id: x.id, n: 1, side: 1 });
      return false;
    });
    if (s.phase !== 'over') arrivals(s);
    // 3. swipes
    if (inputs) for (const q of inputs) if (s.phase === 'play' || s.phase === 'extra') {
      if (s.stick[q.p] > s.t) continue;
      s.pend[q.p] = { a: q.a, b: q.b, y: q.y || 0, until: s.t + T.wait };
    }
    const first = s.t & 1;                                            // the same step: they take turns at being first
    for (const p of [first, 1 - first]) if (s.pend[p]) attempt(s, p);
    clock(s);
    return s;
  }

  // A special that has come to rest in a player's zone is theirs.
  function claim(s, i) { const z = zoneOf(s, i); if (z < 2 && s.own[i] === 1 - z) { s.own[i] = z; ev(s, 'claim', { p: z, i, id: s.id[i] }); } }
  // Mallows that have landed at an end are home. how: 2 pulled there, 1 swapped there (which has to match first).
  function homes(s, fresh, how) {
    const in_ = [...fresh].filter(([i, h]) => h === how && isMallow(s.k[i]) && (row(i) === 0 || row(i) === H - 1)).map(x => x[0]);
    for (const i of fairly(s, in_, i => row(i) ? 0 : 1, i => i)) {
      const p = row(i) === 0 ? 1 : 0, gold = s.k[i] === GOLD;
      s.score[p] += gold ? 2 : 1;
      ev(s, 'home', { p, i, id: s.id[i], gold, n: s.score[p] });
      s.k[i] = EMPTY; s.sp[i] = 0; s.own[i] = 2; s.by[i] = p; s.t1[i] = s.t; fresh.delete(i);
      if (gold) s.gold = 2; else s.spawnAt.push(s.t + T.spawn);
      if (s.score[p] >= s.goal[p] || s.phase === 'extra') finish(s, p, s.phase === 'extra' ? 'extra' : 'goal');
    }
  }

  const foe = (s, i, p) => s.own[i] === 1 - p;                       // the other player's special
  function match(s, fresh, done) {
    // swirls and pairs of specials that were swapped on purpose
    const boom = new Map();                                           // cell -> who pops it
    const blasts = [];
    for (const w of done) {
      const { a, b, p } = w, A = s.k[a], B = s.k[b];
      if ((A === SWIRL || B === SWIRL) && !inert(s, a, p) && !inert(s, b, p)) {
        w.hit = true; const colors = [];
        if (A === SWIRL && B === SWIRL) colors.push(...common(s).slice(0, 2)); else colors.push(A === SWIRL ? B : A);
        const all = []; for (let i = 0; i < N; i++) if (colors.includes(s.k[i]) && s.st[i] === IDLE) all.push(i);
        all.push(A === SWIRL ? a : b); if (A === SWIRL && B === SWIRL) all.push(a);
        ev(s, 'swirl', { p, i: A === SWIRL ? a : b, color: colors[0], cells: all.slice() });
        all.forEach(i => boom.set(i, p));
      } else if (pair(s, a, b, p) && w.ok) {
        w.hit = true; const pins = (s.sp[a] === PIN) + (s.sp[b] === PIN);
        blasts.push({ i: b, p, kind: pins === 2 ? 'pin2' : pins ? 'pin3' : 'fizz2' });
        s.sp[a] = s.sp[b] = 0; s.own[a] = s.own[b] = 2; boom.set(a, p); boom.set(b, p);
      }
    }
    // lines, joined where they cross
    const lines = runs(s, null).filter(g => g.some(i => fresh.has(i)));
    const groups = [];
    for (const g of lines) {
      const hit = groups.filter(x => s.k[g[0]] === s.k[x.cells[0]] && g.some(i => x.cells.includes(i)));
      const n = { cells: g.slice(), lines: [g] };
      for (const x of hit) { x.cells.forEach(i => n.cells.includes(i) || n.cells.push(i)); n.lines.push(...x.lines); groups.splice(groups.indexOf(x), 1); }
      groups.push(n);
    }
    for (const g of groups) { g.f = g.cells.filter(i => fresh.has(i)); const who = new Set(g.f.map(i => s.by[i])); g.p = who.size === 1 ? s.by[g.f[0]] : s.t & 1; }
    const mine = (p, l) => p ? Math.min(...l) : Math.max(...l);       // the one nearest that player's end
    for (const g of fairly(s, groups, g => g.p, g => mine(g.p, g.cells))) {
      const { f, p } = g;
      const swapped = f.filter(i => fresh.get(i) === 1); swapped.forEach(i => done.forEach(w => { if (w.a === i || w.b === i) w.hit = true; }));
      const long = Math.max(...g.lines.map(l => l.length)), cross = g.lines.length > 1;
      let keep = -1, make = 0;
      if (long >= 5) make = 3; else if (cross) make = FIZZ; else if (long === 4) make = PIN;
      const color = s.k[g.cells[0]];
      s.chain[p] = swapped.length ? 1 : s.chain[p] + 1;
      ev(s, 'match', { p, cells: g.cells.slice(), color, n: s.chain[p], id: s.id[Math.min(...g.cells)], mine: swapped.length > 0 });
      if (make) {
        keep = swapped.length ? mine(p, swapped) : cross ? mine(p, g.cells.filter(i => g.lines.filter(l => l.includes(i)).length > 1)) : g.cells[p ? g.cells.length - 1 >> 1 : g.cells.length >> 1];     // the middle one, nearer to whoever made it
      }
      for (const i of g.cells) if (i !== keep && !boom.has(i)) boom.set(i, p);
      if (keep >= 0) {
        if (s.sp[keep] && s.own[keep] === p) blasts.push({ i: keep, p, kind: s.sp[keep] === PIN ? 'pin' : 'fizz' });
        s.made[p]++; s.arm[p] = Math.min(s.cfg.arm, s.arm[p] + 1); s.pops[p]++;
        if (make === 3) { s.k[keep] = SWIRL; s.sp[keep] = 0; } else s.sp[keep] = make;
        const z = zoneOf(s, keep); s.own[keep] = z < 2 ? z : p;       // made in somebody's zone, it is theirs
        ev(s, 'made', { p, own: s.own[keep], i: keep, id: s.id[keep], what: make }); boom.delete(keep); g.keep = keep;
      }
    }
    if (!boom.size && !blasts.length) return;
    // set off every special of their own caught in it
    const safe = new Set(groups.filter(g => g.keep >= 0).map(g => g.keep));
    const take = (i, p) => { if (i >= 0 && !boom.has(i) && !safe.has(i) && s.st[i] === IDLE && (isCandy(s.k[i]) || s.k[i] === SWIRL)) boom.set(i, p); };
    const lit = new Set();
    for (let more = true; more;) {
      more = false;
      for (const [i, p] of boom) if (!lit.has(i) && s.st[i] === IDLE) {
        lit.add(i);
        if (s.own[i] !== p) continue;
        if (s.sp[i]) { blasts.push({ i, p, kind: s.sp[i] === PIN ? 'pin' : 'fizz' }); more = true; }
        else if (s.k[i] === SWIRL && !done.some(w => w.hit && (w.a === i || w.b === i))) {
          const color = common(s)[0], all = []; for (let j = 0; j < N; j++) if (s.k[j] === color && s.st[j] === IDLE) all.push(j);
          ev(s, 'swirl', { p, i, color, cells: all }); all.forEach(j => take(j, p)); more = true;
        }
      }
      while (blasts.length) {
        const b = blasts.shift(), r = row(b.i), c = col(b.i), hit = []; more = true;
        const rowOf = y => { if (y >= 0 && y < H) for (let x = 0; x < W; x++) hit.push(cell(y, x)); };
        const box = n => { for (let y = r - n; y <= r + n; y++) for (let x = c - n; x <= c + n; x++) if (y >= 0 && y < H && x >= 0 && x < W) hit.push(cell(y, x)); };
        if (b.kind === 'pin') rowOf(r); else if (b.kind === 'fizz') box(1); else if (b.kind === 'fizz2') box(2);
        else if (b.kind === 'pin2') { rowOf(r); rowOf(r + toward(b.p) >= 0 && r + toward(b.p) < H ? r + toward(b.p) : r - toward(b.p)); } else { rowOf(r - 1); rowOf(r); rowOf(r + 1); }
        ev(s, b.kind[0] === 'p' ? 'roll' : 'fizz', { p: b.p, i: b.i, id: s.id[b.i], kind: b.kind });
        hit.forEach(i => take(i, b.p));
      }
    }
    // a mallow with something popping right beside it is dragged a row along, once for each player's pops
    if (s.cfg.nudge) for (const [i, p] of boom) for (const d of [-1, 1]) {
      const c = col(i) + d; if (c < 0 || c >= W) continue; const j = cell(row(i), c);
      if (isMallow(s.k[j]) && !s.tugs.some(x => x.id === s.id[j] && x.p === p && x.t === s.t)) s.tugs.push({ id: s.id[j], p, t: s.t, at: s.t + T.pop });
    }
    for (const [i, p] of boom) if (s.st[i] === IDLE && s.k[i] !== EMPTY && !isMallow(s.k[i])) {
      ev(s, 'pop', { p, i, id: s.id[i], k: s.k[i], lost: foe(s, i, p) });
      s.st[i] = POP; s.t0[i] = s.t; s.t1[i] = s.t + T.pop; s.by[i] = p; s.pops[p]++;
      if (s.arm[p] < s.cfg.arm) { s.arm[p] = Math.min(s.cfg.arm, s.arm[p] + (s.cfg.behind && s.score[1 - p] - s.score[p] >= s.cfg.behind && s.pops[p] % 2 ? 2 : 1)); if (s.arm[p] === s.cfg.arm) ev(s, 'full', { p, n: s.yanks[p] }); }
    }
  }
  const common = s => { const n = new Int32Array(6); for (let i = 0; i < N; i++) if (isCandy(s.k[i]) && s.st[i] === IDLE) n[s.k[i]]++; return [0, 1, 2, 3, 4, 5].sort((a, b) => n[b] - n[a] || a - b); };

  // The holes in a column close: toward whoever popped them, new candies coming from the far end.
  function collapse(s, c) {
    let list = []; const gone = [];
    for (let r = 0; r < H; r++) { const i = cell(r, c); if (s.k[i] === EMPTY) { gone.push({ p: s.by[i], t: s.t1[i] }); list.push({ hole: s.by[i] }); } else list.push({ k: s.k[i], id: s.id[i], sp: s.sp[i], own: s.own[i], by: s.by[i], r }); }
    const t = [0, 1].map(p => Math.min(...gone.filter(g => g.p === p).map(g => g.t), Infinity));
    const first = t[0] === t[1] ? s.t & 1 : t[0] < t[1] ? 0 : 1;
    for (const p of [first, 1 - first]) {
      if (t[p] === Infinity) continue;
      const end = p ? 1 : 0, keep = list.filter(x => x.hole !== p), n = H - keep.length, add = [];
      for (let q = 0; q < n; q++) {
        const u = s.used[c * 2 + end]++;
        add.push({ k: waiting(s, c, end, u), id: s.nid++, sp: 0, own: 2, by: p, r: end ? H + q : -1 - q });
      }
      list = end ? keep.concat(add) : add.reverse().concat(keep);
      // whatever changed place was moved by this player
      list.forEach((x, r) => { if (x.hole === undefined && x.r !== r) x.last = p; });
    }
    let far = 0; list.forEach((x, r) => { far = Math.max(far, Math.abs(x.r - r)); });
    const dur = Math.min(T.fallMax, T.fall + T.per * far);
    list.forEach((x, r) => {
      const i = cell(r, c); s.k[i] = x.k; s.id[i] = x.id; s.sp[i] = x.sp; s.own[i] = x.own; s.by[i] = x.last === undefined ? x.by : x.last;
      if (x.r !== r) { slide(s, i, x.r, c, FALL, dur); if (isMallow(x.k)) ev(s, 'pull', { p: x.last, i, id: x.id, n: Math.abs(x.r - r) }); } else { s.st[i] = IDLE; s.t1[i] = 0; }
    });
  }

  // New mallows, in the middle row; the golden one when time is short.
  function arrivals(s) {
    const place = kind => {
      const free = []; for (let c = 0; c < W; c++) { const i = cell(MID, c); let has = false; for (let r = 0; r < H; r++) if (isMallow(s.k[cell(r, c)])) has = true; if (!has && s.st[i] === IDLE && isCandy(s.k[i]) && !busy(s, c) && !holes(s, c)) free.push(c); }
      if (!free.length) return false;
      const c = kind === GOLD && free.includes(3) ? 3 : free[rnd(s, free.length)], i = cell(MID, c);
      s.k[i] = kind; s.id[i] = s.nid++; s.sp[i] = 0; s.own[i] = 2; s.by[i] = 2; ev(s, 'arrive', { i, id: s.id[i], gold: kind === GOLD });
      return true;
    };
    if (s.phase === 'play' && !s.gold && s.t >= s.len - s.cfg.rush * TPS) { if (place(GOLD)) s.gold = 1; }
    if (s.spawnAt.length && s.spawnAt[0] <= s.t && s.phase !== 'closing' && place(MALLOW)) s.spawnAt.shift();
  }

  // Pull the mallow at i up to n rows toward player p; the candies it passes move up past it, a mallow in the way is pushed along. Says how far it went.
  function drag(s, i, p, n, dur) {
    const c = col(i), d = toward(p), from = new Map(); n = Math.min(n, Math.abs(homeRow(p) - row(i))); if (n <= 0) return 0;
    for (let r = 0; r < H; r++) from.set(s.id[cell(r, c)], r);
    const shift = at => { const to = at + d * W; if (row(at) === homeRow(p) || isMallow(s.k[to]) && !shift(to)) return false; exch(s, at, to); return true; };
    let x = 0; while (x < n && shift(i + x * d * W)) x++; n = x; if (!n) return 0;
    for (let r = 0; r < H; r++) { const j = cell(r, c), f = from.get(s.id[j]); if (f !== r) { slide(s, j, f, c, FALL, dur); s.by[j] = p; } }
    return n;
  }
  function attempt(s, p) {
    const q = s.pend[p];
    if (s.phase !== 'play' && s.phase !== 'extra') { s.pend[p] = null; return; }
    const drop = () => { s.pend[p] = null; ev(s, 'slip', { p, id: q.y || q.a }); };
    if (q.y) {                                                        // a yank: drag a mallow toward yourself
      const i = where(s, q.y); if (i < 0 || !isMallow(s.k[i]) || s.arm[p] < s.cfg.arm) return drop();
      const c = col(i); if (busy(s, c) || holes(s, c)) { if (s.t >= q.until) drop(); return; }
      const n = drag(s, i, p, Math.min(s.cfg.reach, Math.abs(homeRow(p) - row(i)) - s.cfg.rim), T.yank);
      if (!n) return drop();
      s.arm[p] = 0; s.yanks[p]++; s.pend[p] = null; ev(s, 'yank', { p, i: where(s, q.y), id: q.y, n });
      return;
    }
    const a = where(s, q.a), b = where(s, q.b);
    if (a < 0 || b < 0 || isMallow(s.k[a]) && isMallow(s.k[b])) return drop();
    const still = s.st[a] === IDLE && s.st[b] === IDLE && !holes(s, col(a)) && !holes(s, col(b));
    if (!still) { if (s.t >= q.until) drop(); return; }
    if (!near(a, b) || !may(s, p, a, b)) return drop();
    // would it have matched? Also if it only fails because of a swap of theirs still on its way: nobody could have seen that coming
    let ok = fits(s, a, b, p); s.pend[p] = null;
    if (!ok) { const his = s.swaps.filter(w => w.p !== p && !w.back); his.forEach(w => exch(s, w.a, w.b)); ok = fits(s, a, b, p); his.forEach(w => exch(s, w.a, w.b)); }
    exch(s, a, b);
    slide(s, a, row(b), col(b), SWAP, T.swap); slide(s, b, row(a), col(a), SWAP, T.swap);
    s.swaps.push({ a, b, p, t1: s.t + T.swap, ok, back: 0 }); ev(s, 'swap', { p, i: b, id: s.id[b] });
  }

  const quiet = s => { if (s.swaps.length) return false; for (let i = 0; i < N; i++) if (s.st[i] !== IDLE || s.k[i] === EMPTY) return false; return true; };
  function finish(s, p, how) { if (s.phase === 'over') return; s.phase = 'over'; s.over = { p, how, t: s.t }; ev(s, 'over', { p, how }); }
  function clock(s) {
    if (s.phase === 'over') return;
    if (s.phase === 'play' && s.t >= s.len) { s.phase = 'closing'; s.closeAt = s.t + T.close; ev(s, 'time', {}); }
    if (s.phase === 'closing' && (quiet(s) || s.t >= s.closeAt)) {
      if (s.score[0] !== s.score[1]) return finish(s, s.score[0] > s.score[1] ? 0 : 1, 'time');
      s.phase = 'extra'; s.extraAt = s.t + s.cfg.extra * TPS; ev(s, 'extra', {});
    }
    if (s.phase === 'extra' && s.t >= s.extraAt) {                    // still nothing: whoever has pulled the mallows further
      let lean = 0; for (let i = 0; i < N; i++) if (isMallow(s.k[i])) lean += row(i) - MID;
      return finish(s, lean > 0 ? 0 : lean < 0 ? 1 : 2, 'lean');
    }
    if ((s.phase === 'play' || s.phase === 'extra') && quiet(s) && short(s)) shake(s);
  }
  // whose side a swap is on: 0, 1, or 2 for along the middle row, where either may
  const sideOf = (a, b) => row(a) + row(b) > MID * 2 ? 0 : row(a) + row(b) < MID * 2 ? 1 : 2;
  // Too little to do: a player with no swap at all, or one swap left on the whole board. With one device it has to be on their own side.
  function short(s) {
    if (s.still) return false; const all = moves(s, 0), his = moves(s, 1);
    if (!all.length || !his.length || moves(s).length < 2) return true;
    return s.halves && [all, his].some((m, p) => !m.some(([a, b]) => sideOf(a, b) !== 1 - p));
  }
  // When it's short: the plain candies change places. Mallows and specials stay where they are, so no special is handed over by chance.
  function shake(s) {
    const at = []; for (let i = 0; i < N; i++) if (isCandy(s.k[i]) && !s.sp[i]) at.push(i);
    const was = at.map(i => ({ k: s.k[i], id: s.id[i], sp: s.sp[i], own: s.own[i], r: row(i), c: col(i) }));
    for (let tries = 0; tries < 200; tries++) {
      const list = was.slice(); for (let i = list.length - 1; i > 0; i--) { const j = rnd(s, i + 1); [list[i], list[j]] = [list[j], list[i]]; }
      if (tries > 100) list.forEach(x => { if (isCandy(x.k)) x.k = rnd(s, s.cfg.colors); });
      at.forEach((i, n) => { s.k[i] = list[n].k; s.id[i] = list[n].id; s.sp[i] = list[n].sp; s.own[i] = list[n].own; });
      if (!runs(s, null).length && moves(s, 0).length >= 3 && moves(s, 1).length >= 3 && !short(s)) { at.forEach((i, n) => slide(s, i, list[n].r, list[n].c, FALL, T.shake)); ev(s, 'shake', {}); return; }
    }
  }

  // ----- to compare and to send -----
  const INTS = ['k', 'id', 'sp', 'own', 'st', 't0', 't1', 'fr', 'fc', 'by', 'used'];
  function hash(s) {
    let h = mix(s.seed, s.t); const eat = x => { h = mix(h, x | 0); };
    for (const f of ['k', 'id', 'sp', 'own', 'st', 'used']) for (const x of s[f]) eat(x);
    for (let i = 0; i < N; i++) if (s.st[i]) eat(s.t1[i]);
    for (const p of [0, 1]) { eat(s.score[p]); eat(s.arm[p]); eat(s.stick[p]); eat(s.pend[p] ? s.pend[p].a * 7 + s.pend[p].b + s.pend[p].y : -1); }
    eat(s.rng); eat(s.phase.length); eat(s.swaps.length); eat(s.tugs.length); return h >>> 0;
  }
  const pack = s => { const o = {}; for (const k in s) if (k !== 'ev' && k !== 'cfg') o[k] = INTS.includes(k) ? Array.from(s[k]).join() : s[k]; return o; };
  function unpack(o) { const s = JSON.parse(JSON.stringify(o)); for (const f of INTS) s[f] = Int32Array.from(o[f].split(','), Number); s.cfg = cfgOf(s.twist); s.ev = []; return s; }

  return { W, H, N, MID, TPS, T, CFG, TWISTS, SWIRL, MALLOW, GOLD, EMPTY, PIN, FIZZ, IDLE, SWAP, POP, FALL, cell, row, col, isCandy, isMallow, homeRow, toward,
    newRound, clone, step, moves, may, zoneOf, zoneRows, sideOf, fits, runs, near, where, busy, holes, quiet, waiting, hash, pack, unpack, cfgOf, mix };
})();
