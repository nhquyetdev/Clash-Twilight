// ============================================================
// server/lobby.js — Người chơi, phòng, chọn vị trí, sẵn sàng, chat
// Giao thức: mọi message là JSON { t: 'loại', ...dữ liệu }
// ============================================================
const crypto = require('crypto');
const C = require('../shared/config');
const H = require('../shared/heroes');
const Maps = require('../shared/maps');
const { validDeck } = require('../shared/cards');
const { Match } = require('./game');

const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || 'Player';
}
function cleanText(s) {
  return String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, C.CHAT_MAX_LEN);
}

class Hub {
  constructor() {
    this.players = new Map(); // id -> player
    this.byToken = new Map(); // token -> player
    this.rooms = new Map();   // code -> room
  }

  // ---------------- Kết nối ----------------
  onConnection(ws) {
    let player = null;
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch (e) { return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'hello') { player = this.hello(ws, msg); return; }
      if (!player) return;
      this.handle(player, msg);
    });
    ws.on('close', () => { if (player && player.ws === ws) this.disconnected(player); });
  }

  hello(ws, msg) {
    let p = msg.token && this.byToken.get(String(msg.token));
    if (p) {
      // Kết nối lại: gắn socket mới vào người chơi cũ
      const old = p.ws;
      clearTimeout(p.dropTimer);
      p.ws = ws; p.connected = true;
      if (old && old !== ws) try { old.close(4000); } catch (e) {}
      if (msg.name) p.name = cleanName(msg.name);
    } else {
      p = { id: rid(4), token: rid(12), name: cleanName(msg.name), ws, connected: true, room: null, lastChat: 0 };
      this.players.set(p.id, p);
      this.byToken.set(p.token, p);
    }
    this.send(p, { t: 'welcome', id: p.id, token: p.token, name: p.name, version: C.VERSION });
    const room = p.room && this.rooms.get(p.room);
    if (room) {
      this.broadcastRoom(room);
      if (room.match) this.send(p, { t: 'match_start', ...room.match.initInfo(), you: this.slotOf(room, p.id) });
    } else {
      this.sendRoomList(p);
    }
    return p;
  }

  disconnected(p) {
    p.connected = false;
    const room = p.room && this.rooms.get(p.room);
    if (room) this.broadcastRoom(room);
    // Giữ chỗ một lúc để reconnect (host free hay rớt socket)
    p.dropTimer = setTimeout(() => this.removePlayer(p), C.RECONNECT_GRACE_MS);
  }

  removePlayer(p) {
    if (p.connected) return;
    this.leaveRoom(p);
    this.players.delete(p.id);
    this.byToken.delete(p.token);
  }

  // ---------------- Định tuyến message ----------------
  handle(p, m) {
    switch (m.t) {
      case 'room_list': return this.sendRoomList(p);
      case 'room_create': return this.createRoom(p, m.map);
      case 'room_join': return this.joinRoom(p, String(m.code || '').toUpperCase());
      case 'room_leave': return this.leaveRoom(p, true);
      case 'slot_pick': return this.pickSlot(p, m.slot);
      case 'ready': return this.setReady(p, !!m.value);
      case 'hero_pick': return this.pickHero(p, m.hero);
      case 'map_pick': return this.pickMap(p, m.map);
      case 'deck_set': if (validDeck(m.deck, C.DECK_SIZE)) p.deck = m.deck.slice(); return;
      case 'chat': return this.chat(p, m.scope === 'team' ? 'team' : 'all', m.text);
      case 'set_name': p.name = cleanName(m.name); return this.refreshRoomOf(p);
      case 'input': {
        const room = p.room && this.rooms.get(p.room);
        if (room && room.match) room.match.input(this.slotOf(room, p.id), m);
        return;
      }
      case 'ping': return this.send(p, { t: 'pong', ts: m.ts });
    }
  }

  // ---------------- Phòng ----------------
  newCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }

  createRoom(p, mapId) {
    this.leaveRoom(p);
    const room = { code: this.newCode(), hostId: p.id, members: new Map(), status: 'lobby', match: null, countdown: null, mapId: Maps.MAPS[mapId] ? mapId : Maps.DEFAULT };
    this.rooms.set(room.code, room);
    this.joinRoom(p, room.code);
  }

  joinRoom(p, code) {
    const room = this.rooms.get(code);
    if (!room) return this.error(p, 'err_room_not_found');
    if (room.members.has(p.id)) return this.broadcastRoom(room);
    const M = Maps.get(room.mapId);
    if (room.members.size >= M.MAX_PLAYERS) return this.error(p, 'err_room_full');
    if (room.status !== 'lobby') return this.error(p, 'err_room_playing');
    this.leaveRoom(p);
    // Tự xếp vào ô trống, ưu tiên người thả quân
    const order = [...M.SLOTS.filter((s) => s.endsWith('_cmd')), ...M.SLOTS.filter((s) => !s.endsWith('_cmd'))];
    const taken = new Set([...room.members.values()].map((m) => m.slot));
    const slot = order.find((s) => !taken.has(s)) || null;
    room.members.set(p.id, { slot, ready: false, hero: null });
    p.room = code;
    this.systemChat(room, 'sys_joined', { name: p.name });
    this.broadcastRoom(room);
    this.broadcastRoomList();
  }

  leaveRoom(p, explicit = false) {
    const room = p.room && this.rooms.get(p.room);
    p.room = null;
    if (!room) return;
    room.members.delete(p.id);
    if (room.match) room.match.playerLeft(p.id);
    this.cancelCountdown(room);
    if (room.members.size === 0) {
      if (room.match) room.match.stop();
      this.rooms.delete(room.code);
    } else {
      if (room.hostId === p.id) room.hostId = room.members.keys().next().value;
      this.systemChat(room, 'sys_left', { name: p.name });
      this.broadcastRoom(room);
    }
    if (explicit) this.sendRoomList(p);
    this.broadcastRoomList();
  }

  pickSlot(p, slot) {
    const room = p.room && this.rooms.get(p.room);
    if (!room || room.status !== 'lobby') return;
    if (!Maps.get(room.mapId).SLOTS.includes(slot)) return;
    for (const [id, m] of room.members) if (id !== p.id && m.slot === slot) return this.error(p, 'err_slot_taken');
    const me = room.members.get(p.id);
    me.slot = slot; me.ready = false;
    this.cancelCountdown(room);
    this.broadcastRoom(room);
  }

  // Chủ phòng đổi map
  pickMap(p, mapId) {
    const room = p.room && this.rooms.get(p.room);
    if (!room || room.status !== 'lobby' || room.hostId !== p.id || !Maps.MAPS[mapId]) return;
    room.mapId = mapId;
    const M = Maps.get(mapId);
    for (const m of room.members.values()) { if (!M.SLOTS.includes(m.slot)) m.slot = null; m.ready = false; }
    this.cancelCountdown(room);
    this.broadcastRoom(room);
    this.broadcastRoomList();
  }

  pickHero(p, hero) {
    const room = p.room && this.rooms.get(p.room);
    if (!room || room.status === 'playing') return;
    const me = room.members.get(p.id);
    if (C.roleOfSlot(me.slot) !== 'hero') return;
    me.hero = H.list.includes(hero) ? hero : null; // null = ngẫu nhiên
    this.broadcastRoom(room);
  }

  setReady(p, value) {
    const room = p.room && this.rooms.get(p.room);
    if (!room || room.status === 'playing') return;
    const me = room.members.get(p.id);
    if (!me.slot) return this.error(p, 'err_pick_slot');
    me.ready = value;
    this.broadcastRoom(room);
    this.checkStart(room);
  }

  canStart(room) {
    const slots = [...room.members.values()];
    const has = (s) => slots.some((m) => m.slot === s);
    return has('blue_cmd') && has('red_cmd') && slots.length >= 2 && slots.every((m) => m.slot && m.ready);
  }

  checkStart(room) {
    if (!this.canStart(room)) return this.cancelCountdown(room);
    if (room.status === 'countdown') return;
    room.status = 'countdown';
    let n = C.START_COUNTDOWN;
    this.broadcast(room, { t: 'countdown', n });
    room.countdown = setInterval(() => {
      n--;
      if (n > 0) return this.broadcast(room, { t: 'countdown', n });
      clearInterval(room.countdown); room.countdown = null;
      this.startMatch(room);
    }, 1000);
  }

  cancelCountdown(room) {
    if (room.status !== 'countdown') return;
    clearInterval(room.countdown); room.countdown = null;
    room.status = 'lobby';
    this.broadcast(room, { t: 'countdown', n: 0 });
  }

  startMatch(room) {
    room.status = 'playing';
    const slots = {}, heroTypes = {}, decks = {};
    for (const [id, m] of room.members) {
      slots[m.slot] = id;
      const pl = this.players.get(id);
      if (C.roleOfSlot(m.slot) === 'cmd' && pl && pl.deck) decks[C.teamOfSlot(m.slot)] = pl.deck;
      if (C.roleOfSlot(m.slot) === 'hero') heroTypes[C.teamOfSlot(m.slot)] = m.hero;
    }
    room.match = new Match({
      slots, heroTypes, decks, mapId: room.mapId,
      onSnapshot: (snap) => this.sendSnapshot(room, snap),
      onEvent: (ev) => this.broadcast(room, { t: 'ev', ...ev }),
      onEnd: (result) => this.endMatch(room, result),
    });
    for (const [id, m] of room.members) {
      const p = this.players.get(id);
      if (p) this.send(p, { t: 'match_start', ...room.match.initInfo(), you: m.slot });
    }
    this.broadcastRoom(room);
    this.broadcastRoomList();
    room.match.start();
  }

  endMatch(room, result) {
    this.broadcast(room, { t: 'match_end', ...result });
    room.match = null;
    room.status = 'lobby';
    for (const m of room.members.values()) m.ready = false;
    this.broadcastRoom(room);
    this.broadcastRoomList();
  }

  // Snapshot chung + phần riêng (tay bài) cho từng người
  sendSnapshot(room, snap) {
    const base = JSON.stringify({ t: 'snap', ...snap });
    for (const [id, m] of room.members) {
      const p = this.players.get(id);
      if (!p || !p.connected || !room.match) continue;
      const priv = room.match.privateFor(m.slot);
      p.ws.send(priv ? base.slice(0, -1) + ',"me":' + JSON.stringify(priv) + '}' : base);
    }
  }

  slotOf(room, id) { const m = room.members.get(id); return m ? m.slot : null; }

  // ---------------- Chat ----------------
  chat(p, scope, text) {
    const room = p.room && this.rooms.get(p.room);
    text = cleanText(text);
    if (!room || !text) return;
    const now = Date.now();
    if (now - p.lastChat < C.CHAT_RATE_MS) return this.error(p, 'err_chat_fast');
    p.lastChat = now;
    const slot = this.slotOf(room, p.id);
    const team = C.teamOfSlot(slot);
    if (scope === 'team' && !team) scope = 'all';
    const msg = { t: 'chat', scope, team, from: p.id, name: p.name, slot, text, ts: now };
    for (const [id, m] of room.members) {
      if (scope === 'team' && C.teamOfSlot(m.slot) !== team) continue;
      const q = this.players.get(id);
      if (q) this.send(q, msg);
    }
  }

  systemChat(room, key, params) {
    this.broadcast(room, { t: 'chat', scope: 'sys', key, params, ts: Date.now() });
  }

  // ---------------- Gửi ----------------
  send(p, obj) { if (p && p.ws && p.connected) p.ws.send(JSON.stringify(obj)); }
  error(p, key) { this.send(p, { t: 'error', key }); }

  broadcast(room, obj) {
    const s = JSON.stringify(obj);
    for (const id of room.members.keys()) {
      const p = this.players.get(id);
      if (p && p.connected) p.ws.send(s);
    }
  }

  roomState(room) {
    return {
      t: 'room_state', code: room.code, hostId: room.hostId, status: room.status, map: room.mapId,
      canStart: this.canStart(room),
      members: [...room.members].map(([id, m]) => {
        const p = this.players.get(id);
        return { id, name: p ? p.name : '?', slot: m.slot, ready: m.ready, hero: m.hero, connected: !!(p && p.connected) };
      }),
    };
  }
  broadcastRoom(room) { this.broadcast(room, this.roomState(room)); }
  refreshRoomOf(p) { const r = p.room && this.rooms.get(p.room); if (r) this.broadcastRoom(r); }

  roomListMsg() {
    return {
      t: 'room_list',
      rooms: [...this.rooms.values()].map((r) => ({
        code: r.code, count: r.members.size, status: r.status, map: r.mapId, max: Maps.get(r.mapId).MAX_PLAYERS,
        host: (this.players.get(r.hostId) || {}).name || '?',
      })),
    };
  }
  sendRoomList(p) { this.send(p, this.roomListMsg()); }
  broadcastRoomList() {
    const s = JSON.stringify(this.roomListMsg());
    for (const p of this.players.values()) if (!p.room && p.connected) p.ws.send(s);
  }
}

module.exports = { Hub };
