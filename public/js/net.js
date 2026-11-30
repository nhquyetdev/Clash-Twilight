// ============================================================
// js/net.js — Kết nối WebSocket, tự kết nối lại, giữ token
// Nếu client host ở chỗ khác server (vd. GitHub Pages + Render):
//   sửa SERVER_URL bên dưới, hoặc mở trang với ?server=wss://ten-app.onrender.com/ws
// ============================================================
const Net = (() => {
  const SERVER_URL = ''; // để trống = cùng địa chỉ với trang

  function resolveUrl() {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    if (SERVER_URL) return SERVER_URL;
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  }

  const handlers = {};
  let ws = null;
  let retry = 0;
  let name = '';
  let statusFn = () => {};
  let pingTimer = null;
  let rtt = 0;

  function on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); }
  function emit(type, data) { (handlers[type] || []).forEach((fn) => fn(data)); }

  function connect(playerName) {
    name = playerName;
    statusFn('wait');
    ws = new WebSocket(resolveUrl());
    ws.onopen = () => {
      retry = 0;
      statusFn('on');
      ws.send(JSON.stringify({ t: 'hello', name, token: localStorage.getItem('rc_token') }));
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send('ping', { ts: performance.now() }), 5000);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === 'welcome') localStorage.setItem('rc_token', m.token);
      if (m.t === 'pong') rtt = Math.round(performance.now() - m.ts);
      emit(m.t, m);
    };
    ws.onclose = () => {
      clearInterval(pingTimer);
      statusFn('off');
      // Tự kết nối lại (host free có thể ngắt socket định kỳ)
      const delay = Math.min(8000, 500 * Math.pow(2, retry++));
      setTimeout(() => connect(name), delay);
    };
  }

  function send(t, data = {}) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t, ...data }));
  }

  return { connect, send, on, onStatus: (fn) => (statusFn = fn), get rtt() { return rtt; } };
})();
