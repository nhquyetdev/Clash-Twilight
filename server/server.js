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

const hub = new Hub();

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, players: hub.players.size, rooms: hub.rooms.size }));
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

server.listen(PORT, () => console.log(`River Clash server: http://localhost:${PORT}`));
