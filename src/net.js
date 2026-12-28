// Taffy Pull: the roads between two devices. A road only carries small JSON packets, to whoever else is in the game and as fast as it
// can; it may lose some while it reconnects (session.js repeats what matters). Nothing is stored anywhere.
//   online: the game relay's live frames (relay/worker.js: '~' + text on the game's WebSocket goes to the other sockets)
//   nearby: the Pocket Table app's `live` op, device to device with no internet (games-ios App/Sources/Nearby.swift)
const NET = (() => {
  const BASE = (typeof self !== 'undefined' && self.__RELAY) || 'https://game-relay.jeremyeichhorn.workers.dev', WS = BASE.replace(/^http/, 'ws');
  const ALPH = 'abcdefghjkmnpqrstuvwxyz23456789';                    // no 0/o, 1/l/i
  const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), x => ALPH[x % ALPH.length]).join('');
  const tidy = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  const check = gid => { let h = 2166136261; for (const ch of 'taffy' + gid) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0).toString(36).slice(-4).padStart(4, '0'); };
  const topic = gid => 'taffy-' + gid + '-' + check(gid);
  const H = typeof window !== 'undefined' && window.webkit && window.webkit.messageHandlers, bridge = H && H.nearby, app = H && H.app;

  function online(gid, { msg, state }) {
    let ws = null, timer = 0, tries = 0, done = false, ping = 0, got = 0; const set = s => { road.state = s; state(s); };
    const road = { kind: 'online', state: 'connecting', send, close };
    function open() {
      clearTimeout(timer); if (done || ws) return; set('connecting');
      let s; try { s = new WebSocket(WS + '/' + topic(gid) + '/ws?since=999999999'); } catch (_) { later(); return; }
      ws = s; const slow = setTimeout(() => { if (ws === s && s.readyState !== 1) drop(s); }, 8000);
      s.onopen = () => { clearTimeout(slow); if (ws !== s) return; tries = 0; got = Date.now(); set('open'); };
      s.onmessage = e => { if (ws !== s) return; got = Date.now(); const d = e.data; if (typeof d === 'string' && d[0] === '~') { let o; try { o = JSON.parse(d.slice(1)); } catch (_) { return; } msg(o); } };
      s.onclose = s.onerror = () => { clearTimeout(slow); drop(s); };
    }
    function drop(s) { if (ws !== s) return; ws = null; try { s.close(); } catch (_) {} if (!done) { set('connecting'); later(); } }
    function later() { clearTimeout(timer); if (!done) timer = setTimeout(open, Math.min(8000, 300 * 2 ** tries++)); }
    function send(o) { if (ws && ws.readyState === 1 && ws.bufferedAmount < 20000) try { ws.send('~' + JSON.stringify(o)); } catch (_) {} }
    function close() { done = true; clearTimeout(timer); clearInterval(ping); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); const s = ws; ws = null; if (s) try { s.close(); } catch (_) {} set('off'); }
    // a socket that died while the device slept can look open for a long time: ping it, and start again if nothing comes back
    const wake = () => { if (document.visibilityState === 'hidden' || done) return; tries = 0; if (!ws) return open(); const s = ws, t = Date.now(); try { s.send('ping'); } catch (_) {} setTimeout(() => { if (ws === s && got < t) drop(s); }, 2500); };
    ping = setInterval(() => { if (ws && ws.readyState === 1) { try { ws.send('ping'); } catch (_) {} if (Date.now() - got > 25000) drop(ws); } }, 10000);
    addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
    setTimeout(open, 0); return road;
  }

  // ----- nearby, in the app -----
  let near = null, rooms = null;                                       // the open road, and who wants the list of games
  const tell = o => { try { bridge.postMessage(o); } catch (_) {} };
  if (bridge) window.__near = {
    live(gid, text) { if (near && near.gid === gid) { let o; try { o = JSON.parse(text); } catch (_) { return; } near.msg(o); } },
    status(gid, s, n) { if (near && near.gid === gid) near.set(s === 'denied' ? 'denied' : n > 0 ? 'open' : 'connecting'); },
    rooms(list) { if (rooms) rooms(list || []); },
    msgs() {}, sent() {}, reply() {}, here() {}, left() {}, shown() {}, alerts() {},
  };
  function nearby(gid, { msg, state, host, label }) {
    const road = { kind: 'nearby', state: 'connecting', gid, msg, set(s) { road.state = s; state(s); }, send(o) { tell({ op: 'live', gid, m: JSON.stringify(o) }); },
      close() { if (near === road) near = null; tell({ op: 'close', gid }); road.set('off'); } };
    near = road; const o = { op: 'open', gid, label: label || '' }; if (host) o.host = true; tell(o); return road;
  }
  return { newCode, tidy, topic, online, nearby, canNear: !!bridge, BASE,
    browse(f) { rooms = f; if (bridge) tell({ op: 'browse', on: !!f }); },
    awake(on) { if (app) { try { app.postMessage({ op: 'awake', on: !!on }); } catch (_) {} } else lock(on); },
    home() { try { app.postMessage({ op: 'home' }); } catch (_) {} } };
  // keep the screen lit during a round (websites: the wake lock, where there is one)
  var held = null; async function lock(on) { try { if (on && !held && navigator.wakeLock) { held = await navigator.wakeLock.request('screen'); held.addEventListener('release', () => { held = null; }); } else if (!on && held) { held.release(); held = null; } } catch (_) { held = null; } }
})();
