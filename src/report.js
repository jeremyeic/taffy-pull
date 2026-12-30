/*@@REPORT-BEGIN@@*/
// Report a problem: the sheet behind "Report a problem" in every game's menus (games-ios docs/LAYOUT.md section 7).
// Master copy: games-ios/report/report.js, copied into each game between its REPORT-BEGIN and REPORT-END markers by
// games-ios/tools/report_copy.py (--check). It needs nothing from the game to load, and runs in no ?applist / ?appdelete page.
//   REPORT.setup({game, state, name, build})  once, early. game: the app's id for the game ('saltmarket', 'eaves', ...);
//       state(): what someone fixing it needs to see the problem happen: the open game's record (options, seats, names,
//       moves or log), the prefs, which screen or sheet is open; null at home. name(): the player's own name, if known.
//       build: optional (the page's version is found by itself: <meta name=build>, or sw.js; in the app also the copied commit).
//   REPORT.open()  shows the sheet. Close the game's own menu first: in the app the picture is of the screen behind it.
// Websites: a report waits in localStorage ('report.queue.v1') until the relay has it, and goes again on load and when
// the device is back online. App: it goes to the app (op 'report'), which adds the picture and its own details and keeps
// it until it is sent. Errors are noted from the moment this block runs (the last 30), for the report.
const REPORT = (() => {
  const RELAY = (typeof self !== 'undefined' && self.__RELAY) || 'https://game-relay.jeremyeichhorn.workers.dev';
  const QK = 'report.queue.v1', MAXQ = 6, MAXSHOT = 600000, MAXSTATE = 280000;
  // Never in a report, at any depth of state(): what lets a device claim a seat or send the players alerts.
  const SECRET = new Set(['nonce', 'nonces', 'alertIds', 'alertId', 'alertTopic', 'pushToken', 'deviceToken']);
  const cfg = { game: '', build: '', state: null, name: null }, errs = [];
  const hidden = /[?&](applist|appdelete)=/.test(location.search);
  const app = () => { try { return (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app) || null; } catch (_) { return null; } };
  const str = v => { try { return v && v.stack ? String(v.stack) : typeof v === 'object' ? JSON.stringify(v) : String(v); } catch (_) { return String(v); } };
  const note = (kind, m) => { errs.push(new Date().toISOString().slice(11, 19) + ' ' + kind + ': ' + String(m).slice(0, 560)); if (errs.length > 30) errs.shift(); };
  addEventListener('error', e => {
    if (e.target && e.target !== window && e.target.tagName) return note('load', e.target.tagName.toLowerCase() + ' ' + (e.target.src || e.target.href || ''));
    note('error', (e.message || 'error') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno : '') + (e.error && e.error.stack ? ' | ' + String(e.error.stack).split('\n').slice(0, 4).join(' | ') : ''));
  }, true);
  addEventListener('unhandledrejection', e => note('promise', str(e.reason)));
  for (const k of ['error', 'warn']) {
    const f = console[k];
    console[k] = function (...a) { try { note('console.' + k, a.map(str).join(' ')); } catch (_) {} return f.apply(this, a); };
  }

  let ver = null;
  const version = async () => {
    if (cfg.build) return cfg.build;
    if (ver !== null) return ver;
    const m = document.querySelector('meta[name=build]');
    ver = m && !/@@/.test(m.content) ? m.content : '';
    if (!ver) try { const c = /CACHE\s*=\s*'([^']+)'/.exec(await (await fetch('sw.js', { cache: 'no-store' })).text()); if (c) ver = c[1]; } catch (_) {}
    const c = document.querySelector('meta[name=app-copy]'); if (c) ver = (ver ? ver + ' ' : '') + 'app copy ' + c.content;
    return ver;
  };
  const device = () => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, screen: [screen.width, screen.height], ua: navigator.userAgent, lang: navigator.language,
    online: navigator.onLine, standalone: !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)),
    corner: window.__sbox || null, audio: window.__appAudio || null, body: document.body ? String(document.body.className).slice(0, 200) : '', time: new Date().toString() });
  const stateNow = () => {
    if (!cfg.state) return null;
    try { const s = JSON.stringify(cfg.state(), (k, v) => SECRET.has(k) ? undefined : v); return s === undefined ? null : s.length > MAXSTATE ? { cut: s.length, start: s.slice(0, MAXSTATE) } : JSON.parse(s); }
    catch (e) { return { error: str(e).slice(0, 400) }; }
  };
  const nameNow = () => { try { return String((cfg.name && cfg.name()) || (window.__appPlayer && window.__appPlayer.name) || '').slice(0, 24); } catch (_) { return ''; } };

  // ---- the websites' queue ----
  const load = () => { try { const q = JSON.parse(localStorage.getItem(QK) || '[]'); return Array.isArray(q) ? q : []; } catch (_) { return []; } };
  const save = q => {
    for (;;) {
      try { if (q.length) localStorage.setItem(QK, JSON.stringify(q)); else localStorage.removeItem(QK); return true; }
      catch (_) { const i = q.findIndex(r => r.shot); if (i < 0) return false; q[i].shot = ''; q[i].text += ' [the picture was too big to keep on this device]'; }
    }
  };
  // Only a 2xx means the relay has it. A 400 (not a report) or a 413 with no picture left never will be: dropped.
  // Anything else (no internet, a refusal from an older relay, too many, a fault) keeps it for the next try.
  const took = new Set(), refused = new Set();
  let running = null;
  async function sendAll() {
    for (;;) {
      const q = load().filter(r => !(r.at < Date.now() - 30 * 86400e3)); if (!q.length) { save(q); break; }
      let res; try { res = await fetch(RELAY + '/report', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(q[0]) }); } catch (_) { break; }
      if (res.status === 413 && q[0].shot) { q[0].shot = ''; q[0].text += ' [the picture was too big to send]'; save(q); continue; }
      if (res.ok) took.add(q[0].qid); else if (res.status === 400 || res.status === 413) refused.add(q[0].qid); else break;
      q.shift(); save(q);
    }
  }
  function flush() {
    if (hidden || app()) return Promise.resolve();
    if (!running) running = sendAll().finally(() => { running = null; });
    return running;
  }
  if (!hidden) { addEventListener('online', () => flush()); setTimeout(flush, 4000); }

  // ---- a picture the player picks (websites) ----
  const shrink = file => new Promise(res => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      let k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), q = 0.72, d = '';
      for (let i = 0; i < 6; i++) {
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', q);
        if (d.length <= MAXSHOT) break;
        k *= 0.8; q = Math.max(0.45, q - 0.08);
      }
      URL.revokeObjectURL(u); res(d.length <= MAXSHOT ? d : '');
    };
    im.onerror = () => { URL.revokeObjectURL(u); res(''); };
    im.src = u;
  });

  // ---- the sheet ----
  let host = null;
  const CSS = `:host{all:initial}*{box-sizing:border-box}
.dim{position:fixed;inset:0;display:flex;justify-content:center;align-items:flex-start;overflow:auto;pointer-events:auto;
 padding:max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right), calc(var(--sbox-r, 0px) + 8px)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left), calc(var(--sbox-l, 0px) + 8px));
 font:16px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#f1efe8;-webkit-text-size-adjust:100%}
.card{width:100%;max-width:520px;background:#1f2329;border:1px solid #ffffff1f;border-radius:18px;padding:16px 16px 14px;box-shadow:0 12px 40px #000a;pointer-events:auto}
.top{display:flex;align-items:center;gap:8px;margin:-4px -4px 10px}.top h2{flex:1;margin:0;text-align:center;font-size:18px;font-weight:700;line-height:1.2}.top button{min-width:84px;padding:6px 12px}p{margin:0 0 10px;color:#c5c9cf;font-size:14.5px}
textarea{width:100%;min-height:118px;resize:vertical;border-radius:12px;border:1px solid #ffffff2e;background:#12151a;color:#f6f4ee;font:inherit;padding:10px 12px;outline:none}
textarea:focus{border-color:#7fb0ff}
label{display:flex;gap:10px;align-items:flex-start;margin:10px 0 0;font-size:15px;cursor:pointer}label small{display:block;color:#9aa1aa;font-size:13px}
input[type=checkbox]{width:22px;height:22px;margin:0;flex:none;accent-color:#5b9cff}
.pic{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}.pic img{max-width:84px;max-height:84px;border-radius:8px;border:1px solid #ffffff2e}.pic button{min-height:44px;padding:6px 14px;font-size:15px;font-weight:500}
button{font:inherit;font-weight:600;border-radius:12px;border:1px solid #ffffff2e;background:#2c323b;color:#f1efe8;min-height:46px;padding:8px 16px;cursor:pointer}
button.main{background:#4b8df8;border-color:#7fb0ff;color:#fff}button:disabled{opacity:.5}
.dim.short{padding-top:8px;padding-bottom:8px}.dim.short .intro{display:none}.dim.short textarea{min-height:76px}.dim.short .card{padding-top:12px}
.say{min-height:20px;margin-top:10px;font-size:14px;color:#b8e3b0}.say:empty{min-height:0;margin:0}.say.no{color:#ffc29a}`;
  const esc = e => { if (e.key === 'Escape' && host) { e.stopPropagation(); e.preventDefault(); close(); } };
  // with the on-screen keyboard up, the sheet keeps to the part of the screen still showing, and grows shorter
  const fit = () => {
    const vv = window.visualViewport, d = host && host.shadowRoot && host.shadowRoot.querySelector('.dim'); if (!vv || !d) return;
    const kb = innerHeight - vv.height > 80;
    d.style.top = kb ? vv.offsetTop + 'px' : ''; d.style.height = kb ? vv.height + 'px' : ''; d.style.bottom = kb ? 'auto' : '';
    d.classList.toggle('short', kb || innerHeight < 560);
  };
  const vvOn = on => { const vv = window.visualViewport; if (!vv) return; for (const t of ['resize', 'scroll']) vv[on ? 'addEventListener' : 'removeEventListener'](t, fit); };
  const close = () => { if (host) { host.remove(); host = null; removeEventListener('keydown', esc, true); vvOn(false); } };

  async function open(opts = {}) {
    if (hidden || host) return;
    const a = app();
    host = document.createElement('div'); host.id = 'report-sheet';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;background:rgba(0,0,0,.6)';
    // what happens in the sheet stays in the sheet: the game's own keys and touches don't see it
    for (const t of ['keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'wheel', 'contextmenu'])
      host.addEventListener(t, e => e.stopPropagation());
    let thumb = null;
    if (a) {   // the app takes the picture before the sheet is drawn
      await new Promise(r => setTimeout(r, opts.wait == null ? 320 : opts.wait));
      thumb = await new Promise(res => { const t = setTimeout(() => res(null), 2000); window.__reportSnapped = d => { clearTimeout(t); res(d || null); }; try { a.postMessage({ op: 'snap' }); } catch (_) { clearTimeout(t); res(null); } });
    }
    if (!host) return;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="dim"><div class="card" role="dialog" aria-label="Report a problem">
<div class="top"><button class="no" type="button">Cancel</button><h2>Report a problem</h2><button class="main go" type="button" disabled>Send</button></div>
<p class="intro">Say what happened, and what you expected to happen. It goes to the people making these games.</p>
<textarea maxlength="4000" placeholder="What went wrong?"></textarea>
${cfg.state ? '<label><input type="checkbox" class="st" checked><span>Include this game<small>Its moves, names and settings</small></span></label>' : ''}
${a ? (thumb ? `<label class="pic"><input type="checkbox" class="sh" checked><img alt="" src="${thumb}"><span>Include this picture of the screen</span></label>` : '')
    : '<div class="pic"><button class="add" type="button">Add a screenshot…</button><img alt="" hidden><button class="rm" type="button" hidden>Remove</button><input type="file" accept="image/*" hidden></div>'}
<div class="say" aria-live="polite"></div></div></div>`;
    document.body.appendChild(host); vvOn(true); fit();
    const $ = s => root.querySelector(s), ta = $('textarea'), go = $('.go'), say = $('.say');
    let pic = '';
    const ready = () => { go.disabled = !(ta.value.trim() || pic); };
    ta.addEventListener('input', ready);
    $('.no').addEventListener('click', close);
    addEventListener('keydown', esc, true);
    if (!a) {
      const f = $('input[type=file]'), im = $('.pic img'), rm = $('.rm'), add = $('.add');
      add.addEventListener('click', () => f.click());
      f.addEventListener('change', async () => {
        if (!f.files[0]) return;
        add.disabled = true; pic = await shrink(f.files[0]); add.disabled = false; f.value = '';
        im.hidden = rm.hidden = !pic; if (pic) im.src = pic; add.textContent = pic ? 'Change' : 'That picture could not be read: another…'; ready();
      });
      rm.addEventListener('click', () => { pic = ''; im.hidden = rm.hidden = true; add.textContent = 'Add a screenshot…'; ready(); });
    }
    go.addEventListener('click', async () => {
      go.disabled = true; say.className = 'say'; say.textContent = 'Sending…';
      const st = $('.st'), r = { v: 1, game: cfg.game, build: await version(), where: a ? 'app' : 'web', name: nameNow(), text: ta.value.trim(),
        device: device(), state: st && !st.checked ? null : stateNow(), errors: errs.slice(), url: location.href.split('#')[0].slice(0, 400), shot: '' };
      let sent = false;
      if (a) {
        const sh = $('.sh');
        sent = await new Promise(res => { const t = setTimeout(() => res(false), 8000); window.__reportDone = o => { clearTimeout(t); res(o && o.sent === true ? true : o && o.refused ? null : false); }; try { a.postMessage({ op: 'report', report: r, shot: !!(sh && sh.checked) }); } catch (_) { clearTimeout(t); res(false); } });
      } else {
        r.shot = pic; r.qid = Math.random().toString(36).slice(2, 10); r.at = Date.now();
        const q = load(); q.push(r); while (q.length > MAXQ) q.shift();
        if (!save(q)) { say.className = 'say no'; say.textContent = 'This device has no room to keep it. Try again without the picture.'; go.disabled = false; return; }
        await flush(); if (load().some(x => x.qid === r.qid)) await flush();     // a send already under way may have missed it
        sent = took.has(r.qid) ? true : refused.has(r.qid) ? null : false;
      }
      say.className = sent ? 'say' : 'say no';
      say.textContent = sent ? 'Sent. Thank you!' : sent === null ? 'It couldn’t be sent: the report was refused.' : 'Kept on this device: it goes as soon as there is internet.';
      setTimeout(close, sent ? 1400 : 2600);
    });
    ready();
    setTimeout(() => { try { ta.focus({ preventScroll: true }); } catch (_) {} }, 60);
  }

  return { setup: o => { Object.assign(cfg, o || {}); }, open, close, flush, errors: () => errs.slice(), isOpen: () => !!host };
})();
window.REPORT = REPORT;
/*@@REPORT-END@@*/
