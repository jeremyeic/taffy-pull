// Taffy Pull: everything on the canvas. Two layers: `bg` (slab, pans; drawn once per layout) and `fx` (all that moves).
// Places are in cells: u runs from the other player's end (0) to yours (9), v across (0..7). Upright, your end is at the bottom;
// on a wide screen the board lies on its side with your end on the left.
const DRAW = (() => {
  const { W, H, N, IDLE, SWAP, POP, FALL, SWIRL, GOLD, EMPTY, PIN, FIZZ, isMallow } = E, TAU = Math.PI * 2;
  const COL = ['#e2356f', '#12a594'], DEEP = ['#a81a4d', '#0a7468'], PALE = ['#ffd0de', '#bff0e6'], COCOA = '#4a2418', CREAM = '#fff6ea';
  const CRUMB = ['#f0284a', '#ff941a', '#ffcb16', '#41c036', '#2b78f6', '#a43be0', '#ffffff'];
  const PV = .46, PH = .94, FAR = PV + PH;                             // the strip of waiting candies, the pan, in cells
  const img = {}, spr = {}; let bg, fx, B, X, dpr = 1, G = null, calm = false;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
  const back = p => { const c = 1.15, q = p - 1; return 1 + (c + 1) * q * q * q + c * q * q; }, inout = p => p < .5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);

  const load = () => Promise.all(Object.entries(ART).map(([k, u]) => new Promise(ok => { const i = new Image(); i.onload = () => { img[k] = i; ok(); }; i.onerror = () => ok(); i.src = u; })));
  function mount(a, b) { bg = a; fx = b; B = a.getContext('2d'); X = b.getContext('2d'); }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  // pictures scaled once to the size they're drawn at, so each frame only copies them
  function sprite(name, size) { const px = Math.round(size * dpr), k = name + px; if (spr[k]) return spr[k]; if (!img[name]) return null; let src = img[name], n = src.width; while (n > px * 2) { n = Math.max(px, n >> 1); const h = canvas(n, n); h.getContext('2d').drawImage(src, 0, 0, n, n); src = h; } const c = canvas(px, px), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, px, px); return spr[k] = c; }
  // a strand of taffy, one twist long, running down; soft light along it
  function strand(p) {
    if (spr['rope' + p]) return spr['rope' + p]; const w = 64, h = 96, c = canvas(w, h), g = c.getContext('2d'); g.fillStyle = COL[p]; g.fillRect(0, 0, w, h);
    g.fillStyle = CREAM; for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(0, k * h + 10); g.bezierCurveTo(w * .3, k * h + 26, w * .7, k * h + 52, w, k * h + 66); g.lineTo(w, k * h + 100); g.bezierCurveTo(w * .7, k * h + 86, w * .3, k * h + 60, 0, k * h + 44); g.fill(); }
    let s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(70,10,30,.50)'); s.addColorStop(.22, 'rgba(70,10,30,.06)'); s.addColorStop(.36, 'rgba(255,255,255,.62)'); s.addColorStop(.50, 'rgba(255,255,255,.05)'); s.addColorStop(.8, 'rgba(70,10,30,.14)'); s.addColorStop(1, 'rgba(70,10,30,.55)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    return spr['rope' + p] = c;
  }

  // ----- where things are -----
  // box: the part of the stage the board and pans may use, in px
  // Where the board goes in a box, without drawing: cell size and corner. box.cx / box.cy, if given, put its middle there.
  // Cells up to 124 px (the candies are painted at 256), so big screens get a bigger board.
  function place(box, side) {
    const long = 9 + FAR * 2 + .24, wide = 7.24, C = Math.floor(Math.min((side ? box.w : box.h) / long, (side ? box.h : box.w) / wide, 124) * 2) / 2;
    const bw = (side ? 9 : 7) * C, bh = (side ? 7 : 9) * C, cx = box.cx != null ? box.cx : box.x + box.w / 2, cy = box.cy != null ? box.cy : box.y + box.h / 2;
    return { C, side, ox: Math.round(cx - bw / 2), oy: Math.round(cy - bh / 2), bw, bh };
  }
  // The slab and both pans, [left, top, right, bottom] in px: what must stay out of the clock corner
  const outer = g => { const e = (FAR + .02) * g.C, m = .12 * g.C; return g.side ? [g.ox - e, g.oy - m, g.ox + g.bw + e, g.oy + g.bh + m] : [g.ox - m, g.oy - e, g.ox + g.bw + m, g.oy + g.bh + e]; };
  function layout(w, h, box, side) {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    for (const c of [bg, fx]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; }
    for (const k in spr) if (!k.startsWith('rope')) delete spr[k];
    G = Object.assign({ w, h }, place(box, side)); paint(); return G;
  }
  const xy = (u, v) => G.side ? [G.ox + (9 - u) * G.C, G.oy + v * G.C] : [G.ox + v * G.C, G.oy + u * G.C];
  const uv = (x, y) => G.side ? [9 - (x - G.ox) / G.C, (y - G.oy) / G.C] : [(y - G.oy) / G.C, (x - G.ox) / G.C];
  let view = 0;                                                        // whose end is at the bottom
  const uOf = r => (view ? H - 1 - r : r) + .5, vOf = c => (view ? W - 1 - c : c) + .5, cellAt = (u, v) => { const r = Math.floor(u), c = Math.floor(v); return r < 0 || r >= H || c < 0 || c >= W ? -1 : view ? N - 1 - (r * W + c) : r * W + c; };
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const span = (u0, v0, u1, v1) => { const a = xy(u0, v0), b = xy(u1, v1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; };

  let rows = E.CFG.zone;                                              // how many rows at each end are tinted
  function paint() {
    const { C, side } = G; B.setTransform(dpr, 0, 0, dpr, 0, 0); B.clearRect(0, 0, G.w, G.h); B.imageSmoothingQuality = 'high';
    // the slab with its shadow on the counter
    const [x, y, w, h] = span(-PV - .06, -.12, 9 + PV + .06, 7.12);
    B.save(); B.shadowColor = 'rgba(110,48,30,.34)'; B.shadowBlur = C * .5; B.shadowOffsetY = C * .16; B.fillStyle = '#f4e9e1'; rr(B, x, y, w, h, C * .2); B.fill(); B.restore();
    B.save(); rr(B, x, y, w, h, C * .2); B.clip();
    if (img.slab) { if (side) { B.translate(x + w / 2, y + h / 2); B.rotate(Math.PI / 2); B.drawImage(img.slab, -h / 2, -w / 2, h, w); } else B.drawImage(img.slab, x, y, w, h); }
    B.restore();
    // shallow squares, like a tray pressed into the marble
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const [a, b, p, q] = span(r, c, r + 1, c + 1), k = C * .035; B.fillStyle = (r + c) & 1 ? 'rgba(150,96,78,.085)' : 'rgba(150,96,78,.035)'; rr(B, a + k, b + k, p - 2 * k, q - 2 * k, C * .17); B.fill(); }
    // each player's own rows, in their color, with a line where the shared part starts
    for (const e of [0, 1]) {
      const k = e ? view : 1 - view, z = rows, u = e ? 9 - z : z, [a, b, p, q] = span(e ? u : -PV, 0, e ? 9 + PV : u, 7); if (!z) continue;
      B.globalAlpha = .2; B.fillStyle = COL[k]; B.fillRect(a, b, p, q); B.globalAlpha = 1;
      for (const [c, lw] of [['#fff', .1], [COL[k], .05]]) { const [x0, y0] = xy(u, 0), [x1, y1] = xy(u, 7); B.strokeStyle = c; B.lineWidth = C * lw; B.beginPath(); B.moveTo(x0, y0); B.lineTo(x1, y1); B.stroke(); }
    }
    for (const e of [0, 1]) {                                          // each end: where candies wait, then the pan
      const u0 = e ? 9 : -PV, [a, b, p, q] = span(u0, 0, u0 + PV, 7), gr = side ? B.createLinearGradient(a, 0, a + p, 0) : B.createLinearGradient(0, b, 0, b + q), out = (e === 1) !== side;
      gr.addColorStop(out ? 0 : 1, 'rgba(120,66,48,.02)'); gr.addColorStop(out ? 1 : 0, 'rgba(120,66,48,.20)'); B.fillStyle = gr; B.fillRect(a, b, p, q);
      const im = img['pan' + (e ? view : 1 - view)], [px, py, pw, ph] = span(e ? 9 + PV + .02 : -FAR - .02, -.12, e ? 9 + FAR + .02 : -PV - .02, 7.12); if (!im) continue;
      B.save(); B.shadowColor = 'rgba(90,36,24,.42)'; B.shadowBlur = C * .28; B.shadowOffsetY = C * .10; B.translate(px + pw / 2, py + ph / 2); if (side) B.rotate(Math.PI / 2); const L = side ? ph : pw, S = side ? pw : ph; B.drawImage(im, -L / 2, -S / 2, L, S); B.restore();
    }
  }

  // ----- faces -----
  // m: calm, wow, grin, bliss, cross, laugh, love, sleepy. (lx, ly): where it looks, -1..1. z: the size of the mallow
  function face(g, x, y, z, m, lx = 0, ly = 0, blink = 0) {
    g.save(); g.translate(x + lx * z * .035, y + ly * z * .04); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = COCOA; const ex = z * .165, r = z * .052;
    const arc = (cx, cy, rad, a0, a1, lw) => { g.lineWidth = lw * z; g.beginPath(); g.arc(cx, cy, rad, a0, a1); g.stroke(); };
    g.globalAlpha *= .62; g.fillStyle = '#ff9d9d'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * z * .275, z * .085, z * .062, z * .038, 0, 0, TAU); g.fill(); } g.globalAlpha /= .62; g.fillStyle = COCOA;
    for (const s of [-1, 1]) {
      if (m === 'bliss' || m === 'laugh') arc(s * ex, z * .0, z * .06, Math.PI * 1.12, Math.PI * 1.88, .034);
      else if (m === 'sleepy') arc(s * ex, -z * .03, z * .06, Math.PI * .12, Math.PI * .88, .034);
      else if (m === 'love') { g.fillStyle = '#e2356f'; const q = z * .075; g.save(); g.translate(s * ex, -z * .01); g.beginPath(); g.moveTo(0, q); g.bezierCurveTo(-q * 1.7, -q * .1, -q * .8, -q * 1.3, 0, -q * .45); g.bezierCurveTo(q * .8, -q * 1.3, q * 1.7, -q * .1, 0, q); g.fill(); g.restore(); g.fillStyle = COCOA; }
      else {
        const k = m === 'wow' ? 1.18 : 1, sh = blink ? .16 : 1; g.beginPath(); g.ellipse(s * ex + lx * z * .02, ly * z * .02 - z * .012, r * k, r * 1.32 * k * sh, 0, 0, TAU); g.fill();
        if (!blink) { g.fillStyle = '#fff'; g.beginPath(); g.arc(s * ex + lx * z * .02 - r * .3, ly * z * .02 - z * .012 - r * .5, r * .36, 0, TAU); g.fill(); g.fillStyle = COCOA; }
        if (m === 'cross') { g.lineWidth = z * .034; g.beginPath(); g.moveTo(s * ex * .55, -z * .075); g.lineTo(s * ex * 1.45, -z * .135); g.stroke(); }
      }
    }
    const my = z * .105;
    if (m === 'wow') { g.beginPath(); g.ellipse(0, my + z * .02, z * .042, z * .056, 0, 0, TAU); g.fill(); }
    else if (m === 'grin' || m === 'laugh' || m === 'love') { g.beginPath(); g.moveTo(-z * .085, my - z * .02); g.quadraticCurveTo(0, my + z * (m === 'laugh' ? .17 : .13), z * .085, my - z * .02); g.closePath(); g.fill(); g.fillStyle = '#ff7f8f'; g.beginPath(); g.ellipse(0, my + z * .035, z * .035, z * .018, 0, 0, TAU); g.fill(); }
    else if (m === 'cross') arc(0, my + z * .07, z * .055, Math.PI * 1.2, Math.PI * 1.8, .032);
    else if (m === 'sleepy') { g.beginPath(); g.ellipse(z * .01, my + z * .015, z * .026, z * .02, 0, 0, TAU); g.fill(); }
    else arc(0, my - z * .03, z * .055, Math.PI * .18, Math.PI * .82, .032);
    g.restore();
  }

  // ----- bits that fly -----
  let bits = [], words = [], flights = [], rings = [], goo = null, jolt = 0, meters = [null, null], pend = [0, 0];
  const at = i => xy(uOf(E.row(i)), vOf(E.col(i)));
  const add = b => { if (bits.length < 260) bits.push(b); };
  function crumbs(x, y, color, n, now, force = 1) { if (calm) n = Math.ceil(n / 3); for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = (.5 + Math.random()) * G.C * 4.2 * force; add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - G.C * 1.6, r: G.C * (.035 + Math.random() * .06), color, t: now, life: 380 + Math.random() * 260, a, w: (Math.random() - .5) * 18, g: G.C * 17 }); } }
  function say(text, x, y, color, now, size = .5) { const edge = G.C * Math.max(1.1, text.length * size * .34); words = words.filter(w => Math.hypot(w.x - x, w.y - y) > G.C * .7).slice(-5); words.push({ text, x: clamp(x, edge, G.w - edge), y, color, t: now, size }); }
  // what just happened, from the engine. me: whose device this is (null when both share it)
  function event(e, now, me, s) {
    if (!G) return; now -= slip; const C = G.C, p = e.p, mineUp = p === view ? 1 : -1;
    if (e.e === 'pop') {
      const [x, y] = at(e.i); crumbs(x, y, CRUMB[e.k] || '#fff', 5, now); if (e.lost) { crumbs(x, y, COL[1 - p], 8, now, .8); if (me === 1 - p) say('Lost it!', x, y, COCOA, now, .38); }
      const m = meters[p]; if (m && !calm) add({ fly: 1, x, y, sx: x, sy: y, tx: m.x + m.w * (.1 + .8 * Math.random()), ty: m.y + m.h / 2, r: C * .075, color: COL[p], t: now + Math.random() * 90, life: 430 + Math.random() * 140, bend: (Math.random() - .5) * C * 2.4 });
    } else if (e.e === 'match') {
      const c = e.cells.map(at), x = c.reduce((a, b) => a + b[0], 0) / c.length, y = c.reduce((a, b) => a + b[1], 0) / c.length;
      e.cells.forEach(i => { const [a, b] = at(i); rings.push({ x: a, y: b, r0: C * .36, r1: C * .56, color: COL[p], t: now, life: 260, w: C * .07 }); });
      if (e.n > 1) say('×' + e.n, x, y - C * .1, COL[p], now, .5 + Math.min(e.n, 6) * .07);
    } else if (e.e === 'roll') { const [, y] = at(e.i), [x] = at(e.i); rings.push({ line: 1, i: e.i, color: COL[p], t: now, life: 340 }); jolt = Math.max(jolt, .5); crumbs(x, y, CREAM, 8, now); }
    else if (e.e === 'fizz') { const [x, y] = at(e.i); rings.push({ x, y, r0: C * .3, r1: C * (e.kind === 'fizz2' ? 2.7 : 1.8), color: '#ffffff', t: now, life: 360, w: C * .3 }); rings.push({ x, y, r0: C * .2, r1: C * (e.kind === 'fizz2' ? 2.5 : 1.6), color: COL[p], t: now + 40, life: 340, w: C * .1 }); crumbs(x, y, '#e6f7ff', 14, now, 1.4); jolt = Math.max(jolt, .7); }
    else if (e.e === 'swirl') { const [x, y] = at(e.i); e.cells.slice(0, 24).forEach((i, k) => { const [a, b] = at(i); rings.push({ beam: 1, x, y, a, b, color: CRUMB[e.color] || COL[p], t: now + k * 6, life: 320 }); }); jolt = Math.max(jolt, .8); }
    else if (e.e === 'made') { const [x, y] = at(e.i); if (e.own !== p && me !== null) say(e.own === me ? 'Yours!' : 'Theirs!', x, y, COL[e.own], now, .4); rings.push({ x, y, r0: C * .7, r1: C * .4, color: '#fff', t: now, life: 300, w: C * .12 }); }
    else if (e.e === 'yank') { jolt = 1; const [x, y] = at(e.i); say('Yank!', x, y - C * .98 * (G.side ? 1 : mineUp), COL[p], now, .58); crumbs(x, y, CREAM, 10, now); }
    else if (e.e === 'carry') { const [x, y] = at(e.i); rings.push({ x, y, r0: C * .5, r1: C * .82, color: COL[p], t: now, life: 300, w: C * .1 }); crumbs(x, y, CREAM, 6, now, .8); }
    else if (e.e === 'claim') { const [x, y] = at(e.i); rings.push({ x, y, r0: C * .95, r1: C * .47, color: COL[p], t: now, life: 340, w: C * .13 }); crumbs(x, y, COL[p], 8, now, .8); if (me !== null) say(p === me ? 'Yours now!' : 'Theirs now!', x, y - C * .1, COL[p], now, .4); }
    else if (e.e === 'nope') { goo = { id: e.id, p, i: e.i, t: now }; }
    else if (e.e === 'robbed') { const [x, y] = at(e.i); if (me === null || p === me) say('Too late!', x, y, COCOA, now, .4); }
    else if (e.e === 'home') {
      const [x, y] = at(e.i), n = e.gold ? 2 : 1; for (let k = 0; k < n; k++) { pend[p]++; flights.push({ p, x, y, gold: e.gold, slot: e.n - n + k, t: now + k * 90, life: 430 }); } jolt = Math.max(jolt, .6);
    } else if (e.e === 'arrive') { const [x, y] = at(e.i); crumbs(x, y, e.gold ? '#ffc21a' : '#ffffff', 16, now, 1.1); rings.push({ x, y, r0: C * .2, r1: C * 1.1, color: e.gold ? '#ffb400' : '#fff', t: now, life: 480, w: C * .16 }); if (e.gold) say('Worth two!', x, y - C * .75, '#b86b00', now, .46); born.set(e.id, now); }
    else if (e.e === 'shake') { jolt = 1.3; const [x, y] = xy(4.5, 3.5); say('Shake!', x, y, COCOA, now, .8); }
  }
  const born = new Map(); let barred = null;                          // someone swiped in the other player's rows: they light up
  const bar = (p, now) => { barred = { p, t: now - slip }; };
  function reset() { bits = []; words = []; flights = []; rings = []; goo = null; jolt = 0; pend = [0, 0]; shown.clear(); born.clear(); used = null; winds = -1; }

  // ----- a frame -----
  // slip: how long no pictures were drawn so far, in ms (ui.js): taken off the time in here, so what turns and breathes goes on from where it stood
  // wink: the last picture has a face in it with its eyes shut
  const shown = new Map(); let used = null, usedAt = new Float64Array(14), winds = -1, last = 0, slip = 0, wink = false;
  // o: {s, part, now, view, duo, sel: [id, id], fingers: [id, id], full: [bool, bool], hint: [idA, idB], winds, me, lit: ids to point at}
  function frame(o) {
    if (!G) return; const { s } = o, now = o.now - slip, C = G.C, dt = Math.min(60, now - last); last = now; wink = false;
    if (o.view !== view || rows !== (s ? E.zoneRows(s) : rows)) { view = o.view; if (s) rows = E.zoneRows(s); paint(); }
    X.setTransform(dpr, 0, 0, dpr, 0, 0); X.clearRect(0, 0, G.w, G.h); if (!s) return;
    if (jolt > .02 && !calm) { const j = jolt * C * .05; X.translate(Math.sin(now * .09) * j, Math.cos(now * .113) * j); jolt *= Math.exp(-dt / 70); } else jolt = 0;
    const T = s.t + o.part, wound = winds >= 0 && o.winds !== winds; winds = o.winds;
    // where every candy is now
    const pos = [], keep = new Set();
    for (let i = 0; i < N; i++) {
      if (s.k[i] === EMPTY) continue; const id = s.id[i]; let u = uOf(E.row(i)), v = vOf(E.col(i)), q = 1;
      if ((s.st[i] === SWAP || s.st[i] === FALL) && s.t1[i] > s.t0[i]) { q = clamp((T - s.t0[i]) / (s.t1[i] - s.t0[i])); const z = s.st[i] === SWAP ? inout(q) : isMallow(s.k[i]) || !calm ? back(q) : inout(q); u = lerp(uOf(s.fr[i]), u, z); v = lerp(vOf(s.fc[i]), v, z); }
      let w = shown.get(id); if (!w) { w = { u, v, ou: 0, ov: 0, st: 0, land: 0 }; shown.set(id, w); }
      else if (wound) { const du = w.u - u, dv = w.v - v; if (Math.abs(du) + Math.abs(dv) > .08 && Math.abs(du) < 4) { w.ou = du; w.ov = dv; } }
      if (w.st === FALL && s.st[i] !== FALL) w.land = now; w.st = s.st[i];
      const k = Math.exp(-dt / 70); w.ou *= k; w.ov *= k; w.u = u + w.ou; w.v = v + w.ov; w.i = i; w.q = q; keep.add(id); pos.push(w);
    }
    if (shown.size > pos.length) for (const id of shown.keys()) if (!keep.has(id)) shown.delete(id);
    ends(s, now, o);
    X.save(); { const [x, y, w, h] = span(-PV, -.1, 9 + PV, 7.1); X.beginPath(); X.rect(x, y, w, h); X.clip(); }
    if (barred && now - barred.t < 520) { const z = rows, e = barred.p === view, q = 1 - (now - barred.t) / 520, [x, y, w, h] = e ? span(9 - z, 0, 9 + PV, 7) : span(-PV, 0, z, 7); X.globalAlpha = .5 * q; X.fillStyle = COL[barred.p]; X.fillRect(x, y, w, h); X.globalAlpha = 1; }
    ropes(s, now, o);
    waits(s, now);
    // candies, then what is being carried, then the mallows
    const late = []; for (const w of pos) { const m = isMallow(s.k[w.i]); if (m || s.st[w.i] === SWAP) late.push(w); else candy(s, w, now, T, o); }
    for (const w of late) if (!isMallow(s.k[w.i])) candy(s, w, now, T, o);
    X.restore();
    for (const w of late) if (isMallow(s.k[w.i])) mallow(s, w, now, o);
    marks(s, now, o); fly(now, dt);
  }
  // the ropes: from each pan to the mallows in that column, thinner the further they stretch
  function ropes(s, now, o) {
    const C = G.C;
    for (const w of shown.values()) {
      const k = s.k[w.i]; if (!isMallow(k)) continue;
      for (const e of [0, 1]) {                                        // e 1: my end
        const p = e ? view : 1 - view; let u0 = e ? w.u : -PV, u1 = e ? 9 + PV : w.u;
        for (const x of shown.values()) if (x !== w && isMallow(s.k[x.i]) && Math.abs(x.v - w.v) < .5) { if (e && x.u > w.u) u1 = Math.min(u1, (x.u + w.u) / 2); if (!e && x.u < w.u) u0 = Math.max(u0, (x.u + w.u) / 2); }     // two in a column: they meet half way
        const len = u1 - u0; if (len <= .1) continue;
        const [x, y, ww, hh] = span(u0, w.v - .5, u1, w.v + .5); X.globalAlpha = .13; X.fillStyle = COL[p]; X.fillRect(x, y, ww, hh); X.globalAlpha = 1;
        const wd = C * clamp(.42 - len * .017, .2, .42), wob = calm ? 0 : Math.sin(now * .03 + w.v) * C * .03 * (s.st[w.i] === FALL ? 1 : 0), t = strand(p), pat = strandPat(p), z = wd / 64;
        const m = new DOMMatrix(), [cx, cy] = xy(w.u, w.v);
        if (G.side) { m.translateSelf(cx, cy - wd / 2 + wob).rotateSelf(-90).scaleSelf(z, z); m.translateSelf(-64, 0); } else m.translateSelf(cx - wd / 2 + wob, cy).scaleSelf(z, z);
        pat.setTransform(m); X.fillStyle = pat; const r = G.side ? [x, cy - wd / 2 + wob, ww, wd] : [cx - wd / 2 + wob, y, wd, hh];
        X.fillStyle = 'rgba(90,40,30,.16)'; X.fillRect(r[0] + (G.side ? 0 : C * .04), r[1] + C * .04, r[2], r[3]); X.fillStyle = pat; X.fillRect(...r);
      }
    }
  }
  const pats = []; const strandPat = p => pats[p] || (pats[p] = X.createPattern(strand(p), 'repeat'));
  function waits(s, now) {                                             // the next candy to come in at each end of each column
    if (!used) used = s.used.slice(); const z = G.C * 1.23 * .5;
    for (let c = 0; c < W; c++) for (const end of [0, 1]) {
      const k = c * 2 + end; if (used[k] !== s.used[k]) { used[k] = s.used[k]; usedAt[k] = now; }
      const im = sprite('c' + E.waiting(s, c, end, s.used[k]), z); if (!im) continue;
      const mine = (end ? 0 : 1) === view, u = mine ? 9 + PV / 2 : -PV / 2, q = clamp((now - usedAt[k] - 120) / 180), [x, y] = xy(u, vOf(c)); X.globalAlpha = .82 * q; const zz = z * (.6 + .4 * q); X.drawImage(im, x - zz / 2, y - zz / 2, zz, zz);
    }
    X.globalAlpha = 1;
  }
  function candy(s, w, now, T, o) {
    const i = w.i, k = s.k[i], id = s.id[i], C = G.C; let z = C * 1.23, [x, y] = xy(w.u, w.v), sx = 1, sy = 1, a = 1, rot = 0;
    if (w.u < .5 || w.u > 8.5) { const out = w.u < .5 ? .5 - w.u : w.u - 8.5; const q = clamp(1 - out / .75); sx = sy = .5 + .5 * q; const uu = w.u < .5 ? Math.max(-PV / 2, w.u) : Math.min(9 + PV / 2, w.u); [x, y] = xy(uu, w.v); if (out > 1.05) return; }
    if (s.st[i] === POP) { const q = clamp((T - s.t0[i]) / (s.t1[i] - s.t0[i])), g = q < .28 ? 1 + q * .75 : 1.21 * (1 - (q - .28) / .72); sx *= g; sy *= g; a = q < .5 ? 1 : 2 - q * 2; if (g <= .02) return; rot = q * .5 * (id & 1 ? 1 : -1); }
    else if (now - w.land < 150 && !calm) { const q = Math.sin((now - w.land) / 150 * Math.PI) * .10; if (G.side) { sx *= 1 - q; sy *= 1 + q * .8; } else { sy *= 1 - q; sx *= 1 + q * .8; } }
    const held = o.sel[0] === id || o.sel[1] === id; if (held) { sx *= 1.12; sy *= 1.12; } if (s.st[i] === SWAP && !calm) { const g = 1 + .10 * Math.sin(w.q * Math.PI); sx *= g; sy *= g; }
    if (o.hint && !calm && (o.hint[0] === id || o.hint[1] === id)) { const other = shown.get(o.hint[0] === id ? o.hint[1] : o.hint[0]); if (other) { const [ox, oy] = xy(other.u, other.v), q = Math.max(0, Math.sin(now * .0075)) * .15; x += (ox - x) * q; y += (oy - y) * q; } }
    if (goo && goo.id === id && now - goo.t < 300) { const q = Math.sin((now - goo.t) * .06) * (1 - (now - goo.t) / 300) * C * .09; G.side ? y += q : x += q; }
    const im = k === SWIRL ? sprite('swirl', z) : sprite('c' + k, z); if (!im) return;
    if (k === SWIRL && !calm) rot += now * .0009;
    X.save(); X.translate(x, y); X.scale(sx, sy); X.globalAlpha = a;
    if (held) { X.fillStyle = 'rgba(255,255,255,.75)'; X.beginPath(); X.arc(0, 0, C * .5, 0, TAU); X.fill(); }
    if (s.sp[i] || k === SWIRL) {                                     // a special: ringed in its maker's color, and alive only for whoever can use it
      const p = s.own[i], mine = o.me === null || p === o.me, q = calm || !mine ? .5 : .5 + .5 * Math.sin(now * .005 + id);
      X.beginPath(); X.arc(0, 0, C * .47, 0, TAU); X.fillStyle = p < 2 ? PALE[p] : '#fff'; X.fill();
      if (p < 2) { X.lineWidth = C * .13; X.strokeStyle = '#fff'; X.stroke(); X.lineWidth = C * (mine ? .075 + .03 * q : .075); X.strokeStyle = COL[p]; if (!mine) X.setLineDash([C * .16, C * .087]); X.stroke(); X.setLineDash([]); }
    }
    if (rot) X.rotate(rot); X.drawImage(im, -z / 2, -z / 2, z, z); if (rot) X.rotate(-rot);
    if (s.sp[i] === PIN) { if (G.side) X.rotate(Math.PI / 2); X.rotate(calm ? 0 : Math.sin(now * .004 + id) * .05); const p = sprite('pin', z * 1.02); if (p) X.drawImage(p, -z * .51, -z * .51, z * 1.02, z * 1.02); }
    else if (s.sp[i] === FIZZ) { X.rotate(calm ? 0 : now * .0011); const p = sprite('fizz', z); if (p) X.drawImage(p, -z / 2, -z / 2, z, z); }
    X.restore();
  }
  function mallow(s, w, now, o) {
    const i = w.i, k = s.k[i], id = s.id[i], C = G.C, p = s.by[i], z = C * 1.36; let [x, y] = xy(w.u, w.v), sx = 1, sy = 1;
    const moving = s.st[i] === FALL && w.q < 1, dir = moving ? Math.sign(uOf(E.row(i)) - uOf(s.fr[i])) : 0, b = born.get(id); if (b && now - b < 420) { const q = back(clamp((now - b) / 420)); sx = sy = Math.max(.05, q); }
    if (moving && !calm) { const q = Math.sin(clamp(w.q) * Math.PI) * .17; if (G.side) { sx += q; sy -= q * .7; } else { sy += q; sx -= q * .7; } } else if (!calm) { const q = Math.sin(now * .003 + id) * .016; sy += q; sx -= q; }
    const im = sprite(k === GOLD ? 'gold' : 'mallow', z), near = Math.max(w.u, 9 - w.u); if (!im) return;
    if (k === GOLD) { X.save(); X.translate(x, y); X.rotate(calm ? 0 : now * .0006); X.globalAlpha = .6; for (let n = 0; n < 10; n++) { X.rotate(TAU / 10); X.fillStyle = n & 1 ? '#ffe28a' : '#fff3c4'; X.beginPath(); X.moveTo(0, 0); X.lineTo(-C * .12, -C * .72); X.lineTo(C * .12, -C * .72); X.fill(); } X.restore(); }
    for (const q of [0, 1]) if (o.full[q] && (o.me === null || q === o.me)) {      // you could yank it: arrows toward your end
      const e = q === view ? 1 : -1, n = calm ? .5 : (now % 900) / 900; X.save(); const [ax, ay] = xy(w.u + e * (.62 + n * .3), w.v); X.translate(ax, ay); X.rotate(G.side ? (e > 0 ? Math.PI / 2 : -Math.PI / 2) : e > 0 ? 0 : Math.PI); X.globalAlpha = Math.sin(n * Math.PI); X.lineCap = X.lineJoin = 'round';
      for (const [c, lw] of [[CREAM, .2], [COL[q], .11]]) { X.strokeStyle = c; X.lineWidth = C * lw; X.beginPath(); X.moveTo(-C * .17, -C * .07); X.lineTo(0, C * .1); X.lineTo(C * .17, -C * .07); X.stroke(); } X.restore();
    }
    X.save(); X.translate(x, y); X.scale(sx, sy); X.drawImage(im, -z / 2, -z / 2, z, z);
    const sel = o.sel[0] === id || o.sel[1] === id, m = moving || sel || s.st[i] === SWAP ? 'wow' : near > 7 ? 'grin' : 'calm', bl = !moving && (now + id * 811) % 3700 < 130, idle = calm ? 0 : Math.sin(now * .0007 + id * 2) * .7; if (bl) wink = true;
    face(X, 0, k === GOLD ? C * .13 : C * .02, z * .8, m, G.side ? -dir : idle, G.side ? 0 : dir * .9, bl); X.restore();
  }
  // the pans: who is home, out of how many
  function ends(s, now, o) {
    const C = G.C;
    for (const e of [0, 1]) {
      const p = e ? view : 1 - view, goal = s.goal[p], n = Math.max(0, s.score[p] - pend[p]), flip = o.duo && !e, u = e ? 9 + PV + PH / 2 : -PV - PH / 2, room = 5.35, gap = Math.min(.94, room / goal);
      for (let k = 0; k < Math.max(goal, n); k++) {
        const [x, y] = xy(u, slotV(k, gap, flip)), z = C * Math.min(.86, gap * 1.1);
        if (k >= n) { X.strokeStyle = 'rgba(255,226,196,.42)'; X.lineWidth = C * .035; X.setLineDash([C * .09, C * .075]); X.beginPath(); X.arc(x, y, C * Math.min(.27, gap * .34), 0, TAU); X.stroke(); X.setLineDash([]); continue; }
        const im = sprite('mallow', z), bob = calm ? 0 : Math.sin(now * .0023 + k * 1.7 + e) * C * .022; if (!im) continue;
        X.save(); X.translate(x, y + bob - C * .045 * (flip ? -1 : 1)); if (flip) X.rotate(Math.PI); X.rotate(calm ? 0 : Math.sin(now * .0017 + k * 2.1) * .06); X.drawImage(im, -z / 2, -z / 2, z, z); face(X, 0, -C * .02, z * .8, 'bliss');
        X.fillStyle = 'rgba(66,26,12,.80)'; X.beginPath(); X.ellipse(0, z * .335, z * .37, z * .12, 0, 0, TAU); X.fill(); X.strokeStyle = 'rgba(214,158,118,.75)'; X.lineWidth = C * .03; X.beginPath(); X.ellipse(0, z * .30, z * .37, z * .10, 0, Math.PI * 1.02, Math.PI * 1.98); X.stroke(); X.restore();
      }
      const [x, y] = xy(u, flip ? .72 : 6.28), near = goal - s.score[p] === 1 && s.phase === 'play', q = near && !calm ? 1 + .07 * Math.sin(now * .008) : 1; X.save(); X.translate(x, y); if (flip) X.rotate(Math.PI); X.scale(q, q); X.font = `${C * .78}px Shrikhand, serif`; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillStyle = 'rgba(40,12,4,.6)'; X.fillText(n, C * .03, C * .09); X.fillStyle = CREAM; X.fillText(n, 0, C * .04); X.restore();
    }
  }
  const slotV = (k, gap, flip) => { const v = .62 + (k + .0) * gap; return flip ? 7 - v : v; };
  // a splash of taffy, about z across
  function splat(g, x, y, z, color, wob) { const n = 9; g.fillStyle = color; g.beginPath(); for (let k = 0; k <= n * 8; k++) { const a = k / (n * 8) * TAU, q = Math.cos(a * n) * .5 + .5, r = z * (.36 + .13 * q * q * (.6 + .4 * Math.sin(Math.round(a * n / TAU) * 2.3)) + .012 * Math.sin(a * 3 + wob * 2)); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); }
  // fingers, sticky hands
  function marks(s, now, o) {
    const C = G.C; X.lineCap = 'round';
    for (const p of [0, 1]) { const id = o.fingers[p]; if (!id || (o.me !== null && p === o.me)) continue; const w = shown.get(id); if (!w) continue; const [x, y] = xy(w.u, w.v); X.strokeStyle = COL[p]; X.globalAlpha = .85; X.lineWidth = C * .07; X.beginPath(); X.arc(x, y, C * .5, 0, TAU); X.stroke(); X.globalAlpha = 1; }
    for (const id of o.lit || []) { const w = shown.get(id); if (!w) continue; const [x, y] = xy(w.u, w.v), q = calm ? .5 : .5 + .5 * Math.sin(now * .006); X.strokeStyle = COL[o.me || 0]; X.lineWidth = C * (.07 + .03 * q); X.beginPath(); X.roundRect(x - C * .5, y - C * .5, C, C, C * .22); X.stroke(); }
    if (goo) {
      const p = goo.p, left = (s.stick[p] - s.t) / E.T.stick, w = shown.get(goo.id); if (left <= 0 || !w) { goo = null; return; }
      const [x, y] = xy(w.u, w.v); X.globalAlpha = clamp(left * 4) * .62; splat(X, x, y, C * 1.02, COL[p], calm ? 0 : now * .004); X.globalAlpha = clamp(left * 4);
      X.strokeStyle = 'rgba(255,255,255,.9)'; X.lineWidth = C * .11; X.beginPath(); X.arc(x, y, C * .34, 0, TAU); X.globalAlpha *= .4; X.stroke(); X.globalAlpha = 1; X.beginPath(); X.arc(x, y, C * .34, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(left)); X.stroke();
    }
  }
  function fly(now, dt) {
    const C = G.C, S = dt / 1000;
    rings = rings.filter(r => now - r.t < r.life); for (const r of rings) {
      const q = clamp((now - r.t) / r.life); if (now < r.t) continue; X.globalAlpha = 1 - q; X.strokeStyle = X.fillStyle = r.color;
      if (r.line) { const u = uOf(E.row(r.i)), v = vOf(E.col(r.i)), e = back(q) * 7, [x, y, w, h] = span(u - .42 * (1 - q), Math.max(0, v - e), u + .42 * (1 - q), Math.min(7, v + e)); X.globalAlpha = .75 * (1 - q); X.fillStyle = '#fff'; rr(X, x, y, w, h, C * .3); X.fill(); X.globalAlpha = .5 * (1 - q); X.fillStyle = r.color; X.fill(); }
      else if (r.beam) { X.lineWidth = C * .13 * (1 - q); X.lineCap = 'round'; X.beginPath(); X.moveTo(r.x, r.y); X.quadraticCurveTo((r.x + r.a) / 2 + (r.y - r.b) * .15, (r.y + r.b) / 2 + (r.a - r.x) * .15, lerp(r.x, r.a, Math.min(1, q * 2.5)), lerp(r.y, r.b, Math.min(1, q * 2.5))); X.stroke(); }
      else { X.lineWidth = Math.max(.5, r.w * (1 - q)); X.beginPath(); X.arc(r.x, r.y, lerp(r.r0, r.r1, 1 - (1 - q) * (1 - q)), 0, TAU); X.stroke(); }
    }
    bits = bits.filter(b => now - b.t < b.life); for (const b of bits) {
      if (now < b.t) continue; const q = (now - b.t) / b.life; X.fillStyle = b.color;
      if (b.fly) { const e = q * q * (3 - 2 * q), x = lerp(b.sx, b.tx, e) + Math.sin(q * Math.PI) * b.bend, y = lerp(b.sy, b.ty, e * e); X.globalAlpha = .95; X.beginPath(); X.arc(x, y, b.r * (1 - q * .4), 0, TAU); X.fill(); X.fillStyle = 'rgba(255,255,255,.7)'; X.beginPath(); X.arc(x - b.r * .3, y - b.r * .3, b.r * .35, 0, TAU); X.fill(); continue; }
      b.vy += b.g * S; b.x += b.vx * S; b.y += b.vy * S; b.vx *= .97; b.a += b.w * S; X.globalAlpha = 1 - q * q; X.save(); X.translate(b.x, b.y); X.rotate(b.a); X.beginPath(); X.roundRect(-b.r, -b.r * .7, b.r * 2, b.r * 1.4, b.r * .4); X.fill(); X.restore();
    }
    X.globalAlpha = 1;
    flights = flights.filter(f => {
      const q = (now - f.t) / f.life, e = f.p === view, flip = false; if (q >= 1) { pend[f.p] = Math.max(0, pend[f.p] - 1); const [x, y] = f.to; crumbs(x, y, '#6b3420', 14, now, .9); rings.push({ x, y, r0: C * .2, r1: C * .75, color: '#c98f66', t: now, life: 420, w: C * .1 }); return false; }
      const goal = f.goal || 5, gap = Math.min(.94, 5.35 / goal), [tx, ty] = xy(e ? 9 + PV + PH / 2 : -PV - PH / 2, slotV(f.slot, gap, f.flip)); f.to = [tx, ty]; if (q < 0) return true;
      const z = C * 1.36 * lerp(1, .72, q), x = lerp(f.x, tx, q * q * (3 - 2 * q)), y = lerp(f.y, ty, q) - (G.side ? 1 : 1) * Math.sin(q * Math.PI) * C * .7, im = sprite(f.gold ? 'gold' : 'mallow', C * 1.36); if (im) { X.save(); X.translate(x, y); X.rotate(Math.sin(q * Math.PI) * (calm ? 0 : .5)); X.drawImage(im, -z / 2, -z / 2, z, z); face(X, 0, 0, z * .8, 'grin'); X.restore(); } return true;
    });
    words = words.filter(w => now - w.t < 760); for (const w of words) {
      const q = (now - w.t) / 760, z = C * w.size * (q < .18 ? .5 + q / .18 * .62 : 1.12 - Math.min(.12, (q - .18))); X.globalAlpha = q > .65 ? (1 - q) / .35 : 1; X.font = `${z}px Shrikhand, serif`; X.textAlign = 'center'; X.textBaseline = 'middle'; X.lineJoin = 'round';
      const y = w.y - q * C * .35; X.strokeStyle = CREAM; X.lineWidth = z * .24; X.strokeText(w.text, w.x, y); X.fillStyle = w.color; X.fillText(w.text, w.x, y);
    }
    X.globalAlpha = 1;
  }

  // the candy or mallow under a point, as it's drawn now; near: how far off still counts, in cells
  function pick(x, y, near = .78) { if (!G) return null; const [u, v] = uv(x, y); let best = null, d = near; for (const [id, w] of shown) { const q = Math.hypot(w.u - u, w.v - v); if (q < d) { d = q; best = { id, i: w.i, u, v }; } } return best; }

  // ----- the rope and the mallow on the title screen, a toy: pull it and let go -----
  function hero(g, w, h, now, st) {
    const d = Math.min(3, window.devicePixelRatio || 1); now -= slip; wink = !st.held && now % 4100 < 140; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); const cy = h * .5, z = st.z || Math.min(h * .74, w * .42), x = w / 2 + st.x, y = cy + st.y;
    for (const p of [0, 1]) {
      const x0 = p ? w + 20 : -20, y0 = cy + (p ? -1 : 1) * h * .03, len = Math.hypot(x - x0, y - y0), wd = clamp(z * .34 * Math.sqrt((w / 2) / Math.max(60, len)), z * .12, z * .5), n = 48, cx = lerp(x0, x, .5), cyy = lerp(y0, y, .5) + h * .10 * clamp(1 - Math.abs(st.x) / (w * .3) * (p ? -Math.sign(st.x) : Math.sign(st.x)), .1, 1.6) + (calm ? 0 : Math.sin(now * .002 + p * 2) * 2);
      // the curve, with its length so far and which way is across
      const c = []; let L = 0; for (let k = 0; k <= n; k++) { const t = k / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), q = t * t, qx = a * x0 + b * cx + q * x, qy = a * y0 + b * cyy + q * y, tx = 2 * (1 - t) * (cx - x0) + 2 * t * (x - cx), ty = 2 * (1 - t) * (cyy - y0) + 2 * t * (y - cyy), m = Math.hypot(tx, ty) || 1; if (k) L += Math.hypot(qx - c[k - 1][0], qy - c[k - 1][1]); c.push([qx, qy, -ty / m, tx / m, L]); }
      const at = (s, o) => { let k = 1; while (k < n && c[k][4] < s) k++; const a = c[k - 1], b = c[k], q = clamp((s - a[4]) / Math.max(.01, b[4] - a[4])), r = wd * (.5 - .06 * Math.sin(Math.PI * clamp(s / L))) * o; return [lerp(a[0], b[0], q) + lerp(a[2], b[2], q) * r, lerp(a[1], b[1], q) + lerp(a[3], b[3], q) * r]; };
      const line = (o, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let k = 0; k <= 40; k++) g.lineTo(...at(L * k / 40, o)); g.stroke(); };
      g.lineCap = 'butt'; g.lineJoin = 'round'; g.save(); g.shadowColor = 'rgba(110,48,30,.3)'; g.shadowBlur = 12; g.shadowOffsetY = 6; g.fillStyle = COL[p]; g.beginPath(); for (let k = 0; k <= 40; k++) g.lineTo(...at(L * k / 40, 1)); for (let k = 40; k >= 0; k--) g.lineTo(...at(L * k / 40, -1)); g.fill(); g.restore(); g.save(); g.clip();
      g.fillStyle = CREAM; const per = wd * 1.5; for (let s = L % per - per * 2; s < L + per; s += per) { g.beginPath(); for (let k = 0; k <= 10; k++) { const o = k / 5 - 1; g.lineTo(...at(s + wd * .62 * (o + .35 * Math.sin(o * Math.PI)) , o)); } for (let k = 10; k >= 0; k--) { const o = k / 5 - 1; g.lineTo(...at(s + wd * .52 + wd * .62 * (o + .35 * Math.sin(o * Math.PI)), o)); } g.fill(); }
for (let m = -14; m <= 14; m++) { const o = m / 14, hi = .66 * Math.exp(-(((o + .38) / .2) ** 2)) + .12 * Math.exp(-(((o + .3) / .5) ** 2)), lo = .40 * o ** 4 + (o > 0 ? .22 * o * o : 0), q = o * (p ? -1 : 1); if (lo > .01) line(q, wd * .042, `rgba(84,10,34,${lo})`); if (hi > .01) line(q, wd * .042, `rgba(255,255,255,${hi})`); } g.restore();
    }
    const sq = clamp(st.vx * .012, -.16, .16), m = sprite('mallow', z * 1.3); if (!m) return; g.save(); g.translate(x, y); g.rotate(clamp(st.x / w * .5, -.3, .3)); g.scale(1 + Math.abs(sq), 1 - Math.abs(sq) * .7); g.drawImage(m, -z * .65, -z * .65, z * 1.3, z * 1.3);
    face(g, 0, z * .02, z * 1.04, st.held ? 'wow' : Math.abs(st.vx) > 5 ? 'laugh' : 'calm', clamp(st.x / 40, -1, 1), 0, wink); g.restore();
  }
  const still = (name, size, draw) => { const c = canvas(size * 2, size * 2), g = c.getContext('2d'); g.scale(2, 2); g.imageSmoothingQuality = 'high'; const put = (n, z = size, dx = 0, dy = 0) => img[n] && g.drawImage(img[n], (size - z) / 2 + dx, (size - z) / 2 + dy, z, z); draw ? draw(g, put, size) : put(name); return c.toDataURL(); };

  return { load, mount, layout, place, outer, frame, event, bar, reset, pick, face, splat, hero, still, uv, xy, strand, COL, DEEP, PALE, FAR, PV, PH,
    get G() { return G; }, set calm(v) { calm = v; }, get calm() { return calm; }, set meters(v) { meters = v; }, flight(goal, flip) { for (const f of flights) if (!f.goal) { f.goal = goal[f.p]; f.flip = flip && f.p !== view; } }, half: (x, y) => uv(x, y)[0] > 4.5, cellAt, get moving() { return flights.length + bits.length + rings.length + words.length > 0 || jolt > .02; }, get wink() { return wink; }, slip(ms) { slip += ms; } };
})();
