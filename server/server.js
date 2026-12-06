// ============================================================
// server/server.js — Điểm khởi động: phục vụ file tĩnh + WebSocket
// Chạy:  node server/server.js   (mặc định cổng 3000, hoặc biến PORT)
// ============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const { attachWebSocket } = require('./ws');
const { Hub } = require('./lobby');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const SHARED = path.join(ROOT, 'shared');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

// Thử nhanh các giai đoạn trận: TEST_PHASES="20,40,60" node server/server.js  (x2 lúc 20s, chốt lúc 40s, hết trận 60s)
if (process.env.TEST_PHASES) {
  const C = require('../shared/config');
  const [a, b, c] = process.env.TEST_PHASES.split(',').map(Number);
  Object.assign(C, { PHASE_DOUBLE_AT: a, PHASE_CHECK_AT: b, MATCH_TIME: c });
  console.log('TEST_PHASES', a, b, c);
}

// Thử cửa hàng: TEST_GOLD=1000 node server/server.js  (hero bắt đầu với 1000 vàng)
if (process.env.TEST_GOLD) { require('../shared/config').GOLD_START = +process.env.TEST_GOLD; console.log('TEST_GOLD', process.env.TEST_GOLD); }

const hub = new Hub();

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, players: hub.players.size, rooms: hub.rooms.size }));
  }
  // Danh sách ảnh có sẵn trong public/img → client chỉ tải ảnh tồn tại (đỡ lỗi 404)
  if (url === '/api/images') {
    const out = [];
    const walk = (dir, rel) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        if (f.isDirectory()) walk(path.join(dir, f.name), rel + f.name + '/');
        else if (/\.(png|webp|jpe?g|gif)$/i.test(f.name)) out.push(rel + f.name);
      }
    };
    try { walk(path.join(PUBLIC, 'img'), 'img/'); } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify(out));
  }
  let base = PUBLIC;
  if (url.startsWith('/shared/')) { base = SHARED; url = url.slice('/shared'.length); }
  if (url.endsWith('/')) url += 'index.html';
  const file = path.normalize(path.join(base, url));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

attachWebSocket(server, (ws) => hub.onConnection(ws));

server.listen(PORT, () => console.log(`Clash: Twilight server: http://localhost:${PORT}`));
