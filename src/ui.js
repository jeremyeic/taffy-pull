// Taffy Pull: the page. Home, lobby, the table with its bars, what lies over the slab, swipes, the lesson, settings.
const $ = q => document.querySelector(q);
const UI = (() => {
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('taffy.' + k)); return v === null ? d : v; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem('taffy.' + k, JSON.stringify(v)); } catch (_) {} if (k === 'game') soonTell(); } };
  const uid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => (x % 36).toString(36)).join('');
  const P = Object.assign({ name: '', sound: true, music: true, hints: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches, best: 2, tws: true, level: 1, learned: false, dev: '', won: {} }, store.get('prefs', {})); if (!P.dev) P.dev = uid(8); const save = () => store.set('prefs', P); save();
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), TAB = uid(8);
  let S = null, net = null, game = null, where = 'home', pic = {}, page = null, me = 0, last = 0;
  // S: the sitting on the table. net: the two-device one, kept going while something else is on the table (the lesson). game: {road, gid, seat, other}
  // Report a problem (games-ios docs/LAYOUT.md section 7): what someone fixing it needs to see it happen again. A round is its match's seed and
  // twist (match) and the swipes (log: all of them on one device; on two, those both devices haven't played yet); live is the slab as it stands.
  // Not this device's id (prefs.dev): with the code it would hold this device's seat.
  let reported = null;      // what was showing when Report a problem was tapped
  const sitting = T => { if (!T) return null; const R = T.round; return { mode: T.mode, seat: T.seat, names: T.names, match: T.match, wins: T.wins(), status: T.status(Date.now()), paused: T.paused, playing: T.playing(), stats: T.stats, rtt: T.rtt,
    round: R && { k: R.k, h: R.h, n: R.n, acked: R.acked, final: R.final, log: R.log, live: E.pack(R.live), base: R.base && E.pack(R.base) } }; };
  REPORT.setup({ game: 'taffy', name: () => P.name, state: () => ({ where, page: page && page.k, from: reported, lesson: lesson && { n: lesson.n, live: lesson.live }, prefs: Object.assign({}, P, { dev: undefined }), kept: store.get('game', null), game,
    table: sitting(S), waiting: net && net !== S ? sitting(net) : null }) });

  // ----- small things -----
  const icon = k => `<img class="ic" src="${pic[k] || ''}" alt="">`, X = '<button class="ib" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>', BACK = '<button class="ib" data-act="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>';
  const them = () => esc((net && net.names[1 - net.seat]) || 'The other player'), nameOf = p => S && S.mode === 'net' ? esc(S.names[p] || (p === S.seat ? 'You' : 'They')) : S && S.mode === 'solo' ? (p ? esc(S.names[1]) : 'You') : p ? 'Mint' : 'Raspberry';
  let tipT = 0; function tip(text, ms = 2400, p = null) { const t = $('#tip'); t.innerHTML = text; t.classList.add('on'); t.style.top = where === 'table' ? 'calc(var(--st) + 8px)' : '70%'; clearTimeout(tipT); tipT = setTimeout(() => t.classList.remove('on'), ms); }
  const sheet = html => { $('#sheet').innerHTML = `<div>${html}</div>`; $('#sheet').classList.add('on'); }, close = () => { $('#sheet').classList.remove('on'); $('#sheet').innerHTML = ''; };
  const sw = (k, t, s = '') => `<div class="set"><span>${t}${s ? `<small>${s}</small>` : ''}</span><button class="sw" role="switch" aria-checked="${!!P[k]}" aria-label="${t}" data-act="sw" data-k="${k}"></button></div>`;
  const seg = (k, now, list) => `<div class="seg">${list.map(([v, t]) => `<button data-act="seg" data-k="${k}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${t}</button>`).join('')}</div>`;
  function show(w) { where = w; setHalt(false); wake(); for (const s of ['home', 'page', 'table']) $('#' + s).classList.toggle('on', s === w); if (w === 'table') fit(); awake(); }
  const awake = () => NET.awake(where === 'table' && !!S && !document.hidden && !S.over()); let lit = null; function lamp() { const on = where === 'table' && !!S && !document.hidden && !S.over(); if (on !== lit) { lit = on; NET.awake(on); } }

  // ----- home -----
  function home() {
    S = null; closeOver(); $('#lesson').classList.remove('on'); lesson = null; page = null; SFX.music('home');
    const g = store.get('game', null), back = g && Date.now() - g.at < 3 * 3600e3; tellNow();
    $('#modes').innerHTML = (back ? `<button class="b wide row" data-act="resume">${icon('mallow')}<span>Back to your game<small>with ${esc(g.other || 'the other player')}, code ${esc(g.gid)}</small></span></button>` : !P.learned ? `<button class="b wide row" data-act="learn">${icon('mallow')}<span>Learn to pull<small>One minute, hands on</small></span></button>` : '')
      + (NET.canNear ? `<button class="b wide${back || !P.learned ? ' plain' : ''} row" data-act="near">${icon('c0')}<span>Nearby<small>Two devices in the same room, no internet</small></span></button>` : '')
      + `<button class="b${NET.canNear ? ' mint' : back || !P.learned ? ' mint wide' : ' wide'} row" data-act="online">${icon('c3')}<span>Online<small>${NET.canNear ? 'With a code' : 'Two devices, joined by a code'}</small></span></button>`
      + `<button class="b plain row" data-act="duo">${icon('c4')}<span>Same device<small>One end each</small></span></button>`
      + `<button class="b plain${NET.canNear ? ' wide' : ''} row" data-act="solo">${icon('c2')}<span>Practice<small>${NET.canNear ? 'Against the computer' : 'On your own'}</small></span></button>`;
    show('home');
  }

  // ----- pages: start online, nearby, lobby, one device, practice -----
  const pages = {
    online: () => `<div class="head">${BACK}<h2>Online</h2></div><div class="pa"><div class="card stack"><div><label class="f" for="nm">Your name</label><input class="in-t" id="nm" maxlength="14" autocomplete="off" autocapitalize="words" value="${esc(P.name)}" placeholder="So they know it’s you"></div><button class="b" data-act="host">Start a game</button></div></div>
      <div class="pb"><div class="card stack"><div><label class="f" for="cd">Got a code?</label><input class="in-t big" id="cd" maxlength="5" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="code" value="${esc(page.code || '')}"></div><button class="b mint" data-act="join">Join</button></div><p class="note">Each on your own device, anywhere with internet.</p></div>`,
    near: () => `<div class="head">${BACK}<h2>Nearby</h2></div><div class="pa"><div class="card stack"><div><label class="f" for="nm">Your name</label><input class="in-t" id="nm" maxlength="14" autocomplete="off" autocapitalize="words" value="${esc(P.name)}" placeholder="So they know it’s you"></div><button class="b" data-act="hostnear">Start a game</button></div></div>
      <div class="pb"><div class="card stack"><b>Games in this room</b>${page.rooms && page.rooms.length ? page.rooms.map(r => `<button class="b mint" data-act="joinnear" data-gid="${esc(r.gid)}">Join ${esc(r.label || 'a game')}</button>`).join('') : '<p class="note">None yet. Ask the other player to tap Start a game.</p>'}</div><p class="note">Keep Wi‑Fi switched on, on both devices. You don’t need to be on a network.</p></div>`,
    lobby: () => {
      const s = net, st = s.status(Date.now()), hereNow = st !== 'alone' && st !== 'away' && st !== 'left', o = 1 - s.seat, mine = s.isReady(s.seat), theirs = s.isReady(o) && hereNow, near = game.road === 'nearby', M = s.match;
      const card = (p, on, ready, name) => `<div class="pl ${p ? 'bb' : 'a'}${ready ? ' ok' : ''}${on ? '' : ' none'}"><img src="${pic[p ? 'fgrin' : 'fcalm']}" alt=""><b>${name}</b><span>${ready ? 'Ready' : on ? (p === s.seat ? 'Your end: ' + (p ? 'mint' : 'raspberry') : 'Not ready yet') : st === 'away' ? 'Lost touch…' : st === 'left' ? 'Left the game' : 'Not here yet'}</span></div>`;
      const helps = [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], h = helps.findIndex(x => x[0] === M.help[0] && x[1] === M.help[1]), helpText = () => M.help[0] === M.help[1] ? 'None, you’re even' : `${esc(s.names[M.help[0] > M.help[1] ? 0 : 1] || 'The other player')} needs ${Math.abs(M.help[0] - M.help[1])} fewer`, bestText = ['', 'One round', 'Best of three', 'Best of five'][M.best];
      return `<div class="head">${BACK}<h2>${s.seat ? 'You’re in' : near ? 'Ready when they are' : 'Your code'}</h2></div><div class="pa">`
        + (near ? (hereNow ? '' : `<div class="card"><p class="note">${s.seat ? 'Finding their device…' : `On the other device: Taffy Pull, then Nearby, then <b>Join ${esc(P.name || 'your game')}</b>.`}</p></div>`) : `<div class="card"><div class="code" aria-label="Code ${game.gid}">${[...game.gid].map(c => `<i>${c}</i>`).join('')}</div>${s.seat ? `<p class="note">${page.road === 'open' ? 'Connected.' : 'Connecting…'}</p>` : `<div class="two"><button class="b small" data-act="share">Send the link</button><button class="b small plain" data-act="copy">Copy it</button></div>`}</div>`)
        + (page.road !== 'open' && !near && !s.seat ? '<p class="note">Connecting…</p>' : '') + (page.road === 'denied' ? '<p class="note err">This app isn’t allowed to find nearby devices. In Settings, open Pocket Table and switch on Local Network.</p>' : '') + (st === 'version' ? '<p class="note err">One of you has an older Taffy Pull. Close it and open it again on both devices.</p>' : '') + (st === 'taken' ? '<p class="note err">That game already has two players. Start a new one.</p>' : '')
        + `<div class="two">${card(0, s.seat === 0 || hereNow, s.seat === 0 ? mine : theirs, s.seat === 0 ? esc(P.name || 'You') : them())}${card(1, s.seat === 1 || hereNow, s.seat === 1 ? mine : theirs, s.seat === 1 ? esc(P.name || 'You') : hereNow ? them() : 'Player two')}</div></div><div class="pb">`
        + (s.seat ? `<p class="note">${bestText}. ${M.tws === false ? 'The classic every round' : 'A twist from round two'}. ${M.help[0] !== M.help[1] ? helpText() + '.' : ''}</p>` : `<div class="card"><div class="set"><span>Match</span>${seg('best', M.best, [[1, '1'], [2, 'Best of 3'], [3, 'of 5']])}</div><div class="set"><span>Twists<small>A new rule each round from the second</small></span><button class="sw" role="switch" aria-checked="${M.tws !== false}" aria-label="Twists" data-act="tws"></button></div><div class="set"><span>Head start<small>${helpText()}</small></span><button class="b small plain" data-act="help" data-n="${(h + 1) % 5}">Change</button></div></div>`)
        + `<div class="push stack">${P.learned ? '' : '<button class="b plain small" data-act="learn">New here? Try it while you wait</button>'}<button class="b${s.seat ? ' mint' : ''}" data-act="ready" ${hereNow && st !== 'version' ? '' : 'disabled'}>${mine ? (theirs ? 'Here we go' : `Waiting for ${them()}…`) : hereNow ? 'I’m ready' : 'Waiting for the other player…'}</button></div></div>`;
    },
    duo: () => `<div class="head">${BACK}<h2>Same device</h2></div><div class="pa"><div class="card" style="text-align:center"><img src="${pic.duo}" alt="Two hands, one at each end of the slab" style="width:min(200px,50vw);display:block;margin:0 auto 8px"><p>Lay it flat between you and sit at opposite ends. <b>Each of you swipes in your own half.</b> Pull the mallows to your pan.</p></div></div><div class="pb"><div class="card"><div class="set"><span>Match</span>${seg('best', P.best, [[1, '1'], [2, 'Best of 3'], [3, 'of 5']])}</div>${sw('tws', 'Twists', 'A new rule each round from the second')}</div><div class="push"><button class="b" style="width:100%" data-act="startduo">Start</button></div></div>`,
    solo: () => `<div class="head">${BACK}<h2>Practice</h2></div><div class="pa"><p>Same slab, same speed, and the computer swipes at the other end.</p><div class="lv">${BOT.LEVELS.map((l, i) => `<button data-act="level" data-v="${i}" aria-pressed="${P.level === i}"><img src="${pic['f' + ['sleepy', 'calm', 'grin', 'cross'][i]]}" alt=""><span><b>${l.name}</b><small>${l.line}</small></span><em>${P.won[i] ? `Won ${P.won[i]}` : ''}</em></button>`).join('')}</div></div><div class="pb"><div class="card"><div class="set"><span>Match</span>${seg('best', P.best, [[1, '1'], [2, 'Best of 3'], [3, 'of 5']])}</div>${sw('tws', 'Twists', 'A new rule each round from the second')}</div><div class="push stack"><button class="b" data-act="startsolo">Play ${BOT.LEVELS[P.level].name}</button></div></div>`,
  };
  let drawn = ''; function go(k, o = {}) { page = Object.assign({ k }, o); drawn = ''; draw(); show('page'); $('#page').scrollTop = 0; NET.browse(k === 'near' ? l => { if (page && page.k === 'near') { page.rooms = l; keepName(false); draw(); } } : null); }
  function draw() { if (!page) return; const h = pages[page.k](); if (h === drawn) return; drawn = h; const a = document.activeElement, id = a && a.id; if (id && /^(nm|cd)$/.test(id)) { drawn = ''; return; } $('#page').innerHTML = `<div class="in">${h}</div>`; }
  const tidyName = t => String(t || '').trim().slice(0, 14);      // as the name box keeps it (maxlength 14)
  const keepName = (tell = true) => { const n = $('#nm'); if (n) { P.name = tidyName(n.value); save(); if (tell) tellName(); } };
  // Pocket Table's one name for every game (games-ios/docs/LAYOUT.md section 6): window.__appPlayer.name, when it has one, is this device's
  // own name here too, kept as the name box keeps it, and the box shows it; 'appplayer' says it changed. Names in a game already going stay.
  // A name typed in the box goes to the app when it is kept by a tap (not while the nearby list refreshes under it); a saved name goes once at
  // start while the app has none. The websites have no __appPlayer: nothing changes there.
  let told = '';
  const toApp = m => { try { const a = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app; if (a) a.postMessage(m); } catch (_) {} };
  function tellName() { if (P.name && P.name !== told && window.__appPlayer) { told = P.name; toApp({ op: 'name', name: P.name }); } }
  function appName() { const n = tidyName((window.__appPlayer || {}).name); if (!n) return false; told = n; const b = $('#nm'); if (b && document.activeElement === b) return true;      // being typed in: that wins
    if (n !== P.name) { P.name = n; save(); } if (b) b.value = n; return true; }
  if (!appName()) tellName();
  addEventListener('appplayer', appName);

  // ----- two devices -----
  function connect(road, gid, seat, o = {}) {
    drop(); game = { road, gid, seat, other: o.other || '', at: Date.now() }; keep();
    net = SES.make({ mode: 'net', seat, names: seat ? ['', P.name || 'Player two'] : [P.name || 'Player one', ''], best: P.best, twists: P.tws, dev: P.dev, send: m => line.send(m) });
    const line = net.line = (road === 'nearby' ? NET.nearby : NET.online)(gid, { host: !seat, label: P.name || 'a game', msg: m => { if (net && net.line === line) { net.recv(m, Date.now()); seen(); soon(); } }, state: s => { if (page) { page.road = s; draw(); } } });
    try { localStorage.setItem('taffy.tab', TAB + gid + seat); sessionStorage.setItem('taffy.live', '1'); } catch (_) {}
    me = seat; go('lobby', { road: line.state }); quietSince = Date.now();
  }
  let quietSince = 0, wasHere = false;
  const keep = () => { if (game) { game.at = Date.now(); if (net) { const M = net.match, w = net.wins(), q = net.seat; game.over = net.champion() >= 0 && !!net.over(); game.sum = !M.k ? 'Not started yet' : `Round ${M.n}` + (M.best > 1 ? ` · ${w[q]} to ${w[1 - q]}` : ''); } store.set('game', game); } };
  // Pocket Table's list of games in progress (ONGOING, in taffy.src.html): told once at start and whenever the kept game changes
  let tellT = 0; function soonTell() { clearTimeout(tellT); tellT = setTimeout(tellNow, 250); } function tellNow() { clearTimeout(tellT); ONGOING.tell(ONGOING.list(store.get('game', null), P.name)); }
  function seen() { const n = net.names[1 - net.seat]; if (n && game && game.other !== n) { game.other = n; keep(); } }
  function drop() { if (net) { net.line.close(); net = null; } wasHere = false; }
  function leave() { forget(); home(); }
  // Leave's end of the kept game, also Pocket Table's Delete: the other device is told if it's connected, the road closes, it's forgotten here
  function forget() { if (net) net.bye(); drop(); game = null; ONGOING.forget(); soonTell(); }
  addEventListener('storage', e => { if (e.key === 'taffy.tab' && net && e.newValue && e.newValue !== TAB + game.gid + game.seat && e.newValue.endsWith(game.gid + game.seat)) { drop(); game = null; home(); tip('This game is open in another tab now.', 4000); } });
  const link = () => location.hostname === '127.0.0.1' && NET.canNear ? 'https://jeremyeic.github.io/taffy-pull/?g=' + game.gid : location.origin + location.pathname + '?g=' + game.gid;

  // ----- the table -----
  function sit(s, seat = 0) { S = s; me = seat; DRAW.reset(); fronts = -1; ended = 0; sel = [0, 0]; hold.clear(); closeOver(); bars(); show('table'); last = 0; }
  function fit() {
    const w = $('#app').clientWidth, h = $('#app').clientHeight, cs = getComputedStyle(document.documentElement), px = k => { probe.style.height = `var(${k})`; return probe.offsetHeight; }, st = px('--st'), sb = px('--sb'), sl = px('--sl'), sr = px('--sr'), side = w > h * 1.12;
    $('#table').classList.toggle('side', side); $('#table').classList.toggle('teach', !!lesson); $('#table').classList.toggle('duo', S && S.mode === 'duo'); const them = $('.bar.them'), mine = $('.bar.mine'), les = lesson ? Math.max(84, side ? 0 : $('#lesson').offsetHeight + 4) : 52;     // the lesson's card is as tall as its words
    let box = side ? { x: sl + 12, y: st + (lesson ? 88 : 56), w: w - sl - sr - 24, h: h - st - sb - (lesson ? 94 : 62) } : { x: sl + 12, y: st + les + 4, w: w - sl - sr - 24, h: h - st - sb - les - 60 };
    // Pocket Table on an iPhone Duo: the clock and wifi sit in a corner (window.__sbox, games-ios/docs/LAYOUT.md). If the slab or a pan
    // would reach into it, the board goes beside it or below it, whichever leaves the bigger candies.
    const K = corner(), into = b => { const o = DRAW.outer(DRAW.place(b, side)); return o[1] < K.h && (K.r > 0 && o[2] > w - K.r - 6 || K.l > 0 && o[0] < K.l + 6); };
    if (K.h > 0 && (K.r > 0 || K.l > 0) && into(box)) {
      const x0 = K.l > 0 ? Math.max(box.x, K.l + 6) : box.x, x1 = K.r > 0 ? Math.min(box.x + box.w, w - K.r - 6) : box.x + box.w, by = { x: x0, y: box.y, w: x1 - x0, h: box.h }, o = DRAW.outer(DRAW.place(by, side)), half = (o[2] - o[0]) / 2;
      by.cx = Math.max(x0 + half, Math.min(x1 - half, box.x + box.w / 2));                          // as near the middle as the corner lets it
      const y0 = Math.max(box.y, K.h + 6), below = { x: box.x, y: y0, w: box.w, h: box.y + box.h - y0 };
      box = DRAW.place(by, side).C > DRAW.place(below, side).C ? by : below;                             // a tie: below, so it stays in the middle
    }
    const G = DRAW.layout(w, h, box, side);
    if (!side) { const top = G.oy - DRAW.FAR * G.C, bot = G.oy + G.bh + DRAW.FAR * G.C; them.style.top = Math.max(st + 3, (st + top - 46) / 2 + (st + top - 46 > 24 ? (top - 46 - st) / 2 - 8 : 0)) + 'px'; mine.style.top = Math.min(h - sb - 46, bot + Math.min(10, (h - sb - bot - 46) / 2)) + 'px'; mine.style.bottom = 'auto'; } else { them.style.top = mine.style.top = ''; }
    // a bar along the top stops short of the corner: upright theirs is at the top, sideways theirs is the right half and yours the left
    const clear = (b, end, k, own) => { b.style[end] = k > 0 && b.getBoundingClientRect().top < K.h ? Math.max(own + 12, k + 6) + 'px' : ''; };
    clear(them, 'right', K.r, sr); clear(side ? mine : them, 'left', K.l, sl); if (side) { them.style.left = ''; mine.style.right = ''; } else mine.style.left = mine.style.right = '';
    wake();                                                                                            // (the canvas is empty now)
    const a = $('#app').getBoundingClientRect(); DRAW.meters = [0, 1].map(p => { const e = $(`.bar.p${p} .arm`); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }; });
  }
  const corner = () => { const k = window.__sbox || {}; return { l: +k.l || 0, r: +k.r || 0, h: +k.h || 0 }; };
  const probe = document.createElement('div'); probe.style.cssText = 'position:absolute;visibility:hidden;width:0'; document.body.appendChild(probe);
  const PAUSE = '<button class="ib" data-act="pause" aria-label="Pause" style="width:44px;height:44px"><svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg></button>';
  function bars() {
    const duo = S.mode === 'duo', bar = (p, el, end) => { el.className = `bar ${end} p${p}${duo && end === 'them' ? ' turn' : ''}`; el.innerHTML = `<div class="who"><div class="nm"><b>${duo ? (p ? 'Mint' : 'Raspberry') : p === me ? (S.mode === 'net' ? esc(P.name || 'You') : 'You') : nameOf(p)}</b><i></i></div><div class="arm"><u></u></div></div>${end === 'them' || duo ? '<div class="clock"></div>' : ''}${end === 'them' && !duo ? PAUSE : ''}${duo ? PAUSE : ''}${end === 'mine' && S.mode === 'net' ? `<button class="ib" data-act="faces" aria-label="Pull a face" style="width:44px;height:44px"><img src="${pic.fgrin}" alt="" style="width:36px"></button>` : ''}`; };
    bar(1 - me, $('.bar.them'), 'them'); bar(me, $('.bar.mine'), 'mine'); $('#faces').innerHTML = FACES.map((f, i) => `<button data-act="face" data-i="${i}" aria-label="${f}"><img src="${pic['f' + f]}" alt=""></button>`).join(''); $('#faces').classList.remove('on'); shownArm = ['', '']; clockText = '';
  }
  const FACES = ['laugh', 'love', 'wow', 'grin', 'cross', 'sleepy']; let shownArm = ['', ''], clockText = '';
  function hud(s, now) {
    for (const p of [0, 1]) {
      const f = s.arm[p] >= s.cfg.arm, k = s.arm[p] + '/' + f; if (k === shownArm[p]) continue; shownArm[p] = k; const b = $('.bar.p' + p); if (!b) continue;
      b.querySelector('u').style.width = Math.max(s.arm[p] ? 6 : 0, s.arm[p] / s.cfg.arm * 100) + '%'; b.classList.toggle('full', f); b.querySelector('.nm i').textContent = f ? (p === me || S.mode === 'duo' ? 'Yank a mallow!' : 'Ready to yank') : p === me || S.mode === 'duo' ? 'Arm' : '';
    }
    const left = s.phase === 'play' ? Math.ceil((s.len - s.t) / E.TPS) : 0, t = lesson && !lesson.live ? '' : s.phase === 'play' ? `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}` : s.phase === 'over' ? '' : s.phase === 'extra' ? 'Next!' : '0:00';
    if (t !== clockText) { clockText = t; document.querySelectorAll('.clock').forEach(c => { c.textContent = t; c.classList.toggle('rush', s.phase !== 'play' || left <= 20); }); if (s.phase === 'play' && left <= 10 && left > 0 && s.t > 60 && !lesson) SFX.play('tick', { n: left }); }
  }

  // ----- what lies over the slab -----
  let overKey = '', dimmed = false; function over(key, html, dim) { if (key === overKey) return; overKey = key; dimmed = !!dim; const o = $('#over'); o.innerHTML = html; o.className = 'on' + (dim ? ' dim' : ''); } function closeOver() { if (!overKey) return; overKey = ''; dimmed = false; $('#over').className = ''; $('#over').innerHTML = ''; }
  let fronts = -1, ended = 0, lastCount = 0;
  const dots = (w, best) => `<div class="dots">${[0, 1].map(p => `<span class="${p ? 'bb' : 'a'}">${Array.from({ length: best }, (_, i) => `<i class="${i < w[p] ? 'on' : ''}"></i>`).join('')}</span>`).join('')}</div>`;
  function curtain(s, now) {
    const st = S.status(now), left = S.countdown(now), cd = left > 60 ? left : 0, M = S.match; let done = S.over();
    if (lesson) return lessonCurtain(s, now);
    if (done) {
      if (!ended) { ended = now; fronts = -1; SFX.music(null); const c = S.champion(), mine = S.mode === 'duo' ? true : done.p === me; SFX.play(done.p === 2 ? 'level' : mine ? 'win' : 'lose', { me: true }); if (S.mode === 'solo' && c === 0) { P.won[P.level] = (P.won[P.level] || 0) + 1; save(); } if (net === S) keep(); }
      if (now - ended < 1300) { closeOver(); return; }
      const c = S.champion(), w = S.wins(), p = done.p, final = c >= 0, wait = S.isReady(me), name = q => S.mode !== 'duo' && q === me ? 'You' : nameOf(q), gone = S.mode === 'net' && (st === 'away' || st === 'alone' || st === 'left');
      const title = p === 2 ? 'Dead level' : final ? (M.best === 1 ? `${name(p)} ${name(p) === 'You' ? 'win' : 'wins'}!` : `${name(c)} ${name(c) === 'You' ? 'win' : 'wins'} the match!`) : name(p) === 'You' ? 'Your round!' : `${name(p)}${name(p).endsWith('s') ? '’' : '’s'} round`;
      const how = { goal: s.goal[p] === 1 ? 'First to one mallow.' : `First to ${s.goal[p] || 5} mallows.`, time: 'More home when time ran out.', extra: 'Level on time, then the next one home won it.', lean: 'Level to the last: the mallows had been pulled further that way.' }[done.how], a = me, b = 1 - me;
      over('end' + M.k + wait + gone + st + S.isReady(1 - me), `<div class="pop w${p}"><h2>${title}</h2><p>${how}</p><div class="score"><b style="${a ? 'color:var(--mint)' : ''}">${s.score[a]}</b><i>to</i><b style="${a ? 'color:var(--rasp)' : ''}">${s.score[b]}</b></div>${M.best > 1 ? dots(w, M.best) : ''}<table class="facts"><tr><td>${s.pops[a]}</td><td>candies popped</td><td>${s.pops[b]}</td></tr><tr><td>${s.made[a]}</td><td>specials made</td><td>${s.made[b]}</td></tr><tr><td>${s.yanks[a]}</td><td>yanks</td><td>${s.yanks[b]}</td></tr></table><div class="acts"><button class="b${me ? ' mint' : ''}" data-act="next" ${wait || gone ? 'disabled' : ''}>${st === 'left' ? `${them()} has left` : gone ? `${them()} has gone quiet…` : wait ? `Waiting for ${them()}…` : final ? 'Play again' : 'Next round'}</button><button class="b small plain" data-act="leave">${final ? 'Done' : 'Leave'}</button></div></div>`, true); return;
    }
    ended = 0;
    if (st === 'paused' && REPORT.isOpen()) return closeOver();      // Report a problem is open over the paused round: the slab shows behind it, the pop comes back after
    if (st === 'paused') return over('paused', `<div class="pop menu"><h2>Paused</h2>${S.mode === 'net' ? `<p>${them()} is waiting too.</p>` : ''}<div class="acts"><button class="b" data-act="unpause">Carry on</button><button class="b small plain" data-act="guide">How to play</button><button class="b small plain" data-act="settings">Settings</button><button class="b small plain" data-act="report">Report a problem</button><button class="b small plain" data-act="leave">Leave the game</button></div></div>`, true);
    if (st === 'theypaused') return over('they', `<div class="pop"><h2>One moment</h2><p>${them()} paused the game.</p><div class="acts"><button class="b small plain" data-act="leave">Leave the game</button></div></div>`, true);
    if (st === 'left') return over('left', `<div class="pop"><h2>${them()} left</h2><p>That’s the end of this one.</p><div class="acts"><button class="b" data-act="leave">Back to the start</button></div></div>`, true);
    if (st === 'away') return over('away', `<div class="pop"><h2>Where’s ${them()}?</h2><p>Their device has gone quiet. The round waits, and goes on when they’re back.</p><div class="acts"><button class="b small plain" data-act="leave">Leave the game</button></div></div>`, true);
    if (st === 'version') return over('ver', '<div class="pop"><h2>Different versions</h2><p>One of you has an older Taffy Pull. Close it and open it again on both devices.</p><div class="acts"><button class="b small plain" data-act="leave">Leave</button></div></div>', true);
    if (st === 'wait' && !cd) return over('wait', `<div class="intro"><h2>Hold on</h2><p>Waiting for ${them()}’s device…</p></div>`, false);
    if (cd > 0) {
      const n = Math.ceil(cd / 900), T = E.TWISTS[M.tw]; if (n <= 3 && n !== lastCount) { lastCount = n; SFX.play('count', { n }); }
      if (s.t === 0 && n > 2) { const h = M.help[0] || M.help[1]; return over('intro' + M.k, `<div class="intro"><small>${M.best > 1 ? `Round ${M.n}` : 'One round'}</small><h2>${T.name}</h2><p>${h ? `${nameOf(0)} needs ${s.goal[0]}, ${nameOf(1)} needs ${s.goal[1]}. ` : ''}${h ? '' : T.line}</p></div>`, false); }
      if (n <= 3) return over('n' + n + M.k + M.sv, `<div class="n321">${n}</div>`, false); return closeOver();
    }
    if (lastCount) { lastCount = 0; SFX.play('go'); } closeOver();
  }

  // ----- each frame -----
  let winding = 0, sel = [0, 0], lastAct = [0, 0], hint = null, hintAt = 0, reacts = [0, 0], tune = '';
  function sound(e) {
    if (e.e === 'yank' && e.p === me && S.mode !== 'duo') { if ((P.yanked || 0) < 3) { P.yanked = (P.yanked || 0) + 1; save(); } $('#tip').classList.remove('on'); }
    const duo = S.mode === 'duo', mine = duo || e.p === me, k = { me: mine };
    if (e.e === 'swap') SFX.play('swap', k); else if (e.e === 'match') SFX.play('pop', { n: e.n, me: mine }); else if (e.e === 'made' || e.e === 'roll' || e.e === 'fizz' || e.e === 'swirl' || e.e === 'yank') SFX.play(e.e, k); else if (e.e === 'pull') SFX.play('pull', { n: e.n, me: mine });
    else if (e.e === 'full') { if (mine) { SFX.play('full', k); if (!lesson && !duo && (P.yanked || 0) < 3) tip('Your arm is full. Swipe a mallow <b>toward you</b> to yank it.', 3400); } } else if (e.e === 'home') SFX.play(e.gold ? 'gold' : 'home', { n: e.n, me: mine }); else if (e.e === 'arrive') { if (e.gold) SFX.play('golden'); }
    else if (e.e === 'claim') { SFX.play(mine ? 'made' : 'robbed', k); if (!duo && (P.claim || 0) < 2) { P.claim = (P.claim || 0) + 1; save(); tip(mine ? 'A special landed in your two rows, so it’s <b>yours</b> now.' : 'A special landed in their two rows, so it’s <b>theirs</b> now.', 3000); } }
    else if (e.e === 'carry') SFX.play('pull', { n: 1, me: mine });
    else if (e.e === 'nope') { if (mine) { SFX.play('nope', k); if (e.o && !duo && (P.theirs || 0) < 3) { P.theirs = (P.theirs || 0) + 1; save(); tip('That special is theirs. <b>Only they</b> can set it off.', 3000); } else if (e.m && !duo && (P.mal || 0) < 2) { P.mal = (P.mal || 0) + 1; save(); tip('A mallow swaps when the candy it trades with <b>makes a match</b>.', 3000); } } } else if (e.e === 'robbed') { if (mine) SFX.play('robbed', k); } else if (e.e === 'time') SFX.play('time'); else if (e.e === 'extra') { SFX.play('go'); tip('Level! The next mallow home wins.', 3000); } else if (e.e === 'shake') SFX.play('shuffle');
  }
  // To spare the battery the page doesn't draw for ever. While a round is running or counting down nothing here is different: every frame is a step and
  // a picture. Everywhere else rest() lets the page sleep on a timer: the title screen draws 30 pictures a second, 15 after 20 seconds without a
  // touch (30 while the mallow swings) and none after a minute; the slab behind a pop, and the title screen behind a sheet, 10 a second and none after
  // 10 seconds; the other pages none. With a second device the session still gets its steps, when due() says so and when a packet arrives, without a
  // picture. A timer never steps, it only asks for a frame: with the page hidden there are none, as ever.
  // raf: the frame asked for (one at a time). nap: the timer. lively: when something last happened. drew: the last picture. asleep: no more pictures until woken
  let on = false, raf = 0, nap = 0, lively = Date.now(), drew = 0, ticked = 0, stirred = 0, stirT = -1, woken = true, sparing = false, asleep = false, halt = false;
  function tick() {
    const now = Date.now(), gap = now - ticked, p = pace(now); raf = p ? 0 : requestAnimationFrame(tick); if (p) nap = setTimeout(soon, 1000);      // asked for first: a step that goes wrong doesn't end it
    sparing = !woken && p > 0 && now >= drew && drew + p - now > 5; if (asleep) DRAW.slip(Math.max(0, sparing ? gap : gap - 16)); ticked = now; woken = asleep = false;
    try { step(now); } finally { sparing = false; } rest();
  }
  function soon() { if (!on || raf) return; clearTimeout(nap); nap = 0; raf = requestAnimationFrame(tick); }
  function wake() { lively = Date.now(); woken = true; soon(); }
  // ms between pictures: 0 every frame, Infinity none. The last one before a rest has the mallow hanging still and everybody's eyes open
  function pace(now) {
    const calm = now - lively; if (where === 'table') return !halt || now - stirred < 500 || DRAW.moving ? 0 : calm < 10000 || DRAW.wink ? 100 : Infinity;
    if (where !== 'home') return Infinity; if (H.held || now < H.free) return 0; const far = Math.hypot(H.x, H.y) + Math.hypot(H.vx, H.vy) / 12, done = far < .5 && !DRAW.wink;      // far: how far it swings, in px
    return covered() ? calm < 10000 || !done ? 100 : Infinity : calm < 20000 || far > 6 ? 33 : calm < 60000 || !done ? 66 : Infinity;
  }
  const covered = () => $('#sheet').classList.contains('on') || REPORT.isOpen();
  // The table with no round running on it: a pop lies over the slab (paused, the other player away, the result), or Report a problem over a paused round
  function setHalt(h) { if (h !== halt) { halt = h; lively = Date.now(); $('#table').classList.toggle('halt', h); } }
  function rest() {
    const now = Date.now(), p = pace(now); if (woken || !p) return soon();
    const w = Math.min(Math.max(0, Math.min(p, drew + p - now) - 5), net ? Math.min(1000, net.due(now)) : Infinity, REPORT.isOpen() ? 250 : Infinity);      // (that sheet can close by itself)
    asleep = p === Infinity; if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(nap); nap = w === Infinity ? 0 : setTimeout(soon, w);
  }
  for (const n of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'keydown', 'input']) addEventListener(n, wake, { capture: true, passive: true });
  for (const n of ['pointermove', 'wheel']) addEventListener(n, () => { if (Date.now() - lively > 1000) wake(); else lively = Date.now(); }, { capture: true, passive: true });
  addEventListener('pageshow', wake); document.fonts.addEventListener('loadingdone', wake); new ResizeObserver(wake).observe($('#hero'));
  function step(now) {
    if (net && net !== S) { net.frame(now); if (page && page.k === 'lobby') draw(); const h = !['alone', 'away', 'left'].includes(net.status(now)); if (h && !wasHere) { SFX.play('join'); wasHere = true; quietSince = now; } if (net.live && !net.over() || net.match.k && net.countdown(now) > 60) { if (lesson) { lesson = null; $('#lesson').classList.remove('on'); } close(); sit(net, net.seat); }
      if (net && now - quietSince > 15 * 60e3 && where !== 'table') { const g = game; drop(); store.set('game', g); home(); tip('That game went to sleep. Tap <b>Back to your game</b> to wake it.', 5000); } }
    if (where === 'home') { if (!sparing) { heroStep(now); drew = now; } return; }
    if (where !== 'table' || !S) return;
    const list = S.frame(now), s = S.live; if (!s) return; const M = S.match;
    if (fronts !== M.k) { fronts = M.k; if (S === net) keep(); DRAW.reset(); sel = [0, 0]; lastAct = [now, now]; hint = null; reacts = S.reacts().map(r => r[0]); if (!lesson) lastCount = 0; bars(); fit(); }
    const g = [s.goal[0], s.goal[1]]; for (const e of list) { DRAW.event(e, now, S.mode === 'duo' ? null : me, s); sound(e); if (e.e === 'home') DRAW.flight(g, S.mode === 'duo'); if (lesson) lessonEvent(e, s); }
    const on = S.playing(), want = S.over() ? '' : s.phase === 'extra' || s.phase === 'closing' ? 'extra' : s.phase === 'play' && s.t >= s.len - s.cfg.rush * E.TPS ? 'rush' : 'play'; if (want && want !== tune) { SFX.music(want); } tune = want;
    // a hint after a while without a swipe: it points, you swipe
    if (hint && (now - hintAt > 400)) { const a = E.where(s, hint[0]), b = E.where(s, hint[1]); if (a < 0 || b < 0 || !E.near(a, b) || !E.fits(s, a, b, me)) hint = null; hintAt = now; }
    if (P.hints && !hint && on && !lesson && S.mode !== 'duo' && now - lastAct[me] > 5000 && now - hintAt > 400) { const m = BOT.hint(s, me); hintAt = now; if (m) hint = [s.id[m[0]], s.id[m[1]]]; }
    for (const p of [0, 1]) if (sel[p] && E.where(s, sel[p]) < 0) sel[p] = 0;
    const full = [0, 1].map(p => s.arm[p] >= s.cfg.arm && s.phase !== 'over');
    if (s.t !== stirT) { stirT = s.t; stirred = now; }
    if (!sparing) { drew = now; DRAW.frame({ s, part: S.part(now), now, view: me, duo: S.mode === 'duo', sel, fingers: S.fingers(), full, hint: on ? hint : null, winds: S.stats.winds, me: S.mode === 'duo' ? null : me, lit: lesson ? lesson.lit : null }); }
    hud(s, now); curtain(s, now); lamp(); setHalt(dimmed || REPORT.isOpen() && S.status(now) === 'paused');
    if (S.mode === 'net') S.reacts().forEach((r, p) => { if (r[0] !== reacts[p]) { reacts[p] = r[0]; bubble(p, r[1]); } });
  }
  function bubble(p, i) { document.querySelectorAll('.bub.p' + p).forEach(b => b.remove()); const G = DRAW.G, b = document.createElement('div'); b.className = 'bub p' + p; b.innerHTML = `<img src="${pic['f' + FACES[i]] || ''}" alt="">`; const up = p !== me; b.style.cssText = G.side ? (up ? `right:${Math.max(70, corner().r + 6)}px;top:64px` : 'left:20px;top:64px') : up ? `left:26px;top:${G.oy - G.C * 1.1}px` : `left:26px;top:${G.oy + G.bh - 40}px`; $('#table').appendChild(b); SFX.play('react', { n: i, me: !up }); setTimeout(() => b.remove(), 2200); }

  // ----- swipes -----
  const hold = new Map(), fx = $('#fx');
  const spot = e => { const r = fx.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const seatFor = (x, y) => S.mode === 'duo' ? (DRAW.half(x, y) ? 0 : 1) : me;
  function swap(p, idA, idB) { sel[p] = 0; lastAct[p] = Date.now(); hint = null; if (!S.playing()) return; if (S.mode === 'duo') { const a = E.where(S.live, idA), b = E.where(S.live, idB), q = a < 0 || b < 0 ? 2 : E.sideOf(a, b); if (q < 2) p = q; }   // one device: whose half the swap is in; along the middle row, whose side the finger was on
    if (S.live.stick[p] > S.live.t) return; S.act(p, { a: idA, b: idB }); }
  function yank(p, id) { sel[p] = 0; lastAct[p] = Date.now(); if (S.playing()) S.act(p, { y: id }); }
  // The other player's rows: nothing happens there, and the rows say so.
  const theirs = i => S.mode !== 'duo' && E.zoneOf(S.live, i) === 1 - me;
  function keepOff() { sel[me] = 0; lastAct[me] = Date.now(); if (!S.playing()) return; DRAW.bar(1 - me, Date.now()); SFX.play('robbed', { me: true }); if ((P.off || 0) < 3) { P.off = (P.off || 0) + 1; save(); tip('Those two rows are theirs. <b>Only they</b> can swipe there.', 2600); } }
  // From place i to its neighbor j: a mallow moved toward your end with a full arm is a yank, anything else a swap.
  function trade(p, i, j) {
    const s = S.live; if (E.isMallow(s.k[i]) && E.col(i) === E.col(j)) { const end = E.row(j) > E.row(i) ? 0 : 1; if ((S.mode === 'duo' || end === p) && s.arm[end] >= s.cfg.arm) return yank(end, s.id[i]); }
    if (theirs(i) || theirs(j)) return keepOff();
    if (s.k[j] !== E.EMPTY) swap(p, s.id[i], s.id[j]);
  }
  fx.addEventListener('pointerdown', e => {
    e.preventDefault(); $('#faces').classList.remove('on'); if (!S || !S.live) return; const [x, y] = spot(e), t = DRAW.pick(x, y); if (!t) return; const p = seatFor(x, y), s = S.live; try { fx.setPointerCapture(e.pointerId); } catch (_) {}
    { const i = E.where(s, t.id); if (i >= 0 && theirs(i) && !(E.isMallow(s.k[i]) && s.arm[p] >= s.cfg.arm)) { hold.set(e.pointerId, { used: true, p }); return keepOff(); } }     // a mallow there can still be yanked
    if (sel[p] && sel[p] !== t.id && S.playing()) { const a = E.where(s, sel[p]), b = E.where(s, t.id); if (a >= 0 && b >= 0 && E.near(a, b)) { trade(p, a, b); sel[p] = 0; hold.set(e.pointerId, { used: true, p }); return; } }
    const again = sel[p] === t.id; sel[p] = t.id; S.finger(p, t.id); hold.set(e.pointerId, { p, id: t.id, x, y, again }); if (S.playing()) SFX.play('lift', { me: true });
  });
  fx.addEventListener('pointermove', e => {
    const h = hold.get(e.pointerId); if (!h || h.used || !S || !S.live) return; const [x, y] = spot(e), dx = x - h.x, dy = y - h.y, G = DRAW.G; if (Math.max(Math.abs(dx), Math.abs(dy)) < G.C * .36) return;
    h.used = true; const s = S.live, i = E.where(s, h.id); S.finger(h.p, 0); if (i < 0) { sel[h.p] = 0; return; }
    let du = 0, dv = 0; if (G.side) { if (Math.abs(dx) > Math.abs(dy)) du = -Math.sign(dx); else dv = Math.sign(dy); } else if (Math.abs(dy) > Math.abs(dx)) du = Math.sign(dy); else dv = Math.sign(dx);
    const r = E.row(i) + (me ? -du : du), c = E.col(i) + (me ? -dv : dv);
    sel[h.p] = 0; if (r >= 0 && r < E.H && c >= 0 && c < E.W) trade(h.p, i, E.cell(r, c));
  });
  const up = e => { const h = hold.get(e.pointerId); if (!h) return; hold.delete(e.pointerId); if (S && !h.used) { S.finger(h.p, 0); if (h.again) sel[h.p] = 0; } };
  for (const n of ['pointerup', 'pointercancel']) fx.addEventListener(n, up);
  for (const n of ['touchstart', 'touchmove', 'gesturestart', 'dblclick']) $('#table').addEventListener(n, e => { if (e.cancelable && e.target === fx) e.preventDefault(); }, { passive: false });

  // ----- the lesson: small boards, hands on -----
  let lesson = null;
  const deal = (rows, o = {}) => { const s = E.newRound({ seed: 11 }); rows.split(' ').forEach((l, r) => [...l].forEach((ch, c) => { const i = E.cell(r, c); s.sp[i] = 0; s.k[i] = ch === 'M' ? E.MALLOW : 'abcdef'.indexOf(ch); })); s.len = 1e8; s.still = 1; if (o.arm) s.arm[0] = s.cfg.arm; return s; };
  const LESSON = [
    { rows: 'abcdefa cdefabc efabcde abcdefa cdeMabc efabcde abcdefa cdafabc aabbcde', lit: [[7, 2], [8, 2]], text: 'Swipe a candy onto its neighbor. Three alike in a line pop, and those columns slide <b>toward you</b>.', done: 'match' },
    { rows: 'abcdefa cdefabc efabcde abcdefa cdeMabc efaacde abcaefa cdefabc efabcde', lit: [[7, 3], [7, 4]], text: 'That’s a mallow, and you want it. Pop the candies <b>between it and you</b>.', done: 'pull' },
    { rows: 'abcdefa cdefabc efabcde abcdefa cdefabc efabcde abcdefa cdaMabc eabacde', lit: [[7, 2], [8, 2]], text: 'So close! Pop the candy under it to bring it <b>home</b>.', done: 'home' },
    { rows: 'abcdefa cdefabc efabcde abcdefa cdeMabc efaecde abceefa cdefabc efabcde', lit: [[4, 3], [4, 2]], text: 'Mallows swap too, <b>even sideways</b>, if the candy makes a match. Swipe this one onto its neighbor.', done: 'carry' },
    { rows: 'abcdefa cdefabc efabcde abcdefa cdefabc efabcde abcMefa cdefabc efabcde', arm: 1, mal: 1, text: 'Every pop fills your arm. It’s full now, so <b>swipe the mallow itself</b> toward you.', done: 'home' },
    { rows: 'abcdefa cdefabc efabcde abcdefa cdeMabc efabcde abcdefa cdafabc aabbcde', lit: [], live: 1, text: 'Sprout pulls too! Only you can swipe in <b>your two rows</b>, only they in theirs. First to two mallows.' },
  ];
  function teach(from) { lesson = { n: 0, lit: [], from, at: 0 }; const s = SES.make({ mode: 'solo', names: ['You', 'Sprout'], level: 0, twists: false }); S = s; me = 0; $('#lesson').classList.add('on'); closeOver(); lessonStep(0); bars(); show('table'); }
  function lessonStep(n) {
    const L = LESSON[n], now = Date.now(); lesson.n = n; lesson.next = 0; lesson.idle = now; lesson.live = !!L.live;
    if (L.live) { const s = E.newRound({ seed: 4242 }); s.goal = [2, 2]; s.len = 1e8; S = SES.make({ mode: 'solo', names: ['You', 'Sprout'], level: 0, twists: false }); S.lab(s, now + 1200); S.round.bot = 90; lesson.lit = []; }
    else { const s = deal(L.rows, L); S.lab(s, now); lesson.lit = L.mal ? [...s.id].filter((_, i) => E.isMallow(s.k[i])) : L.lit.map(([r, c]) => s.id[E.cell(r, c)]); }
    fronts = -1; $('#lesson').innerHTML = `<p>${L.text}</p><button class="link" data-act="skip">Skip</button>`; fit();
  }
  function lessonEvent(e, s) { const L = LESSON[lesson.n]; if (e.e === 'swap' || e.e === 'yank') { lesson.lit = []; lesson.idle = Date.now(); } if (!L.live && e.e === L.done && e.p === 0 && !lesson.next) lesson.next = Date.now() + (e.e === 'home' ? 1700 : 1500); if (e.e === 'home' || e.e === 'match') lesson.idle = Date.now(); }
  function lessonCurtain(s, now) {
    if (lesson.next && now > lesson.next) return lessonStep(lesson.n + 1);
    const L = LESSON[lesson.n]; if (!L.live && !lesson.next && !lesson.lit.length && now - lesson.idle > 2600 && E.quiet(s)) { lessonStep(lesson.n); tip('Let’s try that one again.', 1800); }
    if (L.live && s.over && !lesson.won) { lesson.won = now; SFX.play(s.over.p === 0 ? 'win' : 'level', { me: true }); }
    if (lesson.won && now - lesson.won > 1200) { P.learned = true; save(); $('#lesson').classList.remove('on'); over('learned', `<div class="pop w0"><h2>${s.over.p === 0 ? 'You’ve got it!' : 'Nearly!'}</h2><p>Four in a line make a rolling pin, an L or T makes a fizz, five make a swirl. Only you can set off yours, unless one lands in their two rows: then it’s theirs. A swap that matches nothing sticks your hands for a second.</p><div class="acts"><button class="b" data-act="${net ? 'tolobby' : 'solo'}">${net ? 'Back to your game' : 'Play the computer'}</button><button class="b small plain" data-act="${net ? 'guide' : 'home'}">${net ? 'How to play' : 'Done'}</button></div></div>`, true); }
  }
  function endLesson() { lesson = null; $('#lesson').classList.remove('on'); closeOver(); S = null; if (net) go('lobby', { road: net.line.state }); else home(); }

  // ----- sheets -----
  const guide = () => { const g = (k, b, t) => `<div class="g"><img src="${pic[k]}" alt=""><div><b>${b}</b>${t}</div></div>`; sheet(`<div class="head"><h2>How to play</h2>${X}</div>
    <p>You sit at opposite ends of one slab and both swipe at once. Bring five mallows to your pan first, or have more after two minutes.</p>
    ${g('c0', 'Match three', 'Swipe a candy onto its neighbor. They pop, and those columns slide toward whoever popped them. Candies come in from the far end.')}
    ${g('mallow', 'Pull a mallow', 'Pop the candies between it and you, or right beside it. The other player’s pops drag it back.')}
    ${g('mallow', 'Swap a mallow', 'It trades places with a candy beside, above or below it, as long as the candy makes a match. Sideways, it changes column.')}
    ${g('yank', 'Yank', 'Every pop fills your arm. When it’s full, swipe a mallow toward you: two rows, at once. If you’re two behind, your arm fills faster.')}
    ${g('goo', 'Sticky fingers', 'A swap that matches nothing sticks your hands for a second. If they beat you to it, it doesn’t.')}
    ${g('zone', 'Your two rows', 'The two tinted rows at your end are yours: only you can swipe there. The two at the far end are theirs, and the middle is for both. A yank can still pull a mallow out of their rows. Sharing one device, you each have your whole half.')}
    <h3>Specials</h3><p>The ring shows whose it is, and <b>only that player can set it off</b>. Whoever makes one owns it, but if it lands in the other player’s tinted rows, <b>it becomes theirs</b>. Popped by the wrong player, it’s just a candy. Swap two of yours together for something bigger.</p>
    ${g('pin', 'Rolling pin', 'Four in a line. Pops its whole row.')}${g('fizz', 'Fizz', 'An L or a T. Pops everything around it.')}${g('swirl', 'Swirl', 'Five in a line. Swap it with a candy to pop every one of that color.')}
    <h3>The last twenty seconds</h3>${g('gold', 'Golden mallow', 'It comes in near the end and counts as two. If you’re level on time, the next mallow home wins.')}
    <h3>Twists</h3><p>From the second round, each round can bring one. Whoever lost the last round starts with half an arm.</p>${Object.entries(E.TWISTS).filter(([k]) => k !== 'plain').map(([, t]) => `<p style="margin-top:7px"><b>${t.name}.</b> ${t.line}</p>`).join('')}
    ${lesson || (S && where === 'table') ? '' : '<button class="b" style="width:100%;margin-top:20px" data-act="learn">Try it, hands on</button>'}`); };
  const appSays = k => (window.__appAudio || {})[k] !== false, APPOFF = 'Off in Pocket Table’s settings';     // the app's own switch (apply(), below)
  const settings = () => sheet(`<div class="head"><h2>Settings</h2>${X}</div>${sw('sound', 'Sounds', appSays('fx') ? '' : APPOFF)}${sw('music', 'Music', appSays('music') ? '' : APPOFF)}${sw('hints', 'Hints', 'After five seconds without a swipe, two candies lean together. You still do the swiping.')}${sw('calm', 'Less motion')}<button class="b small plain" style="width:100%;margin-top:16px" data-act="report">Report a problem</button><p class="note" style="margin-top:16px">Taffy Pull ${VERSION.split('-').slice(0, 2).join('.')}</p>`);

  // ----- buttons -----
  const acts = {
    close, guide, settings, home() { endLessonQuiet(); home(); }, back() { keepName(); if (page && page.k === 'lobby') { sheet(`<div class="head"><h2>Leave this game?</h2>${X}</div><p>${game.other ? them() + ' will be left waiting.' : 'The code stops working.'}</p><div class="stack" style="margin-top:16px"><button class="b" data-act="leave">Leave</button><button class="b plain" data-act="close">Stay</button></div>`); } else home(); },
    online: () => go('online'), near: () => go('near'), duo: () => go('duo'), solo() { endLessonQuiet(); go('solo'); }, learn() { close(); teach(where); }, skip() { P.learned = true; save(); endLesson(); }, tolobby: () => endLesson(),
    host() { keepName(); connect('online', NET.newCode(), 0); }, join() { keepName(); const c = NET.tidy($('#cd').value); if (c.length !== 5) { $('#cd').focus(); return tip('The code has five letters and numbers.'); } connect('online', c, 1); },
    hostnear() { keepName(); connect('nearby', NET.newCode(), 0); }, joinnear(b) { keepName(); connect('nearby', b.dataset.gid, 1); },
    resume() { const g = store.get('game', null); if (g) connect(g.road, g.gid, g.seat, { other: g.other }); },
    async share() { const url = link(); if (navigator.share) { try { await navigator.share({ title: 'Taffy Pull', text: 'Pull taffy with me: ' + game.gid, url }); } catch (_) {} } else acts.copy(); }, async copy() { try { await navigator.clipboard.writeText(link()); tip('Link copied. Send it to the other player.'); } catch (_) { sheet(`<div class="head"><h2>Your link</h2>${X}</div><input class="in-t" readonly value="${esc(link())}">`); } },
    ready() { net.ready(net.seat, !net.isReady(net.seat)); quietSince = Date.now(); drawn = ''; draw(); }, help(b) { net.setup({ help: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]][+b.dataset.n] }); draw(); }, tws() { P.tws = !(net.match.tws !== false); save(); net.setup({ tws: P.tws }); draw(); },
    seg(b) { const v = +b.dataset.v; P[b.dataset.k] = v; save(); if (page && page.k === 'lobby') net.setup({ best: v }); draw(); }, level(b) { P.level = +b.dataset.v; save(); draw(); },
    sw(b) { const k = b.dataset.k; P[k] = !P[k]; save(); apply(); b.setAttribute('aria-checked', P[k]); if (page) drawn = ''; if (where === 'page' && !$('#sheet').classList.contains('on')) draw(); },
    startduo() { const s = SES.make({ mode: 'duo', best: P.best, twists: P.tws }); s.ready(0); s.ready(1); sit(s); }, startsolo() { const s = SES.make({ mode: 'solo', names: ['You', BOT.LEVELS[P.level].name], level: P.level, best: P.best, twists: P.tws }); s.ready(0); sit(s); },
    pause() { S.pause(true); if (lesson) acts.skip(); }, unpause() { S.pause(false); }, next() { S.ready(me); if (S.mode === 'duo') S.ready(1); overKey = overKey.replace(/^end/, 'x'); }, leave() { close(); if (net) leave(); else home(); },
    faces() { $('#faces').classList.toggle('on'); }, face(b) { $('#faces').classList.remove('on'); S.react(me, +b.dataset.i); },
    // from Settings or the Paused pop: those close first (a round stays paused, as Pause left it), then the sheet
    report() { const h = $('#sheet.on h2'); reported = { sheet: h ? h.textContent : null, over: overKey || null }; close(); $('#faces').classList.remove('on'); $('#tip').classList.remove('on'); if (where === 'table' && S && S.status(Date.now()) === 'paused') closeOver(); REPORT.open(); },
  };
  const endLessonQuiet = () => { if (lesson) { lesson = null; $('#lesson').classList.remove('on'); closeOver(); S = null; } };
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) { SFX.init(); SFX.play('tap'); acts[b.dataset.act](b); } else if (e.target.id === 'sheet') close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.id === 'cd') acts.join(); if (e.key === 'Enter' && e.target.id === 'nm') e.target.blur(); });
  document.addEventListener('focusout', () => setTimeout(() => { if (page && page.k === 'lobby') draw(); }, 50));
  for (const n of ['pointerdown', 'pointerup', 'touchend']) document.addEventListener(n, () => SFX.init(), { passive: true });
  function apply() { SFX.on(P.sound && appSays('fx')); SFX.musicOn(P.music && appSays('music')); DRAW.calm = P.calm; }
  // Pocket Table's own Settings (games-ios/docs/LAYOUT.md section 5): window.__appAudio = {fx, music} counts on top of the switches here,
  // and an appaudio event says it changed: the music stops or starts again and the effects stop, at once. The websites have none.
  addEventListener('appaudio', () => { apply(); if ($('#sheet.on [data-k=sound]')) settings(); });

  // ----- the toy on the title screen -----
  const H = { x: 0, y: 0, vx: 0, vy: 0, held: false, at: 0, free: 0 }, hero = $('#hero'), hg = hero.getContext('2d'); let hw = 0, hh = 0;
  function heroStep(now) {
    const w = hero.clientWidth, h = hero.clientHeight, d = Math.min(3, devicePixelRatio || 1); if (w !== hw || h !== hh || hero.width !== Math.round(w * d)) { hw = w; hh = h; hero.width = Math.round(w * d); hero.height = Math.round(h * d); }
    let dt = Math.min(.1, (now - H.at) / 1000); H.at = now; if (!H.held) { if (!P.calm && now > (H.next || 0) && now - lively < 57000 && !covered()) { H.vx += (H.dir = -(H.dir || 1)) * w * 1.1; H.next = now + 1300 + Math.random() * 1700; dt = Math.min(dt, .017); } const n = Math.max(4, Math.ceil(dt / .005)); for (let i = 0; i < n; i++) { const q = dt / n; H.vx += (-H.x * 130 - H.vx * 5.5) * q; H.vy += (-H.y * 170 - H.vy * 7) * q; H.x += H.vx * q; H.y += H.vy * q; } }
    if (w && h) DRAW.hero(hg, w, h, now, { x: H.x, y: H.y, vx: H.held ? 0 : H.vx * .05, held: H.held });
  }
  hero.addEventListener('pointerdown', e => { H.held = true; H.px = e.clientX - H.x; H.py = e.clientY - H.y; hero.setPointerCapture(e.pointerId); SFX.init(); SFX.play('lift'); }); hero.addEventListener('pointermove', e => { if (H.held) { H.x = Math.max(-hw * .38, Math.min(hw * .38, e.clientX - H.px)); H.y = Math.max(-hh * .3, Math.min(hh * .3, e.clientY - H.py)); H.vx = H.vy = 0; } });
  for (const n of ['pointerup', 'pointercancel']) hero.addEventListener(n, () => { if (H.held) { H.held = false; H.free = Date.now() + 2000; H.next = Date.now() + 2500; SFX.play('pull', { n: 2 }); } });

  // ----- coming and going, turning -----
  document.addEventListener('visibilitychange', () => { const h = document.hidden; SFX.hold(h); if (S && where === 'table' && !lesson) { if (h) { if (!S.over() && !S.paused[S.net ? S.seat : 0]) { S.pause(true); S.auto = true; S.frame(Date.now()); } } else if (S.auto) { S.auto = false; if (S.net) S.pause(false); } } lamp(); if (!h) { quietSince = Date.now(); wake(); } });
  addEventListener('pagehide', () => { NET.awake(false); if (net && game) keep(); });
  let turnT = 0; const turned = () => { const again = () => { if (where === 'table') fit(); settle(); wake(); }; again(); for (const t of [120, 450, 1100]) setTimeout(again, t); clearTimeout(turnT); };
  addEventListener('resize', turned); addEventListener('orientationchange', turned); addEventListener('sbox', turned);
  // An iPhone can leave the page scrolled by the height of the status bar after a turn or the keyboard, and then every touch lands too low: put it back
  // (not while Report a problem is open either: its text box is in a shadow root, so activeElement is the sheet, not an INPUT)
  function settle() { const a = document.activeElement, v = window.visualViewport, de = document.documentElement; if (a && a.tagName === 'INPUT' || v && v.scale > 1.02 || REPORT.isOpen()) return; if (scrollX || scrollY || de.scrollTop || document.body.scrollTop || v && v.offsetTop > 1) { scrollTo(0, 0); de.scrollTop = document.body.scrollTop = 0; } }
  addEventListener('focusout', () => setTimeout(settle, 150)); setInterval(settle, 1500);

  // ----- start -----
  function pictures() {
    const face = m => DRAW.still('mallow', 96, (g, put, z) => { put('mallow', z * 1.18); DRAW.face(g, z / 2, z / 2 + 1, z * .95, m); }); for (const f of ['calm', ...FACES]) pic['f' + f] = face(f); pic.mallow = pic.fcalm;
    for (const k of ['c0', 'c1', 'c2', 'c3', 'c4', 'swirl']) pic[k] = DRAW.still(k, 72, (g, put, z) => put(k, z * 1.12)); pic.gold = DRAW.still('gold', 72, (g, put, z) => { put('gold', z * 1.18); DRAW.face(g, z / 2, z * .58, z * .9, 'grin'); });
    pic.pin = DRAW.still('pin', 72, (g, put, z) => { put('c4', z * 1.05); put('pin', z * 1.1); }); pic.fizz = DRAW.still('fizz', 72, (g, put, z) => { put('c5', z * .98); put('fizz', z * 1.12); });
    pic.yank = DRAW.still('yank', 72, (g, put, z) => { put('mallow', z * .92, 0, -z * .1); DRAW.face(g, z / 2, z * .42, z * .74, 'wow'); g.lineCap = g.lineJoin = 'round'; for (const [c, w] of [['#fff', 11], [DRAW.COL[0], 6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(z * .34, z * .80); g.lineTo(z / 2, z * .93); g.lineTo(z * .66, z * .80); g.stroke(); } });
    pic.zone = DRAW.still('zone', 72, (g, put, z) => { g.fillStyle = '#f4e9e1'; g.beginPath(); g.roundRect(z * .17, z * .04, z * .66, z * .92, 8); g.fill(); g.save(); g.clip(); for (const p of [0, 1]) { const y = p ? z * .04 : z * .69; g.globalAlpha = .38; g.fillStyle = DRAW.COL[p]; g.fillRect(z * .17, y, z * .66, z * .27); g.globalAlpha = 1; g.fillRect(z * .17, p ? z * .3 : z * .67, z * .66, z * .035); } g.restore(); put('c4', z * .28, 0, z * .33); put('c2', z * .28, 0, -z * .33); put('mallow', z * .3); });
    pic.goo = DRAW.still('goo', 72, (g, put, z) => { DRAW.splat(g, z / 2, z / 2, z * .92, DRAW.COL[0], 0); put('c3', z * .86); });
    pic.duo = DRAW.still('duo', 200, (g, put, z) => { g.fillStyle = '#f1dfd0'; g.beginPath(); g.roundRect(z * .3, z * .1, z * .4, z * .8, 16); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(z * .33, z * .19, z * .34, z * .62, 6); g.fill(); for (const p of [0, 1]) { g.fillStyle = DRAW.COL[p]; g.beginPath(); g.roundRect(z * .33, p ? z * .125 : z * .825, z * .34, z * .05, 6); g.fill(); g.globalAlpha = .13; g.fillRect(z * .33, p ? z * .19 : z * .5, z * .34, z * .31); g.globalAlpha = 1; g.strokeStyle = DRAW.COL[p]; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; const y = p ? z * .3 : z * .7, d = p ? -1 : 1; g.beginPath(); g.moveTo(z * .5, y - d * z * .04); g.lineTo(z * .5, y + d * z * .05); g.moveTo(z * .46, y + d * z * .015); g.lineTo(z * .5, y + d * z * .055); g.lineTo(z * .54, y + d * z * .015); g.stroke(); } put('mallow', z * .2); DRAW.face(g, z / 2, z / 2, z * .16, 'calm'); });
  }
  async function start() {
    DRAW.mount($('#bg'), fx); apply(); await DRAW.load(); pictures(); try { await Promise.race([Promise.all([document.fonts.load('40px Shrikhand'), document.fonts.load('600 17px Gabarito')]), new Promise(r => setTimeout(r, 1500))]); } catch (_) {}
    home(); on = true; tick();
    const q = NET.tidy(new URLSearchParams(location.search).get('g')), g = store.get('game', null), o = new URLSearchParams(location.search).get('open'); let live = null; try { live = sessionStorage.getItem('taffy.live'); } catch (_) {}
    if (o) window.__openSaved(o);                                                              // the app opens the kept game from its own list
    else if (q.length === 5) { history.replaceState(null, '', location.pathname); if (g && g.gid === q) connect(g.road, g.gid, g.seat, { other: g.other }); else if (P.name) connect('online', q, 1); else { go('online', { code: q }); tip('Say who you are, then tap Join.', 3500); } }
    else if (live && g && Date.now() - g.at < 3 * 3600e3) connect(g.road, g.gid, g.seat, { other: g.other });
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !NET.canNear) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // The app opens the kept game from its home page, as "Back to your game" does, from whatever is showing.
  window.__openSaved = id => {
    const g = store.get('game', null); if (!g || g.gid !== id || Date.now() - g.at >= 3 * 3600e3) return false;
    close(); $('#faces').classList.remove('on'); $('#tip').classList.remove('on');
    if (net && game && game.gid === id) { if (lesson) endLesson(); else if (S !== net || where !== 'table') { S = null; closeOver(); go('lobby', { road: net.line.state }); } return true; }
    if (lesson || where === 'table') { endLessonQuiet(); home(); }
    connect(g.road, g.gid, g.seat, { other: g.other }); return true;
  };
  // Pocket Table's Delete on its home page (games-ios/docs/LAYOUT.md section 4; the app has asked): the kept game ends as Leave ends it.
  // Connected (its lobby, its round, or a lesson while it waits): Leave itself, home included. Otherwise only this device forgets it, and
  // whatever else is on the screen stays. Then the new list goes to the app at once (home() tells it).
  window.__deleteSaved = id => {
    const g = store.get('game', null); if (!g || g.gid !== id) return false;
    if (net && game && game.gid === id) { close(); $('#faces').classList.remove('on'); $('#tip').classList.remove('on'); leave(); }
    else { forget(); if (where === 'home') home(); else tellNow(); }
    return true;
  };
  start();
  return { P, acts, get S() { return S; }, get net() { return net; }, get game() { return game; }, get where() { return where; }, get lesson() { return lesson; }, get page() { return page; }, sel: () => sel, age(ms) { lively = Date.now() - ms; }, step, fit, sit, home, teach, lessonStep, LESSON, deal };
})();
window.__TP = { UI, E, BOT, DRAW, NET, SES, SFX };
