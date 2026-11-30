// ============================================================
// server/game.js — Mô phỏng trận đấu (server quyết định mọi thứ)
// Client chỉ gửi INPUT, server tính toán và gửi SNAPSHOT.
// Hiện có: nhà (bắn), hero (người hoặc AI), elixir, giờ, thắng/thua.
// Lệnh sau: thêm units/cards vào this.units + xử lý input 'deploy'.
// ============================================================
const C = require('../shared/config');

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r1 = (v) => Math.round(v * 100) / 100;
const radiusOf = (e) => (e.uid ? C.TOWER_STATS[e.kind].radius : e.radius || 0.5);

class Match {
  constructor({ slots, onSnapshot, onEvent, onEnd }) {
    this.slots = slots; // { blue_cmd: playerId, blue_hero: playerId|undefined, ... }
    this.onSnapshot = onSnapshot;
    this.onEvent = onEvent;
    this.onEnd = onEnd;
    this.time = 0;
    this.running = false;
    this.nextEntityId = 1;

    this.towers = [...C.towerLayout('blue'), ...C.towerLayout('red')].map((t) => {
      const s = C.TOWER_STATS[t.kind];
      return { ...t, hp: s.hp, maxHp: s.hp, cdLeft: 0, active: t.kind !== 'king' };
    });

    this.teams = {
      blue: { elixir: C.ELIXIR_START },
      red: { elixir: C.ELIXIR_START },
    };

    this.heroes = {
      blue: this.makeHero('blue'),
      red: this.makeHero('red'),
    };

    this.units = []; // dành cho quân lính (lệnh sau)
  }

  makeHero(team) {
    const spawn = this.spawnPoint(team);
    const st = C.heroStats(1);
    return {
      id: 'hero_' + team, team, level: 1,
      x: spawn.x, y: spawn.y, hp: st.maxHp, maxHp: st.maxHp,
      alive: true, respawnIn: 0, cdLeft: 0,
      target: null,          // điểm đến do người chơi click
      ai: !this.slots[team + '_hero'],
      facing: team === 'blue' ? -1 : 1,
      moving: false,
    };
  }

  spawnPoint(team) {
    const k = C.towerLayout(team).find((t) => t.kind === 'king');
    return { x: k.x, y: k.y + (team === 'blue' ? -2.2 : 2.2) };
  }

  initInfo() {
    return {
      matchTime: C.MATCH_TIME,
      heroAI: { blue: this.heroes.blue.ai, red: this.heroes.red.ai },
      slots: this.slots,
    };
  }

  // ---------------- Vòng lặp ----------------
  start() {
    this.running = true;
    const dt = 1 / C.TICK_RATE;
    const snapEvery = Math.round(C.TICK_RATE / C.SNAPSHOT_RATE);
    let tick = 0;
    this.loop = setInterval(() => {
      if (!this.running) return;
      this.update(dt);
      if (++tick % snapEvery === 0) this.onSnapshot(this.snapshot());
    }, 1000 / C.TICK_RATE);
  }

  stop() { this.running = false; clearInterval(this.loop); }

  update(dt) {
    this.time += dt;

    // Elixir
    for (const tm of Object.values(this.teams))
      tm.elixir = Math.min(C.ELIXIR_MAX, tm.elixir + C.ELIXIR_PER_SEC * dt);

    // Hero level theo thời gian
    const lv = Math.min(C.HERO_MAX_LEVEL, 1 + Math.floor(this.time / C.HERO_LEVEL_EVERY));
    for (const h of Object.values(this.heroes)) {
      if (h.level !== lv) {
        const oldMax = h.maxHp;
        h.level = lv;
        h.maxHp = C.heroStats(lv).maxHp;
        if (h.alive) h.hp += h.maxHp - oldMax;
        this.onEvent({ e: 'levelup', team: h.team, level: lv });
      }
      this.updateHero(h, dt);
    }

    // Nhà bắn
    for (const t of this.towers) this.updateTower(t, dt);

    this.checkEnd();
  }

  // ---------------- Hero ----------------
  updateHero(h, dt) {
    if (!h.alive) {
      h.respawnIn -= dt;
      if (h.respawnIn <= 0) {
        const sp = this.spawnPoint(h.team);
        Object.assign(h, { alive: true, x: sp.x, y: sp.y, hp: h.maxHp, target: null, cdLeft: 0 });
        this.onEvent({ e: 'respawn', team: h.team });
      }
      return;
    }
    const st = C.heroStats(h.level);
    h.cdLeft = Math.max(0, h.cdLeft - dt);

    // Hồi máu khi đứng gần nhà chính của mình
    if (dist(h, this.spawnPoint(h.team)) < C.HERO_HOME_RADIUS)
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * C.HERO_HOME_REGEN * dt);

    let attackTarget = null;
    let moveTo = null;

    if (h.ai) {
      ({ attackTarget, moveTo } = this.heroAI(h, st));
    } else {
      // Người điều khiển: tự đánh mục tiêu gần nhất trong tầm, đi theo điểm click
      attackTarget = this.nearestEnemy(h, st.range + 0.3);
      moveTo = h.target;
      if (attackTarget && h.target && h.target.attack) moveTo = null;
    }

    if (attackTarget && dist(h, attackTarget) <= st.range + radiusOf(attackTarget)) {
      h.moving = false;
      if (h.cdLeft <= 0) {
        h.cdLeft = st.cd;
        this.damage(attackTarget, st.dmg, h);
        this.onEvent({ e: 'hit', from: h.id, to: attackTarget.uid || attackTarget.id, kind: 'melee' });
      }
      return;
    }
    if (attackTarget && h.ai) moveTo = { x: attackTarget.x, y: attackTarget.y };

    if (moveTo) {
      const arrived = this.moveAlongPath(h, moveTo, st.speed * dt);
      h.moving = !arrived;
      if (arrived && !h.ai) h.target = null;
    } else h.moving = false;
  }

  heroAI(h, st) {
    const enemyHero = this.heroes[C.enemyOf(h.team)];
    const home = this.spawnPoint(h.team);
    // Máu thấp → về nhà hồi máu, đầy lại mới đi tiếp
    if (h.hp < h.maxHp * 0.3) h.retreating = true;
    if (h.retreating && h.hp >= h.maxHp * 0.95) h.retreating = false;
    if (h.retreating) return { attackTarget: null, moveTo: home };
    // Hero địch ở gần → đánh
    if (enemyHero.alive && dist(h, enemyHero) < 5) return { attackTarget: enemyHero, moveTo: null };
    // Đủ level → đẩy nhà gần nhất
    if (h.level >= C.HERO_AI_PUSH_LEVEL) {
      const tower = this.nearestAliveTower(h, C.enemyOf(h.team));
      if (tower) return { attackTarget: tower, moveTo: null };
    }
    // Còn lại: giữ cầu phía hero địch đang đứng
    const bridge = C.BRIDGES.reduce((a, b) => (Math.abs(b.x - enemyHero.x) < Math.abs(a.x - enemyHero.x) ? b : a));
    const guardY = h.team === 'blue' ? C.RIVER_Y1 + 2.5 : C.RIVER_Y0 - 2.5;
    return { attackTarget: null, moveTo: { x: bridge.x, y: guardY } };
  }

  // Đi tới đích; nếu phải qua sông thì đi qua cây cầu gần nhất
  moveAlongPath(e, dest, step) {
    let wp = dest;
    const sideE = C.sideOf(e.y), sideD = C.sideOf(dest.y);
    if (sideE !== sideD || (sideE === 'river' && !C.onBridge(e.x))) {
      const bridge = C.BRIDGES.reduce((a, b) =>
        Math.abs(b.x - e.x) + Math.abs(b.x - dest.x) < Math.abs(a.x - e.x) + Math.abs(a.x - dest.x) ? b : a);
      if (!C.onBridge(e.x) || Math.abs(e.x - bridge.x) > 0.3) {
        // Tới đầu cầu phía mình trước
        const entryY = sideE === 'blue' ? C.RIVER_Y1 + 0.4 : sideE === 'red' ? C.RIVER_Y0 - 0.4 : e.y;
        wp = { x: bridge.x, y: entryY };
      } else {
        wp = { x: bridge.x, y: sideD === 'blue' ? C.RIVER_Y1 + 0.5 : C.RIVER_Y0 - 0.5 };
      }
    }
    const d = dist(e, wp);
    if (d <= step) {
      e.x = wp.x; e.y = wp.y;
      return wp === dest;
    }
    e.x += ((wp.x - e.x) / d) * step;
    e.y += ((wp.y - e.y) / d) * step;
    e.facing = wp.x < e.x ? -1 : 1;
    e.x = Math.max(0.5, Math.min(C.MAP_W - 0.5, e.x));
    e.y = Math.max(0.5, Math.min(C.MAP_H - 0.5, e.y));
    return false;
  }

  // ---------------- Nhà ----------------
  updateTower(t, dt) {
    if (t.hp <= 0 || !t.active) return;
    const st = C.TOWER_STATS[t.kind];
    t.cdLeft = Math.max(0, t.cdLeft - dt);
    if (t.cdLeft > 0) return;
    const target = this.nearestEnemy(t, st.range, true);
    if (!target) return;
    t.cdLeft = st.cd;
    this.damage(target, st.dmg, t);
    this.onEvent({ e: 'hit', from: t.uid, to: target.uid || target.id, kind: 'arrow' });
  }

  nearestAliveTower(from, team) {
    let best = null, bd = 1e9;
    for (const t of this.towers) {
      if (t.team !== team || t.hp <= 0) continue;
      // Phải phá nhà phụ trước rồi mới đánh nhà chính (giống Clash Royale: được phép, nhưng AI ưu tiên nhà phụ)
      const d = dist(from, t) + (t.kind === 'king' ? 6 : 0);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  // Mục tiêu địch gần nhất trong tầm (hero + units; nhà nếu không phải nhà)
  nearestEnemy(from, range, isTower = false) {
    const enemy = C.enemyOf(from.team);
    let best = null, bd = range;
    const consider = (e) => {
      const d = dist(from, e) - radiusOf(e);
      if (d <= bd) { bd = d; best = e; }
    };
    const h = this.heroes[enemy];
    if (h.alive) consider(h);
    for (const u of this.units) if (u.team === enemy && u.hp > 0) consider(u);
    if (!isTower) for (const t of this.towers) if (t.team === enemy && t.hp > 0)
      consider(t);
    return best;
  }

  damage(target, amount, source) {
    target.hp -= amount;
    if (target.uid) { // là nhà
      if (target.kind === 'king') target.active = true;
      if (target.hp <= 0) {
        target.hp = 0;
        this.onEvent({ e: 'tower_down', uid: target.uid, team: target.team });
        // Mất nhà phụ → nhà chính thức dậy
        const king = this.towers.find((t) => t.team === target.team && t.kind === 'king');
        king.active = true;
      }
      return;
    }
    if (target.id && target.id.startsWith('hero_') && target.hp <= 0) {
      target.hp = 0; target.alive = false;
      target.respawnIn = C.HERO_RESPAWN_BASE + C.HERO_RESPAWN_PER_LV * target.level;
      this.onEvent({ e: 'hero_down', team: target.team, respawnIn: target.respawnIn });
    }
  }

  // ---------------- Input từ người chơi ----------------
  input(slot, m) {
    if (!slot) return;
    const team = C.teamOfSlot(slot), role = C.roleOfSlot(slot);
    if (m.kind === 'hero_move' && role === 'hero') {
      const h = this.heroes[team];
      const x = Number(m.x), y = Number(m.y);
      if (!isFinite(x) || !isFinite(y)) return;
      h.target = { x: Math.max(0.5, Math.min(C.MAP_W - 0.5, x)), y: Math.max(0.5, Math.min(C.MAP_H - 0.5, y)) };
    }
    // TODO (lệnh sau): m.kind === 'deploy' && role === 'cmd' → trừ elixir, thêm unit
  }

  playerLeft(playerId) {
    for (const [slot, id] of Object.entries(this.slots)) {
      if (id !== playerId) continue;
      if (C.roleOfSlot(slot) === 'hero') {
        this.heroes[C.teamOfSlot(slot)].ai = true; // hero chuyển sang AI
        this.onEvent({ e: 'hero_ai', team: C.teamOfSlot(slot) });
      }
      delete this.slots[slot];
    }
  }

  // ---------------- Kết thúc ----------------
  towerSummary(team) {
    const ts = this.towers.filter((t) => t.team === team);
    return {
      alive: ts.filter((t) => t.hp > 0).length,
      hpPct: ts.reduce((s, t) => s + t.hp / t.maxHp, 0) / ts.length,
      kingDown: ts.some((t) => t.kind === 'king' && t.hp <= 0),
    };
  }

  checkEnd() {
    const b = this.towerSummary('blue'), r = this.towerSummary('red');
    let winner = null, reason = null;
    if (b.kingDown || r.kingDown) {
      winner = b.kingDown && r.kingDown ? 'draw' : b.kingDown ? 'red' : 'blue';
      reason = 'king';
    } else if (this.time >= C.MATCH_TIME) {
      reason = 'time';
      if (b.alive !== r.alive) winner = b.alive > r.alive ? 'blue' : 'red';
      else if (Math.abs(b.hpPct - r.hpPct) > 0.001) winner = b.hpPct > r.hpPct ? 'blue' : 'red';
      else winner = 'draw';
    }
    if (!winner) return;
    this.stop();
    this.onSnapshot(this.snapshot());
    this.onEnd({ winner, reason, blue: b, red: r, time: Math.round(this.time) });
  }

  // ---------------- Snapshot gửi client ----------------
  snapshot() {
    const hero = (h) => ({
      x: r1(h.x), y: r1(h.y), hp: Math.ceil(h.hp), maxHp: h.maxHp, lv: h.level,
      alive: h.alive, rs: h.alive ? 0 : Math.ceil(h.respawnIn), ai: h.ai, mv: h.moving, f: h.facing,
    });
    return {
      time: r1(this.time),
      towers: this.towers.map((t) => [t.uid, Math.ceil(t.hp), t.active ? 1 : 0]),
      heroes: { blue: hero(this.heroes.blue), red: hero(this.heroes.red) },
      elixir: { blue: r1(this.teams.blue.elixir), red: r1(this.teams.red.elixir) },
      units: this.units.map((u) => [u.id, u.type, u.team, r1(u.x), r1(u.y), Math.ceil(u.hp)]),
    };
  }
}

module.exports = { Match };
