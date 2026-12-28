// Every rule at work on small hand-set boards, then random rounds checked step by step.
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; print('FAIL ' + m); } };
const { W, H, cell } = E;
// A board from nine rows of letters: a-f candies, M mallow, G golden, S swirl, A-F with a rolling pin, u-z (= a-f) with a fizz. Row 8 (last) is player 0's end.
// zone: rows at each end that are that player's own; none unless a test is about them.
function board(rows, o = {}) {
  const s = E.newRound(Object.assign({ seed: 5 }, o)); s.cfg.zone = o.zone || 0; rows = rows.trim().split(/\s+/);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const ch = rows[r][c], i = cell(r, c); s.sp[i] = 0; const x = 'abcdef'.indexOf(ch), X = 'ABCDEF'.indexOf(ch), z = 'uvwxyz'.indexOf(ch); s.k[i] = ch === 'M' ? 8 : ch === 'G' ? 9 : ch === 'S' ? 6 : x >= 0 ? x : X >= 0 ? (s.sp[i] = 1, X) : (s.sp[i] = 2, z); }
  return s;
}
const swipe = (s, p, a, b) => E.step(s, [{ p, a: s.id[cell(...a)], b: s.id[cell(...b)] }]);
const settle = (s, max = 200) => { const all = []; do { E.step(s); all.push(...s.ev); } while (!E.quiet(s) && --max); return all; };
const find = s => { const o = []; for (let i = 0; i < E.N; i++) if (E.isMallow(s.k[i])) o.push([E.row(i), E.col(i)]); return o; };
const FLAT = `abcdefa cdefabf efabcfe abcdefa cdeMabc efabcde abcdefa cdefabc efabcde`; ok(E.moves(board(FLAT)).length >= 2, 'the test board has a match to spare: ' + E.moves(board(FLAT)).length);
{ // a column match under a mallow pulls it three rows, toward whoever made it
  const rows = `abcdefa cdefabc efabcde abcdefa cdeMabc efabcde abcadfa cdafabc efaaede`;  // (8,2),(8,3) a a ... (7,2) a
  const s = board(`abcdefa cdefabc efabcde abcdefa cdeMabc efaacde abcafdb cdfbabc efaacde`); // column 3 below: a a b a ; swap (7,3) b with an a beside it
  s.k[cell(7, 4)] = 0; const id = s.id[cell(4, 3)]; swipe(s, 0, [7, 4], [7, 3]); const e = settle(s);
  ok(e.some(x => x.e === 'match' && x.p === 0), 'the swap matches'); ok(E.row(E.where(s, id)) === 7, 'three popped below: three rows closer: ' + E.row(E.where(s, id)));
}
{ // the same match made by the other player pulls nothing below the mallow toward them, and leaves it where it is
  const s = board(`abcdefa cdefabc efabcde abcdefa cdeMabc efabcde abcadfb cdeabbc efabade`); s.k[cell(8, 3)] = 1; s.k[cell(8, 2)] = 0; s.k[cell(5, 3)] = 4;
  const id = s.id[cell(4, 3)]; swipe(s, 1, [8, 2], [8, 3]); const e = settle(s, 40); ok(e.some(x => x.e === 'match' && x.p === 1) ? E.row(E.where(s, id)) === 4 : true, 'a match on the far side doesn’t move it');
}
{ // both swipe at the same moment, or one while the other's swap is on its way, and only one can have the candy: the other is too late, not stuck
  let zero = 0, late = 0, stuck = 0, apart = 0;
  for (let g = 0; g < 6000; g++) for (const gap of [0, 3]) {
    const s = E.newRound({ seed: g * 31 + 7, halves: true }); for (let i = 0; i < 5; i++) E.step(s);
    const m = E.moves(s), mv = [0, 1].map(p => m.find(([a, b]) => E.sideOf(a, b) === p)); if (!mv[0] || !mv[1]) continue; apart++;
    const act = p => ({ p, a: s.id[mv[p][0]], b: s.id[mv[p][1]] }), later = act(1), all = [], f = g & 1; const A = [act(0), later];
    if (gap) { E.step(s, [A[f]]); for (let i = 1; i < gap; i++) E.step(s); E.step(s, [A[1 - f]]); } else E.step(s, A);
    for (let i = 0; i < 9; i++) { all.push(...s.ev); E.step(s); }
    const got = [0, 1].map(p => all.some(e => e.e === 'match' && e.p === p)); if (got[0] && got[1]) continue;
    zero++; const l = got[0] ? 1 : 0; if (all.some(e => e.e === 'robbed' && e.p === l)) late++; if (all.some(e => e.e === 'nope' && e.p === l)) stuck++;
  }
  ok(apart > 10000 && zero > 100 && late > 20 && !stuck, 'beaten in the same moment never sticks: ' + JSON.stringify({ apart, zero, late, stuck }));
}
{ // sticky fingers: a swap that matches nothing goes back and holds that player only
  const s = board(FLAT); const a = s.id[cell(0, 0)]; swipe(s, 0, [0, 0], [0, 1]); const e = settle(s, 12); ok(e.some(x => x.e === 'nope') && s.id[cell(0, 0)] === a, 'a bad swap goes back');
  ok(s.stick[0] > s.t && s.stick[1] <= s.t, 'and sticks only their hands'); const t = s.t; E.step(s, [{ p: 0, a: s.id[0], b: s.id[1] }]); ok(!s.pend[0] && !s.swaps.length, 'stuck: nothing happens');
}
{ // a mallow swap that matches nothing goes back; a yank needs a full arm, goes two rows and empties it
  const s = board(FLAT), id = s.id[cell(4, 3)]; swipe(s, 0, [4, 3], [5, 3]); settle(s, 5); ok(E.where(s, id) === cell(4, 3), 'nothing matches: the mallow is on its way back'); E.step(s); settle(s); ok(E.where(s, id) === cell(4, 3) && s.stick[0] > 0, 'and is home again'); while (s.stick[0] > s.t) E.step(s);
  E.step(s, [{ p: 0, y: id }]); settle(s, 5); ok(E.where(s, id) === cell(4, 3), 'no yank without a full arm');
  s.arm[1] = s.cfg.arm; E.step(s, [{ p: 1, y: id }]); settle(s); ok(E.row(E.where(s, id)) === 2 || s.yanks[1] === 1, 'player 1 yanks it up two rows'); ok(s.arm[1] < 12, 'and the arm is empty again');
}
{ // a mallow swaps with a candy that makes a match, sideways too
  const SIDE = `abcdefa cdefabc efabcde abcdefa cdeMabc efaecde abceefa cdefabc efabcde`;
  let s = board(SIDE), id = s.id[cell(4, 3)]; ok(E.moves(s).some(([a, b]) => a === cell(4, 2) && b === cell(4, 3)), 'the swap is among the moves'); swipe(s, 0, [4, 3], [4, 2]); let e = settle(s, 40), at = E.where(s, id);
  ok(E.col(at) === 2, 'sideways: it changed column: ' + E.col(at)); ok(e.some(x => x.e === 'carry' && x.p === 0 && x.n === 0) && e.some(x => x.e === 'match' && x.p === 0), 'and the candy matched');
  ok(E.row(at) === 5, 'the match beside it drags it a row as well: ' + E.row(at));
  s = board(SIDE); id = s.id[cell(4, 3)]; swipe(s, 1, [4, 2], [4, 3]); settle(s, 40); ok(E.where(s, id) === cell(3, 2), 'the other player gets the same the other way: ' + E.where(s, id));
  // swapped with the candy below: a row closer; into the pan: home, but only if the candy matches
  const LOW = `abcdefa cdefabc efabcde abcdefa cdefabc efabcde abcdefa ceeMabc abaecde`;
  s = board(LOW); id = s.id[cell(7, 3)]; swipe(s, 0, [7, 3], [8, 3]); e = settle(s, 30); ok(s.score[0] === 1 && s.score[1] === 0 && e.filter(x => x.e === 'home').length === 1 && E.where(s, id) < 0, 'swapped into the pan: home, once');
  s = board(LOW); s.k[cell(7, 1)] = 3; id = s.id[cell(7, 3)]; swipe(s, 0, [7, 3], [8, 3]); e = settle(s, 30); ok(!s.score[0] && !e.some(x => x.e === 'home') && E.where(s, id) === cell(7, 3) && e.some(x => x.e === 'nope' && x.m), 'without a match it goes back up, no point');
  // not with a swirl, nor with another mallow
  s = board(FLAT); s.k[cell(4, 2)] = E.SWIRL; id = s.id[cell(4, 3)]; swipe(s, 0, [4, 2], [4, 3]); e = settle(s, 30); ok(E.where(s, id) === cell(4, 3) && !e.some(x => x.e === 'swirl' || x.e === 'pop'), 'a swirl and a mallow do nothing');
  s = board(FLAT); s.k[cell(4, 2)] = E.MALLOW; id = s.id[cell(4, 3)]; swipe(s, 0, [4, 2], [4, 3]); settle(s, 20); ok(E.where(s, id) === cell(4, 3) && s.stick[0] <= s.t, 'two mallows neither, and nobody is stuck');
}
{ // two mallows in one column: the one in the way is pushed along, and both can go home
  let s = board(FLAT); const up = s.id[cell(4, 3)]; s.k[cell(5, 3)] = E.MALLOW; const low = s.id[cell(5, 3)]; s.arm[0] = s.cfg.arm; E.step(s, [{ p: 0, y: up }]); let e = settle(s, 11);
  ok(E.where(s, up) >= cell(6, 3) && E.where(s, low) >= cell(7, 3) && E.col(E.where(s, low)) === 3, 'a yank pushes the lower one ahead: ' + [E.where(s, up), E.where(s, low)].map(E.row));
  s = board(FLAT); s.k[cell(6, 3)] = s.k[cell(7, 3)] = E.MALLOW; const a = s.id[cell(6, 3)], b = s.id[cell(7, 3)]; s.arm[0] = s.cfg.arm; E.step(s, [{ p: 0, y: a }]); e = []; for (let i = 0; i < 40; i++) { E.step(s); e.push(...s.ev); }
  ok(s.score[0] === 2 && E.where(s, b) < 0 && E.where(s, a) < 0, 'the first goes home and the column closing up brings the second: ' + s.score);
}
{ // home, a point, and a new mallow later
  const s = board(`abcdefa cdefabc efabcde abcdefa cdeabbc efabcde abcMefa cdefabc efabcde`); s.arm[0] = s.cfg.arm; const id = s.id[cell(6, 3)]; E.step(s, [{ p: 0, y: id }]); const e = settle(s);
  ok(s.score[0] === 1 && e.some(x => x.e === 'home' && x.p === 0), 'home scores'); let k = 0; while (!find(s).length && k++ < 200) E.step(s); ok(find(s).length && find(s)[0][0] === 4, 'a new one comes in the middle row');
}
{ // a match right beside a mallow drags it one row
  const s = board(`abcdefa cdefabc efabcde abcdefa aebMcdb efaacde abcdefa cdefabc efabcde`); s.k[cell(3, 2)] = 1; s.k[cell(5, 2)] = 1; s.k[cell(4, 2)] = 2; s.k[cell(4, 1)] = 1; s.k[cell(5, 3)] = 4; s.k[cell(5, 1)] = 5;
  const id = s.id[cell(4, 3)]; swipe(s, 0, [4, 1], [4, 2]); let e = []; for (let i = 0; i < 26; i++) { E.step(s); e.push(...s.ev); } ok(e.some(x => x.e === 'pull' && x.id === id && x.side && x.p === 0), 'touching it drags it a row'); ok(E.row(E.where(s, id)) === 5, 'to row 5: ' + E.row(E.where(s, id)));
}
{ // specials
  let s = board(FLAT); for (const [r, c, k] of [[8, 0, 0], [8, 1, 0], [8, 2, 1], [8, 3, 0], [7, 2, 0], [7, 0, 3], [7, 1, 4], [7, 3, 5], [6, 2, 3]]) s.k[cell(r, c)] = k; swipe(s, 0, [7, 2], [8, 2]); let e = settle(s, 9); ok(e.some(x => x.e === 'made' && x.what === 1), 'four in a row make a rolling pin'); ok(s.sp[cell(8, 2)] === 1, 'where the swap was');
  s = board(FLAT); for (const [r, c, k] of [[8, 0, 0], [8, 1, 0], [8, 2, 1], [8, 3, 0], [8, 4, 0], [7, 2, 0], [7, 1, 4], [7, 3, 5], [6, 2, 3]]) s.k[cell(r, c)] = k; swipe(s, 0, [7, 2], [8, 2]); e = settle(s, 9); ok(e.some(x => x.e === 'made' && x.what === 3) && s.k[cell(8, 2)] === E.SWIRL, 'five make a swirl');
  s = board(FLAT); for (const [r, c, k] of [[8, 0, 0], [8, 1, 0], [8, 2, 1], [7, 2, 5], [6, 2, 0], [5, 2, 0], [8, 3, 0], [7, 3, 0], [6, 3, 4], [8, 4, 2]]) s.k[cell(r, c)] = k; s.k[cell(7, 2)] = 0; s.k[cell(8, 2)] = 3; s.k[cell(8, 3)] = 0; s.k[cell(7, 3)] = 4; s.k[cell(5, 2)] = 0; s.k[cell(7, 1)] = 3; s.k[cell(6, 1)] = 5; s.k[cell(6, 2)] = 1; s.k[cell(5, 1)] = 2;
  s = board(FLAT); s.k[cell(6, 2)] = 1; s.k[cell(6, 3)] = 1; s.k[cell(6, 4)] = 2; s.k[cell(5, 4)] = 1; s.k[cell(7, 4)] = 1; s.k[cell(8, 4)] = 1; s.k[cell(6, 5)] = 1; s.k[cell(7, 5)] = 0; s.k[cell(5, 5)] = 3; s.k[cell(6, 6)] = 4; s.k[cell(4, 4)] = 5; swipe(s, 0, [6, 5], [6, 4]); e = settle(s, 9); ok(e.some(x => x.e === 'made' && x.what === 2), 'an L or T makes a fizz');
  s = board(FLAT); for (const [r, c, k] of [[8, 0, 0], [8, 1, 0], [8, 2, 1], [7, 2, 0], [7, 1, 4], [7, 3, 5], [6, 2, 3], [8, 3, 4]]) s.k[cell(r, c)] = k; s.sp[cell(8, 1)] = 1; s.own[cell(8, 1)] = 1; swipe(s, 1, [7, 2], [8, 2]); e = settle(s, 9); ok(e.filter(x => x.e === 'pop').length === 7, 'a rolling pin pops its row, wherever it lies: ' + e.filter(x => x.e === 'pop').length);
  s = board(FLAT); s.k[cell(8, 0)] = 6; s.own[cell(8, 0)] = 0; const cs = Array.from(s.k).filter(k => k === s.k[cell(8, 1)]).length; swipe(s, 0, [8, 0], [8, 1]); e = settle(s, 9); ok(e.filter(x => x.e === 'pop' && x.k !== 6).length === cs, 'a swirl pops all of one color');
}
{ // a special works only for its maker; popped by the other player it is a plain candy
  const LINE = [[8, 0, 0], [8, 1, 0], [8, 2, 1], [7, 2, 0], [7, 1, 4], [7, 3, 5], [6, 2, 3], [8, 3, 4]], set = (own, more) => { const s = board(FLAT); for (const [r, c, k] of LINE) s.k[cell(r, c)] = k; for (const [r, c, sp, o] of [[8, 1, E.PIN, own], ...(more || [])]) { s.sp[cell(r, c)] = sp; s.own[cell(r, c)] = o; } return s; };
  const n = (e, w) => e.filter(x => x.e === w).length;
  for (const p of [0, 1]) {
    let s = set(1 - p); swipe(s, p, [7, 2], [8, 2]); let e = settle(s, 9); ok(n(e, 'pop') === 3 && !n(e, 'roll') && e.some(x => x.lost), `player ${p} matches the other’s rolling pin: three plain pops: ` + n(e, 'pop'));
    s = set(p, [[8, 5, E.FIZZ, 1 - p]]); swipe(s, p, [7, 2], [8, 2]); e = settle(s, 9); ok(n(e, 'roll') === 1 && !n(e, 'fizz') && n(e, 'pop') === 7, 'a blast doesn’t set off the other’s fizz: ' + n(e, 'pop'));
    s = set(p, [[8, 5, E.FIZZ, p]]); swipe(s, p, [7, 2], [8, 2]); e = settle(s, 9); ok(n(e, 'roll') === 1 && n(e, 'fizz') === 1, 'but does set off their own');
    // swirls
    const sw = own => { const s = board(FLAT); s.k[cell(8, 0)] = E.SWIRL; s.own[cell(8, 0)] = own; return s; };
    s = sw(1 - p); let id = s.id[cell(8, 0)]; ok(!E.fits(s, cell(8, 0), cell(8, 1), p) && E.fits(s, cell(8, 0), cell(8, 1), 1 - p), 'a swirl fits only for its maker'); swipe(s, p, [8, 0], [8, 1]); e = settle(s, 14); ok(!n(e, 'swirl') && !n(e, 'pop') && E.where(s, id) === cell(8, 0) && e.some(x => x.e === 'nope' && x.o), 'the other’s swirl does nothing');
    s = board(FLAT); for (const [r, c, k] of LINE) s.k[cell(r, c)] = k; s.k[cell(8, 2)] = E.SWIRL; s.own[cell(8, 2)] = 1 - p; id = s.id[cell(8, 2)]; swipe(s, p, [7, 2], [8, 2]); e = settle(s, 6); ok(!n(e, 'swirl') && n(e, 'pop') === 3 && s.k[cell(7, 2)] === E.SWIRL && s.own[cell(7, 2)] === 1 - p, 'it can be swapped out of the way of a match, and stays theirs');
    s = board(FLAT); for (const [r, c, k] of [[8, 0, 0], [8, 1, 0], [8, 2, 1], [8, 3, 0], [7, 2, 0], [7, 0, 3], [7, 1, 4], [7, 3, 5], [6, 2, 3]]) s.k[cell(r, c)] = k; swipe(s, p, [7, 2], [8, 2]); settle(s, 9); ok(s.sp[cell(8, 2)] === E.PIN && s.own[cell(8, 2)] === p, 'whoever makes one owns it');
    // two swapped together
    const two = (o1, o2) => { const s = board(FLAT); s.sp[cell(8, 0)] = E.PIN; s.own[cell(8, 0)] = o1; s.sp[cell(8, 1)] = E.PIN; s.own[cell(8, 1)] = o2; swipe(s, p, [8, 0], [8, 1]); return settle(s, 9); };
    ok(n(two(p, p), 'pop') === 14, 'two of their own: two rows'); ok(!n(two(p, 1 - p), 'pop') && !n(two(1 - p, 1 - p), 'pop'), 'one of each, or two of the other’s: nothing');
  }
}
{ // zones: only the player who sits there swaps in the two rows at an end; blasts, falls and yanks cross
  ok(E.CFG.zone === 2, 'two rows each'); const Z = { zone: 2 }, n = (e, w) => e.filter(x => x.e === w).length;
  const flip = [(r, c) => [r, c], (r, c) => [8 - r, 6 - c]];           // the same place seen from the other end
  for (const p of [0, 1]) {
    const F = flip[p], C = (r, c) => cell(...F(r, c)), LINE = [[8, 0, 0], [8, 1, 0], [8, 2, 1], [7, 2, 0], [7, 1, 4], [7, 3, 5], [6, 2, 3], [8, 3, 4]];
    const mk = () => { const s = board(FLAT, Z); for (const [r, c, k] of LINE) s.k[C(r, c)] = k; return s; };
    let s = mk(); ok(E.fits(s, C(7, 2), C(8, 2), p) && !E.fits(s, C(7, 2), C(8, 2), 1 - p), 'a match there is a move only for its owner'); ok(E.moves(s, 1 - p).every(m => m.every(i => E.zoneOf(s, i) !== p)), 'none of the other’s moves touch it');
    swipe(s, 1 - p, F(7, 2), F(8, 2)); let e = s.ev.concat(settle(s, 9)); ok(!n(e, 'swap') && n(e, 'slip') === 1 && s.stick[1 - p] <= s.t, 'the other player’s swipe does nothing, and doesn’t stick'); s = mk(); swipe(s, p, F(7, 2), F(8, 2)); ok(n(settle(s, 9), 'match') === 1, 'their own works');
    s = mk(); swipe(s, 1 - p, F(6, 0), F(7, 0)); ok(!n(s.ev, 'swap'), 'across the line counts as in the zone'); s = mk(); swipe(s, 1 - p, F(6, 0), F(5, 0)); ok(n(s.ev, 'swap') === 1, 'and the middle is for both');
    // a yank can still take a mallow out
    s = board(FLAT, Z); s.k[C(7, 5)] = E.MALLOW; let id = s.id[C(7, 5)]; s.arm[1 - p] = s.cfg.arm; E.step(s, [{ p: 1 - p, y: id }]); e = s.ev.concat(settle(s, 11)); ok(n(e, 'yank') === 1 && E.where(s, id) === C(5, 5), 'a yank reaches into it');
    // a special that lands in the other player's rows changes hands; in the middle it doesn't
    const fall = (r, own) => { const s = board(FLAT, Z), i = C(r, 6); s.still = 1; s.sp[i] = E.PIN; s.own[i] = own; id = s.id[i]; for (const q of [r + 1, r + 2, r + 3].filter(q => q < 9)) { s.k[C(q, 6)] = E.EMPTY; s.by[C(q, 6)] = p; } let e = []; for (let k = 0; k < 14; k++) { E.step(s); e.push(...s.ev); } const w = E.where(s, id); return { e, own: w < 0 ? -1 : s.own[w], r: w < 0 ? -1 : p ? 8 - E.row(w) : E.row(w) }; };
    let f = fall(5, 1 - p); ok(f.r === 8 && f.own === p && n(f.e, 'claim') === 1, 'it lands in their rows: theirs now ' + JSON.stringify([f.r, f.own])); f = fall(3, 1 - p); ok(f.r === 6 && f.own === 1 - p && !n(f.e, 'claim'), 'it stops short of them: still its maker’s ' + JSON.stringify([f.r, f.own])); f = fall(5, p); ok(f.own === p && !n(f.e, 'claim'), 'their own stays theirs');
    // swapped in: once the swap counts, and not if it goes back
    const sw = good => { const s = board(FLAT, Z); for (const [r, c, k] of [[6, 0, 0], [6, 1, 0], [6, 2, 3], [7, 2, good ? 0 : 1], [7, 1, 4], [7, 3, 5], [5, 2, 2], [8, 2, 2], [6, 3, 5], [5, 0, 1], [5, 1, 4]]) s.k[C(r, c)] = k; s.sp[C(6, 2)] = E.PIN; s.own[C(6, 2)] = 1 - p; id = s.id[C(6, 2)]; swipe(s, p, F(6, 2), F(7, 2)); let e = []; for (let k = 0; k < 12; k++) { E.step(s); e.push(...s.ev); } const w = E.where(s, id); return { e, own: s.own[w] }; };
    f = sw(true); ok(f.own === p && n(f.e, 'claim') === 1, 'swapped into their rows by a match: theirs'); f = sw(false); ok(f.own === 1 - p && !n(f.e, 'claim') && n(f.e, 'nope') === 1, 'by a swap that goes back: not');
  }
}
{ // one shared device: each player's zone is their half, so a special is never where its owner can't swipe
  let made = 0, out = 0, r = 5; const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return (r >>> 8) / 16777216; };
  for (let g = 0; g < 40; g++) { const s = E.newRound({ seed: g * 31 + 11, halves: true }), next = [20, 20]; while (!s.over && s.t < 6000) {
    const q = []; for (const p of [0, 1]) if (s.t >= next[p]) { next[p] = s.t + 40 + rnd() * 40 | 0; const c = E.moves(s, p).filter(([a, b]) => !s.st[a] && !s.st[b]); for (const [a, b] of c) if (E.sideOf(a, b) === 1 - p) out += 1000; if (c.length) { const [a, b] = c[rnd() * c.length | 0]; q.push({ p, a: s.id[a], b: s.id[b] }); } }
    E.step(s, q); for (const e of s.ev) if (e.e === 'made') made++; for (let i = 0; i < E.N; i++) if (s.own[i] < 2 && !s.st[i] && (E.row(i) > 4 ? 0 : E.row(i) < 4 ? 1 : 2) === 1 - s.own[i]) out++; } }
  ok(made > 200 && !out, 'one device: specials always within their owner’s reach: ' + made + ', ' + out);
}
{ // fair: the deal and what waits beyond the ends are the same from both ends
  for (let g = 0; g < 200; g++) { const s = E.newRound({ seed: g * 77 + 1, twist: Object.keys(E.TWISTS)[g % 5] }); for (let i = 0; i < E.N; i++) if (s.k[i] !== s.k[E.N - 1 - i]) { ok(false, 'deal ' + g); break; } for (let c = 0; c < W; c++) for (let i = 0; i < 5; i++) if (E.waiting(s, c, 0, i) !== E.waiting(s, W - 1 - c, 1, i)) ok(false, 'waiting ' + g); if (E.runs(s, null).length) ok(false, 'a match in the deal'); }
  ok(true, 'fair');
}
{ // random rounds: nothing lost, nothing doubled, always the right number of mallows, always an end; a packed round goes on the same
  let steps = 0, r = 9, claims = 0; const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return (r >>> 8) / 16777216; };
  for (let g = 0; g < 150; g++) {
    const tw = Object.keys(E.TWISTS)[g % 5]; let s = E.newRound({ seed: g * 31 + 3, twist: tw }); const owner = new Map(); const next = [0, 0]; 
    while (!s.over && s.t < 9000) {
      const q = []; for (const p of [0, 1]) if (s.t >= next[p]) { const m = BOT.choose(s, p, { pace: 8, vary: 6, see: .8, slip: .1, plan: g % 3 }, rnd); if (m) q.push(m); next[p] = s.t + 5 + rnd() * 25 | 0; }
      if (s.t % 97 === 0) { const o = E.unpack(JSON.parse(JSON.stringify(E.pack(s)))); if (E.hash(o) !== E.hash(s)) { ok(false, 'pack ' + g); break; } s = o; }
      E.step(s, q); steps++; const ids = new Set(); let m = 0;
      for (const e of s.ev) { if (e.e === 'made') owner.set(e.id, e.own); if (e.e === 'claim') { if (owner.get(e.id) === e.p) ok(false, 'claimed twice'); owner.set(e.id, e.p); claims++; } }
      for (let i = 0; i < E.N; i++) if (s.st[i] === E.IDLE && s.own[i] < 2 && E.zoneOf(s, i) === 1 - s.own[i]) { ok(false, `round ${g} step ${s.t}: a special lies in the other player’s zone`); s.over = 1; break; }
      for (let i = 0; i < E.N; i++) if (s.sp[i] || s.k[i] === E.SWIRL ? s.own[i] !== owner.get(s.id[i]) : s.own[i] !== 2) { ok(false, `round ${g} step ${s.t}: cell ${i} has the wrong owner ${s.own[i]}`); s.over = 1; break; }
      for (let i = 0; i < E.N; i++) { if (s.k[i] === -1) { continue; } if (ids.has(s.id[i])) { ok(false, `round ${g} step ${s.t}: a candy is in two places`); s.over = 1; break; } ids.add(s.id[i]); if (E.isMallow(s.k[i])) m++; if (s.st[i] && s.t1[i] < s.t) { ok(false, `round ${g} step ${s.t}: stuck moving`); s.over = 1; break; } }
      if (m > s.cfg.mallows + 1) { ok(false, 'too many mallows'); break; }
      if (s.t % 401 === 0) { const c = E.clone(s); let k = 0; while (!E.quiet(c) && !c.over && k++ < 400) E.step(c); if (k >= 400) { ok(false, `round ${g}: doesn’t settle when nobody swipes`); break; } }
    }
    if (!(s.over && s.over.how)) ok(false, `round ${g} ends (${s.t}, ${s.phase})`);
  }
  for (let g = 0, shook = 0; g < 40; g++) {                           // a shake leaves specials where they are
    const s = E.newRound({ seed: g * 17 + 2 }); let k = 0; for (let i = 0; i < E.N; i++) if (E.isCandy(s.k[i])) s.k[i] = [0, 1, 2, 3, 4, 5][(E.row(i) * 2 + E.col(i)) % 6];
    if (E.moves(s).length) continue; for (const i of [9, 24, 37, 52]) if (E.isCandy(s.k[i])) { s.sp[i] = 1; s.own[i] = E.zoneOf(s, i) < 2 ? E.zoneOf(s, i) : g & 1; k++; }
    const was = [...s.id].filter((_, i) => s.sp[i]).join(), at = [...s.id].map((x, i) => s.sp[i] ? i : -1).filter(i => i >= 0).join(); E.step(s); if (!s.ev.some(e => e.e === 'shake')) continue; shook++;
    if ([...s.id].filter((_, i) => s.sp[i]).join() !== was || [...s.id].map((x, i) => s.sp[i] ? i : -1).filter(i => i >= 0).join() !== at) { ok(false, 'a shake moved a special'); break; } if (g === 39 || shook === 1) ok(shook > 0, 'a shake leaves specials alone');
  }
  ok(steps > 1e5 && claims > 100, 'steps ' + steps + ', changed hands ' + claims);
}
print(bad ? bad + ' FAILED of ' + n : 'all passed: ' + n + ' checks');
