// ===== SFX: every sound effect and all the music, made in code with WebAudio (no audio files) =====
// SFX.init()                     from the first touch, and as often as you like after that: it starts the sound, or wakes it after a phone call.
//                                It also listens for later taps itself, because an iPhone doesn't count a finger going down, only one going up
// SFX.play(name, {n, v, me})     fire and forget. me: false = the other player's (quieter, duller; left out means yours). v = loudness 0..1.
//                                n: pop = which one in the cascade, 1 up; count, tick = the number showing; pull = rows moved;
//                                home, gold = how many you have home now (the chime grows); react = which one. All can be left out
// SFX.music('home'|'play'|'rush'|'extra'|null)   changes on the next beat; 'rush' carries on from the very note 'play' had reached
// SFX.on(bool)  SFX.musicOn(bool)   the two switches.   SFX.hold(bool)   page hidden: silent at once, and back again
// SFX.names, SFX.modes, SFX.stats(), SFX.loop(mode) -> seconds before the music repeats
// SFX.render(what, seconds, {n, me, v, raw, seed}) -> Promise<Float32Array>    for tests. what: 'pop', 'music:play', 'pop+home+music:rush',
//                                or a list of {at, play, n, me, v} and {at, music}. raw leaves the limiter out. The result carries .peak and .notes
// Nothing here throws. Before the first touch, or with no WebAudio at all, everything is silent.
//
// An effect is a short recipe in FX made of T (tone), N (noise) and S (a note from one of the small instruments in INST, which are worked
// out once in plain arithmetic and then only played back, so a busy moment stays cheap). Each play is one "voice", taken apart when its
// last source ends. Loudness is levelled in LV; tests/sfx_check.py measures it. Everything pitched belongs to F major.
const SFX = (() => {
  'use strict';
  const W = typeof window !== 'undefined' ? window : {}, DOC = typeof document !== 'undefined' ? document : null;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);          // MIDI note to Hz
  const num = (v, d, lo, hi) => { v = v == null ? NaN : +v; return v === v ? Math.min(hi, Math.max(lo, v)) : d; };
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const ms = () => W.performance ? performance.now() : Date.now();
  const quiet = p => { try { if (p && p.catch) p.catch(() => {}); } catch (_) {} };
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let dice = Math.random;                                    // tests swap in a seeded one
  const rnd = (a, b) => a + dice() * (b - a);

  // ---------- the instruments: worked out once every few notes; the notes between are the nearest one played faster or slower ----------
  function modal(r, sec, parts, knock, kf){                  // something struck: [Hz, level, seconds to die away] for each way it rings, and the knock itself
    const a = new Float32Array(Math.floor(sec * r)), rand = seeded(11);
    for (const [f, g, d] of parts){ if (f > r * .42) continue; const w = 2 * Math.PI * f / r, k = Math.pow(.001, 1 / (d * r)), c = 2 * k * Math.cos(w), q = k * k; let y1 = 0, y2 = -g * Math.sin(w) / k;
      for (let i = 0; i < a.length; i++){ a[i] += y1; const y = c * y1 - q * y2; y2 = y1; y1 = y; } }
    let y = 0; const n = Math.min(a.length, Math.floor(.012 * r)), s = 1 - Math.exp(-2 * Math.PI * kf / r); for (let i = 0; i < n; i++){ y += s * (rand() * 2 - 1 - y); a[i] += y * knock * 3 * Math.pow(1 - i / n, 2); }
    const e = Math.floor(.0008 * r); for (let i = 0; i < e; i++) a[i] *= .5 - .5 * Math.cos(Math.PI * i / e);      // felt and wood give a little: nothing starts in no time at all
    return {a, f: parts[0][0]};
  }
  function string(r, f, sec, o){                             // something plucked: a burst goes round and round a loop and dulls a little each time
    const N = Math.max(6, Math.round(r / f - o.dull)), b = new Float64Array(N), x = new Float64Array(N), rand = seeded(5), a = new Float32Array(Math.floor(sec * r)), true_ = r / (N + o.dull), g = Math.pow(.001, 1 / (true_ * o.ring));
    let y = 0, mean = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++){ y += o.soft * ((i / N < .5 ? 1 : -1) * .5 + (rand() * 2 - 1) - y); x[i] = y; }
    for (let i = 0; i < N; i++){ b[i] = x[i] - x[(i + Math.floor(N * o.at)) % N] * .9; mean += b[i] / N; } for (let i = 0; i < N; i++) b[i] -= mean;      // where along the string the finger is
    for (let i = 0, p = 0; i < a.length; i++){ const q = p + 1 === N ? 0 : p + 1, v = b[p]; a[i] = v; b[p] = g * ((1 - o.dull) * v + o.dull * b[q]); p = q; }
    for (const [bf, bq, bg] of o.body){ const w = 2 * Math.PI * bf / r, al = Math.sin(w) / (2 * bq), a0 = 1 + al, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0, b0 = al / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;      // the wooden box it sits on
      for (let i = 0; i < a.length; i++){ const v = a[i], z = b0 * (v - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = z; a[i] = v + z * bg; } }
    if (o.drive){ let pk = 0, u = 0, v = 0; const k = 1 - Math.exp(-2 * Math.PI * o.top / r); for (const x of a) pk = Math.max(pk, Math.abs(x)); for (let i = 0; i < a.length; i++){ u += k * (Math.tanh(a[i] / pk * o.drive) - u); v += k * (u - v); a[i] = v; } }      // a phone can't play the low note itself, only what grows on top of it: warm that up, and take the buzz off
    for (let i = 0; i < 70; i++) a[i] *= i / 70;
    return {a, f: true_};
  }
  function brush(r, sec, rise, lo, hi){ const n = Math.floor(sec * r), a = new Float32Array(n), rand = seeded(9), kl = 1 - Math.exp(-2 * Math.PI * hi / r), kh = 1 - Math.exp(-2 * Math.PI * lo / r); let y = 0, x = 0, z = 0, w = 0;
    for (let i = 0; i < n; i++){ const t = i / n; y += kl * (rand() * 2 - 1 - y); x += kl * (y - x); w += kl * (x - w); z += kh * (w - z); a[i] = (w - z) * (t < rise ? t / rise : Math.pow(1 - (t - rise) / (1 - rise), 2.4)); } return {a, f: hz(60)}; }
  const INST = {                                             // lo, hi: the lowest and highest note made; gap: how far apart
    mar: {lo: 53, hi: 93, gap: 5, make: (r, f) => { const d = Math.pow(440 / f, .55); return modal(r, .95, [[f, 1, 1.05 * d], [f * 3.98, .17, .2 * d], [f * 9.6, .035, .05]], .1, 1500); }},      // rosewood bars and a yarn mallet
    jar: {lo: 65, hi: 101, gap: 6, make: (r, f) => modal(r, 1.3, [[f, .7, 1.5], [f * 1.0035, .4, 1.2], [f * 2.32, .13, .5], [f * 4.25, .05, .2]], .03, 3000)},      // a spoon on a glass sweet jar
    piz: {lo: 50, hi: 90, gap: 5, make: (r, f) => string(r, f, .6, {dull: .5, ring: .75, soft: .5, at: .22, body: [[290, 3, .9], [510, 4, .7]]})},
    bas: {lo: 33, hi: 53, gap: 5, make: (r, f) => string(r, f, .95, {dull: .42, ring: 1.5, soft: .16, at: .14, body: [[230, 1.6, 1], [430, 2, 1.2]], drive: 1.5, top: 900})},
    blk: {lo: 67, hi: 97, gap: 10, make: (r, f) => modal(r, .16, [[f, 1, .11], [f * 2.43, .4, .06], [f * 3.9, .14, .035]], .25, 2200)},      // a wooden spoon on the counter
    cdy: {lo: 86, hi: 98, gap: 6, make: (r, f) => modal(r, .09, [[f, .8, .045], [f * 1.59, .45, .035], [f * .39, .8, .07], [f * 2.7, .14, .02]], .2, 3000)},      // boiled sweets knocking together
    swp: {lo: 60, hi: 60, gap: 1, make: r => brush(r, .2, .22, 900, 5200)},
    tic: {lo: 60, hi: 60, gap: 1, make: r => brush(r, .05, .04, 1300, 6500)},
  };
  const bank = {};
  function samp(c, name, m){
    const I = INST[name], z = Math.min(I.hi, Math.max(I.lo, I.lo + Math.round((m - I.lo) / I.gap) * I.gap)), k = name + z + '@' + c.sampleRate; if (bank[k]) return bank[k];
    const {a, f} = I.make(c.sampleRate, hz(z)), tail = Math.floor(a.length * .2); let pk = 0; for (const x of a) pk = Math.max(pk, Math.abs(x));
    for (let i = 0; i < a.length; i++) a[i] *= .98 / pk * Math.min(1, (a.length - 1 - i) / tail);
    const b = c.createBuffer(1, a.length, c.sampleRate); b.getChannelData(0).set(a); return bank[k] = {b, f};
  }

  // ---------- one kit per context: buses, limiter, a small tiled room ----------
  const WAVES = {                                            // how strong each harmonic is, the note itself first
    soft: [1, .3, .14, .06, .03],
    horn: [1, .62, .5, .3, .2, .12, .08, .05],
    rub: [1, .8, .7, .6, .5, .42, .35, .3, .25, .2, .17, .14, .12, .1, .08, .06],      // taut rubber, all buzz: the filters shape it
  };
  const shared = {};                                         // noise and the room, made once per sample rate
  function buffers(c){
    const r = c.sampleRate; if (shared[r]) return shared[r];
    const mk = (s, ch) => c.createBuffer(ch, Math.floor(s * r), r), rand = seeded(7), noise = mk(1.7, 1), w = noise.getChannelData(0), ir = mk(.5, 2); for (let i = 0; i < w.length; i++) w[i] = rand() * 2 - 1;
    for (let ch = 0; ch < 2; ch++){ const d = ir.getChannelData(ch), n = d.length; let y = 0;      // close walls, warm, gone in half a second
      for (let i = 0; i < n; i++){ const t = i / n; y += (.5 * Math.pow(1 - t, 2) + .08) * (rand() * 2 - 1 - y); d[i] = y * .5 * Math.exp(-5.5 * t) * Math.min(1, i / (.006 * r)) * (1 - t); }
      for (const [at, g] of [[.009, .3], [.016, -.2], [.027, .14]]) d[Math.floor((at + ch * .0023) * r)] += g; }
    return shared[r] = {noise, ir};
  }
  let guard = null;
  function guardCurve(){                                     // the last stop: straight up to 0.7, then bends, never past 0.95
    if (guard) return guard; const n = 2049; guard = new Float32Array(n);
    for (let i = 0; i < n; i++){ const x = (i / (n - 1) * 2 - 1) * 2, v = Math.abs(x); guard[i] = Math.sign(x) * (v < .7 ? v : .7 + .25 * Math.tanh((v - .7) / .25)); }
    return guard;
  }
  const MAKEUP = .68;                                        // undoes the gain a compressor adds by itself (measured by the test)
  function kit(c, raw){
    const g = v => { const n = c.createGain(); n.gain.value = v; return n; }, K = {c, b: buffers(c), waves: {}, fx: g(1), mus: g(1), verb: g(1), master: g(1), off: false, vs: new Set(), last: {}, live: null, leaving: new Set()};
    const hp = f => { const n = c.createBiquadFilter(); n.type = 'highpass'; n.frequency.value = f; return n; }, wetCut = hp(260), low = hp(50), conv = c.createConvolver();
    conv.buffer = K.b.ir; K.verb.connect(wetCut); wetCut.connect(conv); conv.connect(K.master); K.fx.connect(K.master); K.mus.connect(K.master); K.master.connect(low);
    if (raw){ low.connect(c.destination); return K; }
    const comp = c.createDynamicsCompressor(), P = {threshold: -10, knee: 8, ratio: 8, attack: .003, release: .16}; for (const k in P) comp[k].value = P[k];
    const pre = g(.5 * MAKEUP), clip = c.createWaveShaper(); clip.curve = guardCurve();
    low.connect(comp); comp.connect(pre); pre.connect(clip); clip.connect(c.destination);
    return K;
  }

  // ---------- voices ----------
  let V = null;                                              // the voice being built (a recipe runs start to finish in one go)
  function free(v){
    if (v.dead) return; v.dead = true; v.home.delete(v);
    for (const s of v.src){ s.onended = null; try { s.stop(); } catch (_) {} }
    for (const n of v.n) try { n.disconnect(); } catch (_) {}
    v.n = v.src = [];
  }
  function glide(p, to, t, tau){ const v = p.value; p.cancelScheduledValues(0); p.setValueAtTime(v, t); p.setTargetAtTime(to, t, tau); }   // from wherever it is now, so no jump
  function cutoff(v){ try { glide(v.out.gain, 0, v.c.currentTime, .005); } catch (_) {} v.home.delete(v); setTimeout(() => free(v), 50); }      // out in a few milliseconds, then taken apart
  const keep = n => { V.n.push(n); return n; };
  function start(s, t, end, off){ const v = V; v.src.push(s); v.n.push(s); v.left++; s.onended = () => { if (--v.left <= 0) free(v); }; off == null ? s.start(t) : s.start(t, off); s.stop(end); }
  function path(p, s, t){                                    // a value, or [from, to, seconds, to, seconds…] on exponential ramps
    const one = typeof s === 'number'; p.value = one ? s : s[0];      // set now as well: browsers read the old value for the first few samples
    p.setValueAtTime(p.value, t); if (!one) for (let i = 1; i < s.length; i += 2){ t += s[i + 1]; p.exponentialRampToValueAtTime(s[i], t); }
  }
  const low = s => { const k = V.k; return k === 1 ? s : typeof s === 'number' ? s * k : s.map((x, i) => i && i % 2 === 0 ? x : x * k); };      // the other player's sounds are a fourth lower
  // filters (lp, hp, bp, with q) > beat (am: [Hz path, depth]) > envelope (a rise, h hold, d fall, g level)
  function chain(o, t){
    const c = V.c, a = o.a == null ? .002 : o.a, h = o.h || 0, d = o.d == null ? .1 : o.d, pk = o.g == null ? .3 : o.g, G = keep(c.createGain()), g = G.gain, end = t + a + h + d + .01; let head = G;
    g.value = 0; g.setValueAtTime(0, t); g.linearRampToValueAtTime(pk, t + a); if (h) g.setValueAtTime(pk, t + a + h);      // 0 from the outset: a new gain is 1, and one sample of that is a click
    g.exponentialRampToValueAtTime(pk * .001, t + a + h + d); g.linearRampToValueAtTime(0, end - .004); G.connect(V.in);
    if (o.am){ const m = keep(c.createGain()), l = c.createOscillator(), x = keep(c.createGain()); m.gain.value = 1 - o.am[1] / 2; x.gain.value = o.am[1] / 2; path(l.frequency, o.am[0], t); l.connect(x); x.connect(m.gain); start(l, t, end); m.connect(head); head = m; }
    for (const [k, type] of [['bp', 'bandpass'], ['hp', 'highpass'], ['lp', 'lowpass']]) if (o[k]){ const f = keep(c.createBiquadFilter()); f.type = type; f.Q.value = o.q == null ? .8 : o.q; path(f.frequency, low(o[k]), t); f.connect(head); head = f; }
    return {head, end};
  }
  function T(o){                                             // tone: w wave, f pitch path, two: a pair ± cents apart, vib: [Hz path, cents path]
    const c = V.c, t = V.t + (o.t || 0), {head, end} = chain(o, t), w = o.w || 'sine';
    for (const ct of o.two ? [-o.two, o.two] : [0]){
      const s = c.createOscillator(), H = WAVES[w]; if (H) s.setPeriodicWave(V.K.waves[w] = V.K.waves[w] || c.createPeriodicWave(new Float32Array(H.length + 1), new Float32Array([0, ...H]))); else s.type = w;
      path(s.frequency, low(o.f), t); if (ct) s.detune.value = ct;
      if (o.vib){ const l = c.createOscillator(), x = keep(c.createGain()); path(l.frequency, o.vib[0], t); path(x.gain, o.vib[1], t); l.connect(x); x.connect(s.detune); start(l, t, end); }
      s.connect(head); start(s, t, end);
    }
  }
  function N(o){ const s = V.c.createBufferSource(), t = V.t + (o.t || 0), {head, end} = chain(o, t); s.buffer = V.K.b.noise; s.loop = true; s.connect(head); start(s, t, end, rnd(0, 1.5)); }      // noise
  function S(name, t, m, g, d, bend){                        // a note on one of the instruments; d: damped after so long; bend: [semitones away at the start, seconds to arrive]
    m += V.k === 1 ? 0 : -5; const c = V.c, z = samp(c, name, m), s = c.createBufferSource(), G = keep(c.createGain()), k = hz(m + rnd(-.05, .05)) / z.f; t += V.t; s.buffer = z.b; G.gain.value = g; s.connect(G); G.connect(V.in);
    if (bend) path(s.playbackRate, [k * Math.pow(2, bend[0] / 12), k, bend[1]], t); else s.playbackRate.value = k;
    let end = t + z.b.duration / k * (bend && bend[0] < 0 ? 1.1 : 1); if (d && t + d + .12 < end){ end = t + d + .12; G.gain.setValueAtTime(g, t + d); G.gain.setTargetAtTime(0, t + d, .022); } start(s, t, end);
  }

  // ---------- what the kitchen is made of (t, then pitch, then level) ----------
  const bubble = (t, f, g, k, d) => T({t, f: [f, f * (k || 1.9), d || .045], a: .002, h: (d || .045) * .4, d: (d || .045) * 1.1, g});      // a bubble closes: the pitch runs up
  const bloop = (t, f, g, s) => { for (const [w, k, l] of [['soft', 1, 1], ['sine', 2.02, .3]]) T({t, w, f: [f * k * 1.25, f * k, s * .18, f * k * 1.2, s * .3, f * k * 2.7, s * .55], a: .006, h: s * .7, d: s * .55, g: g * l}); };   // something round goes under
  const thud = (t, f, g, d) => T({t, w: 'soft', f: [f, f * .45, d * .6], a: .002, d, g});
  const snap = (t, g, f) => N({t, a: .0008, d: .022, g, bp: f || 1900, q: .7});
  const splash = (t, g, d, f) => N({t, a: .004, d, g, bp: [f, f * .32, d * .8], q: .6});
  const spoon = (t, m, g) => S('blk', t, m, g), sweet = (t, m, g) => S('cdy', t, m, g), mar = (t, m, g, d) => S('mar', t, m, g, d), jar = (t, m, g, d) => S('jar', t, m, g, d), piz = (t, m, g, d, b) => S('piz', t, m, g, d, b);
  const horn = (t, m, g, h, o) => T(Object.assign({t, w: 'horn', two: 5, f: hz(m), a: .018, h, d: .16, g, lp: [700, 2000, .04, 1200, .15]}, o));
  // stretching taffy: a buzzing string heard through a mouth that opens as it gets longer, sticking and slipping on the way
  const rubber = (t, f, a, h, d, g, mouth, stick) => { for (const [k, l] of [[1, 1], [2.35, .5]]) T({t, w: 'rub', f, a, h, d, g: g * l * 2.4, bp: mouth.map((x, i) => i && i % 2 === 0 ? x : x * k), q: 3.6, am: stick ? [stick, .55] : null}); };
  const THEM = Math.pow(2, -5 / 12);
  const SCALE = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93, 96];      // five notes to the octave, so any two of them agree with the tune

  // ---------- the effects ----------
  // [level, echo, level when it is the other player's]
  const LV = {
    tap: [0.673, 0, 0.31], join: [0.49, 0.2, 0.217], react: [0.436, 0.06, 0.208], lift: [0.455, 0, 0.224], swap: [1.08, 0.02, 0.5], nope: [0.514, 0.02, 0.278], robbed: [0.638, 0.06, 0.288], pop: [0.346, 0.05, 0.152], made: [0.431, 0.2, 0.19],
    roll: [0.649, 0.06, 0.358], fizz: [0.369, 0.06, 0.241], swirl: [0.386, 0.18, 0.159], pull: [0.489, 0.03, 0.224], full: [0.422, 0.1, 0.181], yank: [0.562, 0.08, 0.265], home: [0.41, 0.12, 0.176], gold: [0.465, 0.2, 0.204], golden: [0.511, 0.25, 0.228],
    count: [0.427, 0.08, 0.19], go: [0.352, 0.12, 0.167], tick: [0.756, 0.03, 0.492], time: [0.653, 0.15, 0.303], shuffle: [0.988, 0.06, 0.604], win: [0.393, 0.14, 0.187], lose: [0.675, 0.14, 0.321], level: [0.454, 0.14, 0.188],
  };
  const BIG = {win: 2.3, lose: 2.1, level: 1.4, time: .7, gold: .8, home: .3, yank: .3, golden: .7, go: .2};      // the music steps back for these (seconds), and they are never cut short to make room
  const FX = {
    tap(){ spoon(0, 82 + rnd(-1, 1), .5); bubble(.003, 520, .2); snap(0, .5, 2600); },
    join(){ spoon(0, 72, .5); spoon(.13, 73, .55); [[.3, 89, .4], [.385, 84, .3], [.47, 89, .2], [.57, 84, .1]].forEach(([t, m, g]) => jar(t, m, g)); mar(.3, 77, .35); mar(.42, 81, .35); },      // two knocks and the bell over the shop door
    react(n){ const k = Math.pow(2, [0, 2, 4, 7, 9, 12][n % 6] / 12) * rnd(.98, 1.02); bubble(0, 330 * k, .5, 1.8, .06); bubble(.085, 470 * k, .55, 2, .07); mar(.09, SCALE[4 + n % 6], .2, .1); },
    lift(){ const k = rnd(.95, 1.06); bubble(0, 480 * k, .4, 1.5, .04); sweet(.002, 92, .16); },
    swap(){ const m = rnd(90, 92); N({a: .02, d: .07, g: .3, bp: [900, 1700, .08], q: 1}); sweet(0, m, .5); sweet(.055, m - 3.5, .55); },
    // your fingers come away sticky
    nope(){ const k = rnd(.95, 1.05); N({a: .001, d: .05, g: .7, lp: 1000}); T({w: 'soft', f: [430 * k, 165 * k, .08], a: .002, h: .02, d: .09, g: .8}); rubber(.1, [135 * k, 250 * k, .1], .03, .03, .06, .6, [480, 1050, .1], [52, 90, .1]); snap(.215, .7, 1600); bubble(.213, 330 * k, .3, 1.5, .03); },
    robbed(){ const k = rnd(.97, 1.03); N({a: .05, d: .11, g: .45, bp: [700, 2300, .07, 900, .09], q: 1.2}); T({w: 'soft', f: [1100 * k, 520 * k, .16], a: .02, h: .04, d: .12, g: .32}); spoon(.17, 71, .55); },
    // three sweets burst, a breath apart, and the first one rings (with a different soft note under it each time)
    pop(n, me){ const i = Math.min(SCALE.length - 1, n + (me ? 2 : 3)), m = SCALE[i], f = hz(m) * rnd(.96, 1.04), hi = Math.max(0, i - 8); if (hi) V.out.gain.value *= 1 - hi * .045; if (V.dull) V.dull.frequency.value = Math.max(950, f); mar(0, m, .75, .2); mar(.002, SCALE[i - 1 - Math.floor(rnd(1, 3.99))], .2, .12); bubble(0, f * .62, .5, 2.1, .035); snap(0, 1.5, rnd(2500, 3000)); bubble(.03 + rnd(0, .008), f * .8, .26, 1.9, .03); bubble(.06 + rnd(0, .012), f * .95, .2, 1.9, .03); if (n > 3) jar(.004, m + 12, .1, .12); },
    made(){ [81, 84, 89].forEach((m, i) => jar(i * .05, m, .26 + i * .1)); mar(.1, 77, .4); N({a: .08, d: .12, g: .34, bp: [1800, 4200, .12], q: 1.2}); sweet(.1, 94, .2); },
    roll(){ spoon(0, 72, .8); thud(0, 280, .4, .07); N({a: .03, h: .3, d: .16, g: 1.5, bp: [260, 620, .3, 330, .2], q: .8, am: [[12, 27, .3, 18, .2], .85]}); T({w: 'rub', f: [70, 118, .3, 84, .2], a: .04, h: .3, d: .16, g: .85, bp: [420, 760, .3, 480, .2], q: 1.4, am: [[12, 27, .3, 18, .2], .8]});
      [.085, .155, .215, .27, .325, .385, .455].forEach((t, i) => spoon(t, 69 + (i % 2) * 3 + rnd(-1, 1), .26)); spoon(.53, 67, .5); thud(.53, 230, .3, .1); },
    fizz(){ bubble(0, 300, .9, 3, .045); thud(0, 240, .6, .09); snap(.002, .5, 1500); N({t: .008, a: .008, h: .07, d: .42, g: 1.15, bp: [2300, 3700, .3], q: .6, am: [[70, 34, .4], .7]});
      for (let i = 0; i < 7; i++) bubble(.05 + i * .055 + rnd(0, .03), rnd(480, 1050), .34 * (1 - i * .09), 1.8, .035); },
    swirl(){ bubble(0, 300, .5, 2.2, .05); N({a: .3, h: .1, d: .25, g: .7, bp: [380, 2100, .5, 900, .2], q: 2.4, am: [[6, 17, .5], .8]}); T({w: 'soft', f: [196, hz(77), .5], a: .15, h: .32, d: .1, g: .22, vib: [[7, 15, .5], [90, 40, .5]]});
      [0, 2, 3, 5, 6, 7, 8, 10].forEach((k, i) => { jar(.03 + i * .06, SCALE[k] + 0, .16 + i * .02, .3); mar(.03 + i * .06, SCALE[k], .22 + i * .02, .15); }); [77, 81, 84].forEach(m => mar(.53, m, .4)); jar(.53, 89, .4); bubble(.53, 420, .5, 2.4, .05); },
    // toward you it stretches up, away from you it sags; n is how many rows
    pull(n, me){ const k = Math.pow(1.12, Math.min(4, n) - 1), d = .15 + .035 * Math.min(4, n), j = rnd(.96, 1.05), lo = 150 * j, hi = 270 * j * k;
      if (me){ rubber(0, [lo, lo * 1.12, d * .4, hi, d * .6], .02, d * .7, .1, .8, [430, 620, d * .4, 1250, d * .6], [38, 74, d]); bubble(d + .015, 300 * j * k, .42, 1.8, .05); }
      else { rubber(0, [hi, hi * .9, d * .4, lo * .8, d * .6], .02, d * .7, .1, .8, [1000, 760, d * .4, 400, d * .6], [66, 34, d]); thud(d + .015, 230 * j, .4, .08); } },
    full(){ [65, 69, 72, 77].forEach((m, i) => piz(i * .06, m, .5 + i * .06, i < 3 ? .09 : 0, [-1, .03])); rubber(0, [98, 220, .24], .05, .17, .08, .35, [400, 1100, .24], [30, 60, .24]); jar(.24, 84, .5, .45); jar(.3, 89, .3, .45); mar(.24, 77, .5); },      // wound up tight, then it pings
    yank(n, me){ const j = rnd(.97, 1.04), w = me ? [118 * j, 150 * j, .1, 430 * j, .16] : [380 * j, 330 * j, .1, 105 * j, .16];
      rubber(0, w, .025, .21, .05, .95, me ? [380, 560, .1, 1700, .16] : [1300, 900, .1, 380, .16], me ? [34, 92, .26] : [80, 34, .26]);
      snap(.27, 1.9, 2100); thud(.27, 330, .95, .13); T({t: .275, w: 'soft', f: me ? [hz(65), hz(65) * .96, .35] : [hz(60), hz(60) * .92, .35], a: .003, d: .42, g: .6, vib: [[19, 11, .4], [330, 20, .4]]}); if (me) mar(.275, 77, .4); },      // and it twangs
    // under it goes; then a little chime, longer the more you have
    home(n, me){ thud(0, 260, .6, .1); splash(.004, .7, .24, 1500); bloop(.02, me ? 205 : 285, .95, .17); bubble(.2, 360, .3, 1.8, .05); bubble(.27, 480, .2, 1.8, .045); bubble(.335, 600, .12, 1.8, .04);
      if (me) [77, 81, 84, 89, 93].slice(0, Math.min(5, 3 + (n > 2) + (n > 4))).forEach((m, i) => { mar(.17 + i * .075, m, .5); jar(.17 + i * .075, m, .16 + i * .03); }); else { mar(.2, 77, .45, .3); mar(.31, 74, .45, .4); } },
    gold(n, me){ thud(0, 260, .7, .11); splash(.004, .8, .32, 1700); bloop(.02, me ? 190 : 265, 1, .2); [.24, .31, .38, .45].forEach((t, i) => bubble(t, 340 + i * 110, .3 - i * .05, 1.8, .05));
      if (me){ [65, 69, 72].forEach(m => horn(.19, m, .1, .34, {d: .4})); [77, 81, 84, 89, 84, 89, 93, 96].forEach((m, i) => { jar(.19 + i * .068, m, .3); mar(.19 + i * .068, m, .42); }); } else [82, 79, 77].forEach((m, i) => { mar(.22 + i * .11, m, .45, .4); jar(.22 + i * .11, m, .12); }); },
    golden(){ [53, 60, 64, 69].forEach(m => horn(0, m, .075, .3, {a: .3, d: .55, lp: [500, 1500, .4, 700, .5]})); [65, 69, 72, 76, 77, 81, 84, 89, 93].forEach((m, i) => jar(i * .055, m, .16 + i * .024)); mar(.45, 77, .4); mar(.45, 84, .4); },
    count(n){ const m = [72, 76, 74, 72][n > 3 ? 3 : n]; spoon(0, 79, .5); mar(0, m, .8, .3); piz(0, m - 12, .5, .3); },
    go(){ bubble(0, 330, .8, 2.8, .05); snap(0, .5, 1700); [65, 69, 72, 77].forEach(m => { mar(.012, m, .42); horn(.012, m, .09, .14); }); jar(.012, 89, .3); jar(.09, 93, .2); },
    tick(n){ const hot = n && n < 4; spoon(0, n % 2 ? 80 : 84, n % 2 ? .8 : .6); if (hot) mar(0, n % 2 ? 72 : 77, .32, .08); },
    time(){ thud(0, 300, .6, .09); for (const [k, g, d] of [[1, .4, .45], [1.52, .2, .35], [2.03, .16, .3], [2.76, .08, .2]]) T({f: hz(84) * k, a: .002, h: .5, d, g, am: [[15, 13, .5], .8]}); N({a: .002, h: .5, d: .1, g: .12, bp: 2100, q: 1, am: [[15, 13, .5], .95]}); },      // the kitchen timer
    shuffle(){ for (let i = 0; i < 22; i++) sweet(i * .029 + rnd(0, .02), rnd(84, 95), rnd(.22, .4) * (1 - i * .02)); [0, .19, .38].forEach((t, i) => N({t, a: .05, d: .14, g: .95 - i * .15, bp: [600, 1300, .06, 560, .12], q: .8})); spoon(.66, 72, .35); thud(.66, 260, .22, .09); },
    // the shop's own fanfare: three quick, one long, a skip, and the whole kitchen on the last
    win(){ const hit = (t, ms_, h, g) => { ms_.forEach(m => { horn(t, m, .13 * g, h); mar(t, m + (m < 65 ? 12 : 0), .34 * g); }); }; const e = .115;
      for (let i = 0; i < 3; i++) hit(i * e, [69, 72], .04, .8); hit(3 * e, [65, 69, 72, 77], .2, 1); S('bas', 3 * e, 41, .6, .3); hit(6 * e, [67, 70, 74], .1, .85); S('bas', 6 * e, 48, .6, .12); hit(7.5 * e, [67, 70, 76, 79], .08, .9);
      hit(9 * e, [65, 69, 72, 77, 81], .62, 1); S('bas', 9 * e, 41, .8); for (let i = 1; i < 9; i++) mar(9 * e + i * .072, i % 2 ? 77 : 81, .26); [77, 81, 84, 89, 93, 96].forEach((m, i) => jar(9 * e + .06 + i * .07, m, .26)); snap(9 * e, .4, 2600);
      bubble(9 * e + .78, 300, .7, 2.8, .05); S('bas', 9 * e + .78, 41, .5); mar(9 * e + .78, 77, .5); piz(9 * e + .78, 65, .5); },
    // three steps down, the taffy droops, and two small notes say never mind
    lose(){ [[0, 72], [.25, 70], [.5, 69]].forEach(([t, m]) => { piz(t, m, .6, .2); mar(t, m - 12, .4, .25); horn(t, m, .1, .1, {lp: 1100}); });
      T({t: .75, w: 'horn', two: 5, f: [hz(67), hz(66.6), .2, hz(60), .55], a: .03, h: .5, d: .3, g: .22, lp: [1300, 900, .3, 420, .5], vib: [[5, 8, .7], [15, 70, .7]]}); piz(.75, 67, .5, .3); thud(1.42, 190, .35, .1);
      mar(1.62, 72, .45); mar(1.78, 77, .5); jar(1.78, 84, .13); [53, 57, 60].forEach(m => horn(1.6, m, .05, .2, {a: .06, d: .45, lp: 900})); },
    // a seesaw that won't settle
    level(){ [0, .16, .32, .48, .6, .7, .78].forEach((t, i) => { mar(t, i % 2 ? 79 : 72, .5, .14); spoon(t, i % 2 ? 84 : 76, .16); }); [58, 60, 65, 67].forEach(m => horn(.9, m, .1, .28, {a: .03, d: .4})); mar(.9, 79, .45); mar(.9, 72, .45); jar(.9, 84, .2); rubber(.5, [98, 175, .4], .15, .2, .1, .3, [400, 900, .4], [30, 66, .4]); },
  };
  const names = Object.keys(LV);

  // ---------- the music ----------
  // One tune, eight eighths to the bar, in sections of eight bars. Its idea is the game's: from the same note each pull goes a little further
  // than the last (a third, a fifth, a sixth, and at the end of the line an octave), and falls back in between.
  const TUNE = {
    A: 'F4 A4 . F4 . C5 . .|F4 D5 . C5 . A4 G4 .|G4 Bb4 . G4 . D5 . .|G4 E5 . D5 . C5 Bb4 .|A4 C5 . A4 . F5 . .|F5 . E5 . D5 C5 . A4|Bb4 . D5 . C5 . G4 E4|F4 . . F5 . . . .',
    a: 'F4 A4 . F4 . C5 . .|F4 D5 . C5 . A4 G4 .|G4 Bb4 . G4 . D5 . .|G4 E5 . D5 . C5 Bb4 .|D5 F5 . D5 . Bb4 . .|C5 F5 . C5 . A4 . .|Bb4 A4 G4 . C5 . E5 .|F5 . . C5 . F4 . .',
    B: 'D5 . . F5 . . D5 .|E5 . . G5 . . E5 .|C5 . . E5 . . G5 .|F5 . . . A4 . D5 .|Bb4 . D5 . F5 . . D5|E5 . . D5 . C5 . Bb4|A4 . C5 . . F5 . .|. . . . C5 . D5 E5',
    C: 'D4 . F4 . A4 . . .|. . A5 . . A5 G5 .|C4 . E4 . A4 . . .|. . G5 . . G5 E5 .|D4 . F4 . Bb4 . . .|. . F5 . . F5 C5 .|G4 . Bb4 . D5 . F5 .|E5 D5 C5 . Bb4 . G4 .',
    D: 'F4 A4 C5 A4 F5 C5 A4 C5|D5 C5 A4 C5 D5 . F5 .|G4 Bb4 D5 Bb4 G5 D5 Bb4 D5|E5 D5 Bb4 G4 C5 . E5 .|A4 C5 F5 C5 A5 F5 C5 F5|D5 F5 A5 F5 D5 . C5 .|Bb4 D5 F5 D5 E5 C5 G4 Bb4|A4 . F4 . F5 . . .',
    E: '. . F4 A4 . C5 D5 .|F5 . . . . . A4 .|. . F4 Bb4 . D5 F5 .|G5 . . . . . Bb4 .|. . G4 Bb4 . D5 F5 .|E5 . . . C5 . . .|F5 . C5 . A4 . F4 .|G4 . A4 . Bb4 . C5 E5',
    X: 'D4 . . F4 . . . .|. . . . . . . .|D4 . . G4 . . . .|. . . . . . . .|D4 . . A4 . . F4 .|. . . . . . A4 .|Bb4 . . A4 . . F4 .|E4 . . . . . . .',
    Y: 'D5 . . . . . . .|. . . . C5 . . .|Bb4 . . . . . . .|. . . . A4 . . .|G4 . . Bb4 . . D5 .|F5 . . E5 . . C5 .|A4 . . . . . . .|. . . . A4 . C5 .',
  };
  const REPLY = '. . . . . . C6 A5|. . . . . . . .|. . . . . . D6 Bb5|. . . . . . . .|. . . . . . A5 C6|. . . . . . . .|. . . . . . . .|. . . . . A5 C6 F6';      // a sweet jar answers in the gaps of A
  const TURNS = {A: 'F F Gm C7 F Dm Gm/C7 F', a: 'F F Gm C7 Bb FA Gm/C7 F', B: 'Bb C7 Am Dm Gm C7 F F/C7', C: 'Dm Dm Am Am Bb FA Gm C7', D: 'F F Gm C7 F Dm Gm/C7 F', E: 'F F Bb Bb Gm C7 F C7', X: 'Dm Dm Dm Dm Dm Dm Bb Am', Y: 'Dm Dm Bb Bb Gm F Am Am'};
  const CH = {F: [41, 57, 60, 65], FA: [45, 57, 60, 65], Gm: [43, 58, 62, 65], C7: [48, 58, 60, 64], Bb: [46, 58, 62, 65], Am: [45, 57, 60, 64], Dm: [38, 57, 62, 65]};      // [bass, three notes above]
  // the bass player's part: third and fifth of a chord, and a step that leads to the next root without rubbing against the chord above it
  const iv = (ch, d) => ch.some((x, i) => i && (x - ch[0] + 12) % 12 === d), third = ch => iv(ch, 3) ? 3 : 4, fifth = ch => iv(ch, 8) ? 8 : 7;
  const lead = (ch, to) => [-1, 2, 1, -2, -5].map(d => to + d).find(n => [0, 2, 4, 5, 7, 9, 11].includes((n - 5 + 24) % 12) && !ch.some((x, i) => i && [1, 11].includes(((x - n) % 12 + 12) % 12))) || to;
  const midi = s => { const m = /^([A-G])(b?)(\d)$/.exec(s); return m ? {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}[m[1]] - (m[2] ? 1 : 0) + 12 * (+m[3] + 1) : 0; };
  const read = s => s.split('|').map(b => b.split(' ').map(midi)), LINE = {}, reply = read(REPLY); for (const k in TUNE) LINE[k] = read(TUNE[k]);
  // a section: [which, who has the tune, bass, chords, jar answers]. bass: two = first and third beat, walk = all four, stop = the band only hits the first, beat = a heartbeat
  const PLAY = [['A', 'mar', 'two', 'oom', 0], ['a', 'mar', 'two', 'oom', 0], ['B', 'jar', 'two', 'off', 0], ['A', 'mar', 'walk', 'oom', 1], ['C', 'duo', 'two', 'oom', 0], ['D', 'mar', 'walk', 'oom', 0], ['E', 'piz', 'stop', 'stop', 0], ['B', 'mar', 'walk', 'off', 0], ['a', 'duo', 'walk', 'oom', 0]];
  const SONG = {                                             // swing: how late the second eighth of each beat falls
    home: {bpm: 92, swing: .22, level: .335, drum: .55, form: [['A', 'mar', 'two', 'roll', 0], ['B', 'jar', 'two', 'roll', 0], ['a', 'mar', 'two', 'oom', 0], ['C', 'duo', 'two', 'roll', 0]]},
    play: {bpm: 120, swing: .2, level: .221, drum: 1, form: PLAY},
    rush: {bpm: 144, swing: .16, level: .206, drum: 1.5, form: PLAY.map(([a, b, c, d, e]) => [a, b, c === 'stop' ? 'two' : 'walk', d === 'stop' ? 'oom' : d, e]), full: true},
    extra: {bpm: 126, swing: 0, level: .342, drum: 0, form: [['X', 'piz', 'beat', 'none', 0], ['Y', 'jar', 'beat', 'none', 0]]},
  };
  const NEXT = {play: 'rush'};                               // same form, so one takes over from the other in the middle of the tune
  const steps = q => q.form.length * 64, eighth = q => 30 / q.bpm, loop = m => own(SONG, m) ? steps(SONG[m]) * eighth(SONG[m]) : 0;
  const MIX = {mar: [.5, -.12], jar: [.36, .3], piz: [.58, .22], bas: [.52, 0], blk: [.42, -.35], swp: [.36, .3], tic: [.42, -.25]};      // level, and left or right

  function writeStep(P, q, i){                               // everything that begins on this eighth. P(instrument, note, level, damp after)
    const s = i % 8, bar = (i >> 3) % (q.form.length * 8), b = bar & 7, [sec, who, bass, comp, ans] = q.form[bar >> 3], turn = TURNS[sec].split(' '), at = (k, h) => { const c = turn[k & 7].split('/'); return CH[c[h && c[1] ? 1 : 0]]; };
    const ch = at(b, s > 3), st = eighth(q), D = q.drum, lean = s === 0 ? 1.08 : s % 2 ? .82 : s === 4 ? 1 : .92, m = LINE[sec][b][s], next = b < 7 ? at(b + 1, 0)[0] : CH.F[0], split = turn[b].includes('/');
    if (m){ const w = who === 'duo' ? m < 72 ? 'piz' : 'mar' : who; P(w, m, lean * (w === 'piz' ? 1.4 : 1)); if (q.full) P(w === 'jar' ? 'mar' : 'jar', w === 'jar' ? m : m + 12, lean * .42, .25); }      // in the last seconds everyone joins in
    if ((ans || q.full && sec === 'A') && reply[b][s]) P('jar', reply[b][s], .7);
    if (bass === 'two' || bass === 'stop'){ if (s === 0) P('bas', ch[0], 1, st * (bass === 'stop' ? 1.4 : 2.6)); if (s === 4 && bass === 'two') P('bas', split ? ch[0] : ch[0] + fifth(ch) - (ch[0] > 43 ? 12 : 0), .85, st * 2.2); if (s === 7 && b % 4 === 3 && bass === 'two') P('bas', lead(ch, next), .5, st * .7); }
    if (bass === 'walk' && s % 2 === 0){ const r = ch[0], w = split ? [r, r + third(ch), r, lead(ch, next)] : [r, r + third(ch), r + fifth(ch), lead(ch, next)]; P('bas', w[s / 2], s ? .82 : 1, st * 1.6); }
    if (bass === 'beat'){ if (s === 0) P('bas', ch[0], 1.1, st * .9); if (s === 1) P('bas', ch[0], .6, st * 1.2); if (s === 6 && b % 2) P('bas', ch[0] + (b === 7 ? 0 : 7), .45, st); }
    if (comp === 'oom' && (s === 2 || s === 6)) for (const x of ch.slice(1)) P('piz', x, .5, st * .8);
    if (comp === 'oom' && s === 7 && b % 2) P('piz', ch[2], .34, st * .6);
    if (comp === 'off' && s % 2) for (const x of s % 4 === 1 ? ch.slice(1, 3) : ch.slice(2)) P('piz', x, .42, st * .6);
    if (comp === 'stop' && s === 0) for (const x of ch.slice(1)) P('piz', x, .7, st);
    if (comp === 'roll'){ const k = [1, null, 2, 3, null, 2, 3, null][s]; if (k) P('mar', ch[k], .3); }
    if (D && !(comp === 'stop' && s)){ if (s === 2 || s === 6) P('swp', 60, D); const k = (s % 4 ? s % 4 === 3 ? .75 : 0 : .6) + (q.full && s % 2 === 0 ? .7 : 0); if (k) P('tic', 60, k * D); if (q.full && (s === 2 || s === 6)) P('blk', 81, 1.1); }
    if (D && b === 7 && bar % 16 === 15 && s > 3 && s !== 6) P('blk', [79, 84, 0, 76][s - 4], .9 * D);      // spoons on the counter to turn the corner
    if (bass === 'beat'){ if (s % 2 === 0) P('blk', s % 4 ? 74 : 79, s ? .75 : 1); else if (b > 5) P('blk', 86, .4); if (s === 0 && b % 4 === 3) P('swp', 60, .7); if (sec === 'Y' && s === 4 && b % 2 === 0) P('piz', ch[1] - 12, .9); }
  }
  function scene(K, mode, t0, i0){                           // the band, playing one mode from step i0 at time t0. K.live is the one playing, K.leaving the ones dying away
    const c = K.c, gain = v => { const n = c.createGain(); n.gain.value = v; return n; }, out = gain(SONG[mode].level), wet = gain(.13), bus = {}, all = [out, wet], S = {mode, vs: new Set()};
    let q = SONG[mode], i = i0, a = {i: i0, t: t0, st: eighth(q)}; const at = k => a.t + (k - a.i) * a.st;
    out.connect(K.mus); out.connect(wet); wet.connect(K.verb);
    for (const k in MIX){ let n = out; if (c.createStereoPanner){ n = c.createStereoPanner(); n.pan.value = MIX[k][1]; n.connect(out); all.push(n); } bus[k] = n; }
    const note = (t, name, m, g, damp) => { const z = samp(c, name, m), s = c.createBufferSource(), G = c.createGain(), k = hz(m) / z.f, v = {t, name, m, home: S.vs, src: [s], n: [s, G]}; let end = t + z.b.duration / k; g *= MIX[name][0] * rnd(.9, 1.06);
      s.buffer = z.b; s.playbackRate.value = k; G.gain.value = g; if (damp && t + damp + .15 < end){ end = t + damp + .15; G.gain.setValueAtTime(g, t + damp); G.gain.setTargetAtTime(0, t + damp, .028); }
      s.connect(G); G.connect(bus[name]); S.vs.add(v); if (K.log) K.log.push(v); s.onended = () => free(v); s.start(t); s.stop(end); };
    S.fill = (now, until) => { for (; at(i) < until; i++){ const t = at(i) + (i % 2 ? a.st * q.swing : 0); if (t >= now) writeStep((name, m, g, damp) => note(t + rnd(0, .005), name, m, g, damp), q, i); } };
    S.beat = t => { const k = a.i + 2 * Math.max(0, Math.ceil((t - a.t) / a.st / 2 - 1e-6)); return {t: at(k), i: k}; };      // the next beat from t
    S.drop = t => { for (const v of [...S.vs]) if (v.t >= t - .001){ v.unsaid = true; free(v); } };      // unwrite what was written past t
    S.turn = (to, B) => { S.drop(B.t); q = SONG[to]; S.mode = to; i = B.i; a = {i, t: B.t, st: eighth(q)}; out.gain.setTargetAtTime(q.level, B.t, .05); };
    S.clear = () => { for (const v of [...S.vs]) free(v); for (const n of all) try { n.disconnect(); } catch (_) {} K.leaving.delete(S); };
    S.end = (t, tau) => { out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, t, tau); S.done = t + tau * 8; K.leaving.add(S); };
    return S;
  }
  function change(K, to, now, from){                         // the one place the music changes, live or in a test
    const old = K.live; if ((old ? old.mode : null) === to) return;
    if (old && NEXT[old.mode] === to) return old.turn(to, old.beat(now + .05));
    let t = now + .06; if (old){ if (to){ t = old.beat(t).t; old.drop(t); old.end(t, .09); } else old.end(now, .22); }      // in step: the old notes ring on under the first new ones
    K.live = to ? scene(K, to, t, from || 0) : null;
  }
  function write(K, now, ahead){ if (K.live) K.live.fill(now, now + ahead); for (const s of [...K.leaving]) if (s.done < now) s.clear(); }

  // ---------- playing an effect: the same door for the game and for the tests ----------
  const MAXV = 12, SAME = 3;                                 // most effects at once, and most of one kind from one player
  function admit(K, name, o, t){
    const me = o.me == null ? true : !!o.me, n = Math.floor(num(o.n, name === 'pop' || name === 'pull' ? 1 : 0, name === 'pop' || name === 'pull' ? 1 : 0, 99)), v = num(o.v, 1, 0, 1), kind = name + (me ? '+' : '-'), id = kind + n, vs = K.vs;
    if (own(K.last, id) && t - K.last[id] < .03) return; K.last[id] = t;      // the very same thing twice in one frame is one sound
    const same = [...vs].filter(x => x.kind === kind); if (same.length >= SAME) cutoff(same[0]);
    if (vs.size >= MAXV){ const a = [...vs]; cutoff(a.find(x => !x.big && !x.me) || a.find(x => !x.big) || a[0]); }      // the oldest makes room, theirs before yours
    const c = K.c, L = LV[name], out = c.createGain(), x = {K, c, t, out, in: out, n: [out], src: [], left: 0, k: me ? 1 : THEM, name, kind, me, big: own(BIG, name), home: vs, dead: false};
    out.gain.value = L[me ? 0 : 2] * v * rnd(.94, 1.06); out.connect(K.fx);
    if (!me){ const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 950; f.Q.value = .4; f.connect(out); x.in = x.dull = f; x.n.push(f); }      // heard from across the slab
    if (L[1]){ const w = c.createGain(); w.gain.value = L[1]; out.connect(w); w.connect(K.verb); x.n.push(w); }
    vs.add(x); V = x; try { FX[name](n, me); } finally { V = null; } if (!x.left) free(x);
    if (x.big && K.live){ const g = K.mus.gain, len = BIG[name] * (me ? 1 : .5); glide(g, len > 1 ? .3 : .55, t, .03); g.setTargetAtTime(1, t + len, len > 1 ? .4 : .15); }
  }

  // ---------- the live side ----------
  const TICK = 140, AHEAD = .8;                              // music is written this far ahead (s), from a coarse timer (ms)
  let ctx = null, K = null, held = false, mode = null, fxOn = true, musOn = true, timer = 0, tried = -1e9, stuckAt = 0, stuckCt = -1, ready = false, mark = null;
  const hidden = () => !!(DOC && DOC.hidden);
  const safe = f => (...a) => { try { return f(...a); } catch (_) { V = null; } };
  const tend = safe(() => { if (ctx.state === 'running') write(K, ctx.currentTime, AHEAD); clock(); });
  function clock(){ const need = K && !K.off && (K.live || K.leaving.size); if (need && !timer) timer = setInterval(tend, TICK); if (!need && timer){ clearInterval(timer); timer = 0; } }
  function band(){                                           // start, change or end the music to match the mode and the switches
    const want = musOn && !K.off ? mode : null, now = ctx.currentTime; if (want === (K.live ? K.live.mode : null)) return clock();
    if (want){ change(K, want, now, !K.live && mark && mark.mode === want ? mark.i : 0); mark = null; write(K, now, AHEAD); } else change(K, null, now);
    clock();
  }
  const place = () => { if (K.live) mark = {mode: K.live.mode, i: K.live.beat(ctx.currentTime).i & ~7}; };      // to pick the tune up again at this bar
  function wipe(){ if (K.live){ K.live.clear(); K.live = null; } for (const s of [...K.leaving]) s.clear(); }
  function sync(){                                           // run or suspend, whichever is called for now
    if (!ctx) return; const g = K.master.gain, t = ctx.currentTime;
    if (!held && !hidden() && (fxOn || musOn)){
      if (K.off){ K.off = false; g.cancelScheduledValues(0); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + .05); }
      if (ctx.state !== 'running'){ tried = ms(); quiet(ctx.resume()); }
      band();
    } else if (!K.off){ K.off = true; g.cancelScheduledValues(0); g.setValueAtTime(0, t); place(); wipe(); for (const v of [...K.vs]) free(v); clock(); quiet(ctx.suspend()); }
  }
  function wake(){
    const AC = W.AudioContext || W.webkitAudioContext; if (held || hidden() || !AC) return;
    if (!ctx || ctx.state === 'closed'){
      try { if (W.navigator && navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (_) {}      // mixes with the player's own music and obeys the silent switch
      ctx = new AC(); K = kit(ctx);
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0);      // older iPhones want a sound inside the touch
      ctx.onstatechange = safe(() => { if (ctx.state === 'running') K.off ? quiet(ctx.suspend()) : tend(); else if (!K.off && ctx.state !== 'closed') quiet(ctx.resume()); });      // a quick hold and release can finish out of order
      warm();
    }
    const now = ms(), ct = ctx.currentTime;                  // after a phone call an iPhone can say "running" with its clock stopped
    if (ctx.state === 'running' && ct === stuckCt && now - stuckAt > 700 && !K.off) quiet(ctx.suspend().then(() => K.off ? 0 : ctx.resume()));
    if (ct !== stuckCt){ stuckCt = ct; stuckAt = now; }
    sync();
  }
  function warm(){                                           // work the instruments out one at a time between frames, so nothing waits for them mid-game
    const list = []; for (const k in INST) for (let m = INST[k].lo; m <= INST[k].hi; m += INST[k].gap) list.push([k, m]);
    const go = safe(() => { const x = list.shift(); if (x){ samp(ctx, x[0], x[1]); setTimeout(go, 25); } }); setTimeout(go, 60);
  }
  function init(){
    if (!ready && DOC){ ready = true; const look = safe(sync), P = {capture: true, passive: true}, go = safe(wake);
      for (const e of ['pointerup', 'touchend', 'click', 'keydown']) DOC.addEventListener(e, go, P);
      DOC.addEventListener('visibilitychange', look); W.addEventListener('pagehide', look); W.addEventListener('pageshow', look); }
    const ua = W.navigator && navigator.userActivation; if (!ctx && ua && !ua.hasBeenActive) return;      // called before any touch: the listeners will see to it
    wake();
  }
  function play(name, o){
    if (!ctx || K.off || !fxOn || !own(FX, name)) return;
    if (ctx.state !== 'running' && ms() - tried > 600) return;                 // it wouldn't sound soon: drop it
    admit(K, name, o && typeof o === 'object' ? o : {}, ctx.currentTime + .004);
  }
  function hold(v){ v = !!v; if (v === held) return; held = v; sync(); }
  function on(v){ fxOn = !!v; if (ctx && !fxOn){ for (const x of [...K.vs]) cutoff(x); glide(K.mus.gain, 1, ctx.currentTime, .2); } sync(); }
  function musicOn(v){ v = !!v; if (v === musOn) return; musOn = v; if (ctx && !K.off && !v){ place(); if (K.live) K.live.end(ctx.currentTime, .012); K.live = null; } sync(); }
  function music(m){ m = m || null; if (m && !own(SONG, m)) return; if (m !== mode) mark = null; mode = m; if (ctx && !K.off) band(); }

  function render(what, seconds, o){
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext, r = 44100, n = Math.ceil(num(seconds, 2, .05, 600) * r), q = 128, z = Math.round(.3 * r / q) * q, lead = z / r; o = o || {};      // the limiter needs a moment to settle
    const blank = () => { const a = new Float32Array(n); a.peak = 0; return a; };
    try {
      const list = Array.isArray(what) ? what : String(what).split('+').map(p => p.startsWith('music:') ? {music: p.slice(6)} : {play: p, n: o.n, me: o.me, v: o.v});
      const c = new OC(2, n + z, r), k = kit(c, o.raw), log = k.log = [], end = (n + z) / r, slots = new Map(), luck = seeded(num(o.seed, 1, 0, 1e9)), slot = t => { const f = Math.round(t * r / q); if (!slots.has(f)) slots.set(f, []); return slots.get(f); };
      for (const e of list) slot(lead + num(e.at, 0, 0, 600)).push(e); let t0 = lead; const tunes = list.some(e => e.music); if (tunes) for (; t0 < end; t0 += .14) slot(t0);
      const act = (f, es) => { const was = dice, now = f * q / r; dice = luck;
        try { for (const e of es){ if (e.play){ if (own(FX, e.play)) admit(k, e.play, e, now + .0005); } else if (!e.music || own(SONG, e.music)) change(k, e.music || null, now); } if (tunes) write(k, now, .8); } finally { dice = was; V = null; } };
      for (const [f, es] of [...slots].sort((x, y) => x[0] - y[0])) if (f * q < n + z) quiet(c.suspend(f * q / r).then(() => { try { act(f, es); } finally { c.resume(); } }));
      return c.startRendering().then(b => { const L = b.getChannelData(0), R = b.getChannelData(1), a = new Float32Array(n); let pk = 0; if (k.live) k.live.clear();
        for (let i = 0; i < n; i++){ const x = L[i + z], y = R[i + z]; a[i] = (x + y) / 2; pk = Math.max(pk, Math.abs(x), Math.abs(y)); } a.peak = pk; a.notes = log.filter(v => !v.unsaid && v.t - lead < n / r).map(v => ({t: v.t - lead, on: v.name, m: v.m})); return a; }, blank);
    } catch (_) { V = null; return Promise.resolve(blank()); }
  }
  const count = s => { let n = 0; for (const v of s) n += v.n.length; return n; };
  const stats = () => { const all = K ? [...K.leaving, ...(K.live ? [K.live] : [])] : []; return {state: ctx ? ctx.state : 'none', held, mode, playing: K && K.live ? K.live.mode : null, fx: K ? K.vs.size : 0, music: all.reduce((n, s) => n + s.vs.size, 0), nodes: K ? count(K.vs) + all.reduce((n, s) => n + count(s.vs), 0) : 0}; };
  return {names, modes: Object.keys(SONG), loop, init: safe(init), play: safe(play), music: safe(music), on: safe(on), musicOn: safe(musicOn), hold: safe(hold), render, stats};
})();
