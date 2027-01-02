// Taffy Pull: a sitting of two players, on one device or two. No page and no network in here: the page gives it the time
// (frame), the swipes (act) and what arrives (recv), and it hands back packets to send. tests/sync_test.js runs two of them
// against each other over a bad line.
//
// Both devices run the same round (engine.js) and send only swipes, each with the step it was made in. `base` is the round as
// far as both devices' swipes are known, `live` runs ahead of it to now; when a swipe arrives for a step already played, live
// starts again from base. A packet says everything that matters and is repeated until it's answered, so a lost, doubled or
// late packet does no harm. Seat 0 (the host) keeps the clock and starts the rounds.
const SES = (() => {
  const TICK = 1000 / E.TPS, LEAD = 45, CATCH = 60, NEED = 2;          // steps ahead of the other's word; steps to catch up on
  const BEAT = 180, IDLE_BEAT = 1400, LONE_BEAT = 3000, GONE = 3500;   // ms between packets while playing / between rounds / with nobody there; silent for this long: away
  const uid = () => Math.random().toString(36).slice(2, 8);

  // mode: 'net' (seat 0 or 1), 'solo' (you are 0, the computer 1), 'duo' (both on this device)
  function make({ mode, seat = 0, names = ['', ''], send = null, level = 1, twists = true, best = 2, seed = null, help = [0, 0], dev = '' }) {
    const net = mode === 'net', host = !net || seat === 0; let page = uid(); const dead = new Set();   // dead: pages of the other device that were replaced (a reload)
    let M = { k: 0, n: 0, wins: [0, 0], seed: 0, tw: 'plain', arm: [0, 0], goal: null, help, tws: twists, sa: 0, sv: 0, best };
    let R = null, off = 0, samples = [], ready = [0, 0], paused = [false, false], blk = 0, wasPaused = false, needSv = 0, need = net && !host;
    let taken = false, peer = { dev: '', seen: 0, page: '', T: 0, at: 0, hold: 0, sv: -1, need: false, gone: false, k: -1, v: 0 }, lastSent = -1e9, urgent = false, fullFor = null, rtt = null, finger = [0, 0], react = [[0, 0], [0, 0]];
    let desyncs = 0, winds = 0, rebases = 0, resumed = 0, version = 1, tooNew = false, draws = [];
    const other = 1 - seat, events = [];
    const heard = new Map();

    // ----- rounds -----
    function begin(k) {
      const state = E.newRound({ seed: M.seed, twist: M.tw, arm: M.arm, goal: M.goal, halves: mode === 'duo' });
      R = { k, u: M.u, live: state, base: net ? E.clone(state) : null, log: [], n: [0, 0], acked: 0, h: 0, hashes: new Map(), dirty: 0, bot: 24, final: null, last: null };
      heard.clear(); blk = 0; wasPaused = false; needSv = 0; finger = [0, 0]; paused = [false, false];
    }
    function begin2(state) { R = { k: M.k, live: state, base: null, log: [], n: [0, 0], acked: 0, h: 0, hashes: new Map(), dirty: 0, bot: Infinity, final: null, last: null }; heard.clear(); blk = 0; wasPaused = false; finger = [0, 0]; paused = [false, false]; }
    const over = () => { const s = R && (net ? R.base : R.live); return s && s.over; };
    const wins = () => { const w = M.wins.slice(), o = over(); if (o && o.p < 2) w[o.p]++; return w; };
    const champion = () => { const w = wins(); return w[0] >= M.best ? 0 : w[1] >= M.best ? 1 : -1; };
    function twistFor(n) {                                               // the first round is always the plain one, then no twist twice in a sitting until all were seen
      if (!M.tws || n <= 1) return 'plain';
      if (!draws.length) { draws = Object.keys(E.TWISTS).filter(t => t !== 'plain'); for (let i = draws.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [draws[i], draws[j]] = [draws[j], draws[i]]; } if (draws[0] === M.tw) draws.push(draws.shift()); }
      return draws.shift();
    }
    function nextRound(now) {
      const o = over(), w = wins(), fresh = !M.k || champion() >= 0, arm = [0, 0];
      const n = fresh ? 1 : M.n + 1, tw = twistFor(n);
      if (!fresh && o && o.p < 2) arm[1 - o.p] = E.cfgOf(tw).arm >> 1;   // whoever lost the last round starts with half an arm
      M = { k: M.k + 1, u: uid(), tws: M.tws, n, wins: fresh ? [0, 0] : w, seed: seed === null ? Math.floor(Math.random() * 2 ** 31) : seed + M.k, tw, arm, goal: M.help.map(h => Math.max(2, E.cfgOf(tw).goal - h)), help: M.help, sa: now + 3600, sv: M.sv + 1, best: M.best };
      begin(M.k); urgent = true;
    }

    // ----- time -----
    const at = now => Math.floor((now + off - M.sa) / TICK);
    function rebase(now, delay) {                                        // the host only: the round goes on from here, `delay` ms from now
      const t = Math.max(R.live.t, net ? Math.min(R.h, R.live.t + LEAD) : 0);
      M = Object.assign({}, M, { sa: now - t * TICK + delay, sv: M.sv + 1 }); rebases++; blk = 0; wasPaused = false; urgent = true;
    }
    function put(p, q) { R.log.push({ p, n: R.n[p]++, t: R.live.t + 1, a: q.a || 0, b: q.b || 0, y: q.y || 0 }); }
    const inputsAt = t => { const out = []; for (const x of R.log) if (x.t === t) out.push(x); return out.length > 1 ? out.sort((a, b) => a.p - b.p || a.n - b.n) : out; };
    function tell(list) {                                                // each thing that happens is told once, also when the step is played again
      for (const e of list) {
        const id = e.e + '.' + (e.id || 0) + '.' + (e.p === undefined ? '' : e.p), last = heard.get(id);
        if (last !== undefined && Math.abs(e.t - last) <= 16) continue;
        heard.set(id, e.t); events.push(e);
      }
    }
    function go() { E.step(R.live, inputsAt(R.live.t + 1)); tell(R.live.ev); }

    function frame(now) {
      if (host && !need && ready[0] === M.k + 1 && ready[1] === M.k + 1 && (!R || over())) nextRound(now);
      if (R && !R.last) R.last = now;
      if (R) advance(now);
      if (net) talk(now);
      return events.splice(0);
    }
    function advance(now) {
      if (R.dirty) {                                                     // a swipe came for a step already played: wind back
        const to = R.live.t; winds++; R.live = E.clone(R.base); while (R.live.t < to && R.live.phase !== 'over') go(); R.dirty = 0;
      }
      const halted = paused[0] || paused[1], want = at(now), cap = net ? R.h + LEAD : Infinity;
      let gap = Math.min(want, cap) - R.live.t;
      if (R.live.phase === 'over') gap = 0;
      if (host) {
        const stuck = R.live.phase !== 'over' && (halted || (want > cap && R.live.t >= cap));
        if (stuck) { if (!blk) blk = now; if (halted) wasPaused = true; gap = 0; }
        else if (blk) { const w = now - blk; blk = 0; if (wasPaused || w > 12 * TICK) { rebase(now, wasPaused || w > 2500 ? 3000 : 250); gap = 0; } }
        else if (want - R.live.t > LEAD && R.live.phase !== 'over') { rebase(now, want - R.live.t > 75 ? 3000 : 0); gap = 0; }
        if (!halted && net && peer.hold && peer.sv === M.sv && !R.final) { rebase(now, resumed ? 3000 : now - peer.back < 6000 ? 3000 : 250); resumed = 0; gap = 0; }
      } else {
        if (halted) { needSv = Math.max(needSv, M.sv + 1); gap = 0; }
        else if (needSv > M.sv) gap = 0;
        else if (want - R.live.t > CATCH && R.live.phase !== 'over') { needSv = M.sv + 1; gap = 0; urgent = true; }
      }
      for (let i = 0; i < Math.min(gap, 2); i++) { if (mode === 'solo') bot(); go(); }
      if (net) confirm();
    }
    function confirm() {
      const to = Math.min(R.live.t, R.h);
      while (R.base.t < to && R.base.phase !== 'over') { E.step(R.base, inputsAt(R.base.t + 1)); if (R.base.t % 30 === 0) { R.hashes.set(R.base.t, E.hash(R.base)); if (R.hashes.size > 12) R.hashes.delete(R.hashes.keys().next().value); } }
      if (R.log.length > 40) R.log = R.log.filter(x => x.t > R.base.t || (x.p === seat && x.n >= R.acked));
      if (R.base.over && !R.final) { R.final = R.base.over; urgent = true; }
    }
    function bot() { const s = R.live; if (s.t < R.bot) return; const q = BOT.choose(s, 1, level, Math.random); if (q) { put(1, q); R.bot = s.t + BOT.wait(level, Math.random); } else R.bot = s.t + 7; }

    // ----- what the players do -----
    function act(p, q) {                                                 // q: {a, b} two candies by id, or {y} a mallow to yank
      if (!R || need || !playing() || (net && p !== seat)) return false;
      if (R.live.stick[p] > R.live.t) return false;
      put(p, q); urgent = true; return true;
    }
    const playing = () => !!R && (R.live.phase === 'play' || R.live.phase === 'extra') && !paused[0] && !paused[1] && R.started !== false && nowT() >= 0;
    let clock = 0; const nowT = () => at(clock);

    // ----- packets -----
    const beatNow = () => !peer.seen || peer.gone ? LONE_BEAT : R && !R.final && R.live.phase !== 'over' ? BEAT : IDLE_BEAT;
    function talk(now) {
      const beat = beatNow(), dt = now - lastSent;
      if (peer.gone !== (now - peer.seen > GONE)) { peer.gone = !peer.gone; if (!peer.gone) peer.back = now; }
      if (taken) return;                                                 // somebody else has this seat
      if (!(dt >= beat || (urgent && dt >= 30))) return;
      lastSent = now; urgent = false;
      const o = { v: version, s: seat, pg: page, T: Math.round(now), e: peer.seen ? [peer.T, Math.round(now - peer.at)] : 0, k: R ? R.k : 0, u: R ? R.u : 0, sv: M.sv, rd: ready[seat], nm: names[seat], f: finger[seat], r: react[seat], d: dev, w: peer.dev };
      if (host) o.m = M;
      if (need) o.need = 1;
      if (paused[seat]) o.pz = 1;
      if (!host && needSv > M.sv && !(paused[0] || paused[1])) o.hold = 1;
      if (host && resumed) o.res = 1;
      if (R) {
        o.h = R.live.t; o.g = R.n[other];
        const mine = R.log.filter(x => x.p === seat && x.n >= R.acked); if (mine.length) o.i = mine.slice(0, 40).map(x => [x.n, x.t, x.a, x.b, x.y]);
        const last = [...R.hashes.keys()].pop(); if (last) o.hs = [last, R.hashes.get(last)];
      }
      if (fullFor) { o.full = full(); fullFor = null; }
      send(o);
    }
    const full = () => ({ m: M, k: R.k, b: E.pack(R.base), l: R.log.filter(x => x.t > R.base.t).map(x => [x.p, x.n, x.t, x.a, x.b, x.y]), hy: Math.min(R.h, R.live.t + LEAD), n: R.n, h: R.live.t });
    function takeFull(f, now) {
      M = f.m; begin(f.k); R.base = E.unpack(f.b); R.log = f.l.map(([p, n, t, a, b, y]) => ({ p, n, t, a, b, y })); R.n = f.n.slice(); R.h = Math.max(f.h, R.base.t); R.acked = f.n[seat];
      R.live = E.clone(R.base); const to = Math.max(f.hy, R.base.t); while (R.live.t < to && R.live.phase !== 'over') go(); events.length = 0;
      if (R.base.over) R.final = R.base.over;
      need = false; resumed = 1; if (!host) needSv = M.sv + 1; else if (!R.final) rebase(now, 3000);
      if (ready[seat] <= M.k) ready[seat] = 0; urgent = true;
    }
    function recv(o, now) {
      if (!o || o.s !== other) return;
      if (o.bye) { if (o.pg === peer.page) peer.bye = true; return; }      // they left on purpose
      if (o.v !== version) { tooNew = true; peer.v = o.v; return; }
      if (peer.dev && o.d !== peer.dev && now - peer.seen < 20000) return;   // a third device: this game has its two players
      if (o.w && o.w !== dev) { if (!peer.dev || !R) taken = true; return; }   // it is already playing with somebody else
      taken = false; peer.dev = o.d || '';
      if (dead.has(o.pg)) return;                                         // sent before the other device was reloaded
      if (o.pg === peer.page && o.T < peer.T) { inputs(o); return; }      // an older packet overtaken on the way: only its swipes can be news
      if (o.pg !== peer.page && peer.page && o.T <= peer.T && now - peer.seen < GONE) return;   // likewise, overtaken by the new page's first words
      if (o.pg !== peer.page) { samples = []; if (peer.page) dead.add(peer.page); peer.page = o.pg; }
      peer.bye = false; const away = now - peer.seen; if (away > GONE) peer.back = now;
      peer.seen = now; peer.T = o.T; peer.at = now; peer.hold = o.hold || 0; peer.sv = o.sv; peer.k = o.k; if (o.nm) names[other] = o.nm;
      if (o.e) {
        const r = Math.max(0, now - o.e[0] - o.e[1]); rtt = rtt === null ? r : rtt * .8 + r * .2;
        if (!host) { samples.push([r, o.T + r / 2 - now]); if (samples.length > 24) samples.shift(); off = samples.reduce((a, b) => b[0] < a[0] ? b : a)[1]; }
      } else if (!host && !samples.length) off = o.T - now;
      ready[other] = o.rd || 0; finger[other] = o.f || 0; if (o.r) react[other] = o.r;
      const pz = !!o.pz; if (pz !== paused[other]) { paused[other] = pz; urgent = true; }
      if (o.full && (need || o.full.k !== (R ? R.k : 0))) { takeFull(o.full, now); return; }
      if (!host && o.m) {
        if (o.m.k > M.k || (o.m.k && !R && !need)) { const next = !need && o.m.k === M.k + 1; M = o.m; if (next) begin(M.k); else lost(); urgent = true; }     // (a reloaded device can't just begin: some of the round has been played)
        else if (o.m.k && o.m.k === M.k && o.m.u !== M.u) { M = o.m; lost(); }   // the host was reloaded before this device had heard of its round, and started another
        else if (o.m.k === M.k && o.m.sv > M.sv) { M = o.m; if (needSv <= M.sv) needSv = 0; urgent = true; }
        else if (!o.m.k && !R) { M = o.m; need = false; }                  // nothing has started yet, or both devices were reloaded
      }
      if (host && o.k && o.k > M.k) lost();        // this device was reloaded: the other one knows how it stands
      if (host && need && !o.k) need = false;
      if (o.need && R && R.k && (!o.k || o.k <= R.k)) { fullFor = 1; urgent = true; }
      if (R && o.k === R.k && o.u === R.u) {
        inputs(o);
        if (o.h > R.h) R.h = o.h;
        if (o.g > R.acked) R.acked = o.g;
        if (o.hs && R.hashes.has(o.hs[0]) && R.hashes.get(o.hs[0]) !== o.hs[1]) { desyncs++; if (!host) lost(); }
      }
    }
    // This device doesn't know how the round stands: ask for it whole, as a new page, so nothing it sent before can get mixed in.
    function lost() { if (!need) { need = true; page = uid(); } urgent = true; }
    function inputs(o) {
      if (!R || o.k !== R.k || o.u !== R.u || !o.i) return;
      for (const [n, t, a, b, y] of o.i) if (n === R.n[other]) { R.n[other]++; R.log.push({ p: other, n, t, a, b, y }); if (t <= R.live.t) R.dirty = 1; urgent = true; }
    }

    return {
      mode, seat, net, host, TICK,
      frame(now) { clock = now; return frame(now); }, act, recv(o, now) { clock = now; recv(o, now); },
      ready(p, yes = true) { ready[p] = yes ? M.k + 1 : 0; if (mode === 'solo') ready[1] = ready[0]; urgent = true; },
      isReady: p => ready[p] === M.k + 1,
      pause(yes) { if (!R || over()) return; paused[net ? seat : 0] = !!yes; urgent = true; },
      finger(p, id) { if (finger[p] !== id) { finger[p] = id; urgent = true; } }, fingers: () => finger,
      react(p, i) { react[p] = [react[p][0] + 1, i]; urgent = true; }, reacts: () => react,
      get live() { return R && R.live; }, get base() { return R && R.base; }, get match() { return M; }, get names() { return names; }, get round() { return R; },
      wins, champion, over, playing,
      setup(o) { if (host) { M = Object.assign({}, M, o); urgent = true; } },                       // the host's choices before a match: {help, best}
      set level(v) { level = v; },
      // the lesson's boards: a round of its own, with no clock running out and nobody at the other end
      lab(state, now) { M = Object.assign({}, M, { k: M.k + 1, n: 1, sa: now, sv: M.sv + 1 }); begin2(state); },
      // how far into the current step we are (0..1), for drawing between steps; and ms until play starts or goes on (0: playing)
      part(now) { const x = (now + off - M.sa) / TICK - (R ? R.live.t : 0); return Math.max(0, Math.min(1, x)); },
      countdown(now) { return R && R.live.phase !== 'over' ? Math.max(0, M.sa + (R.live.t + 1) * TICK - (now + off)) : 0; },
      status(now) {
        if (!net) return paused[0] ? 'paused' : 'ok';
        if (tooNew) return 'version'; if (taken) return 'taken';
        if (!peer.seen) return 'alone';
        if (peer.bye) return 'left'; if (paused[seat]) return 'paused';
        if (now - peer.seen > GONE) return 'away'; if (paused[other]) return 'theypaused';
        if (R && R.live.phase !== 'over' && ((blk && now - blk > 500) || (needSv > M.sv))) return 'wait';
        if (need) return 'wait';
        return 'ok';
      },
      get paused() { return paused; }, get rtt() { return rtt; }, get stats() { return { desyncs, winds, rebases, off, need, needSv, blk, h: R && R.h }; },
      // while no round is running: ms until frame() has something to do that no swipe, button or packet sets off: a packet to send, the other device silent for too long
      due(now) { return Math.max(0, Math.min(taken ? Infinity : lastSent + (urgent ? 30 : beatNow()), peer.gone ? Infinity : peer.seen + GONE + 1) - now); },
      bye() { if (net && !taken) for (let i = 0; i < 3; i++) send({ v: version, s: seat, pg: page, bye: 1 }); },
      get peerSeen() { return peer.seen; },
    };
  }
  return { make, TICK, GONE };
})();
