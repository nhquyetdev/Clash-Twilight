// ============================================================
// server/game.js — Trận đấu (server quyết định mọi thứ)
// Client chỉ gửi INPUT, server mô phỏng và gửi SNAPSHOT.
//   - towers / heroes / units đều nằm trong this.ents
//   - hero logic: server/heroes.js | lính: server/units.js | hàm chung: server/combat.js
// ============================================================
const C = require('../shared/config');
const Maps = require('../shared/maps');
const H = require('../shared/heroes');
const { UNITS, CARDS, DEFAULT_DECK, validDeck, canDeployAt, deployBlockers } = require('../shared/cards');
const K = require('./combat');
const Heroes = require('./heroes');
const Units = require('./units');

const r2 = (v) => Math.round(v * 100) / 100;

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Match {
  // slots: { blue_cmd: playerId, blue_hero?: playerId, ... }  heroTypes: { blue: 'alpha'|null, red: ... }
  constructor({ slots, heroTypes = {}, decks = {}, mapId, onSnapshot, onEvent, onEnd }) {
    this.map = Maps.get(mapId); // hình học + luật riêng của map (kế thừa shared/config.js)
    const M = this.map;
    this.slots = slots;
    this.onSnapshot = onSnapshot;
    this.onEvent = onEvent;
    this.onEnd = onEnd;
    this.time = 0;
    this.running = false;
    this.nextId = 1;
    this.ents = [];
    this.zones = [];
    this.phase = 'normal'; // normal → double → chaos (xem shared/config.js)

    this.towers = [...M.towerLayout('blue'), ...M.towerLayout('red')].map((t) => {
      const s = C.TOWER_STATS[t.kind];
      const e = {
        id: t.uid, kind: 'tower', tkind: t.kind, team: t.team, x: t.x, y: t.y,
        hp: s.hp, maxHp: s.hp, def: 0, radius: s.radius, air: false, isBuilding: true,
        atk: s.dmg, range: s.range, cd: s.cd, atkCd: 0, hitsAir: true, active: t.kind !== 'king',
        st: K.newStatus(), projectile: 'arrow',
      };
      this.ents.push(e);
      return e;
    });

    this.teams = {};
    this.stats = {};
    for (const team of ['blue', 'red']) {
      this.stats[team] = { elixir: 0, deployed: 0, towerDmg: 0, heroDmg: 0, unitKills: 0, heroKills: 0, heroDeaths: 0, towersDestroyed: 0 };
      const deck = shuffle(validDeck(decks[team], C.DECK_SIZE) ? decks[team] : DEFAULT_DECK);
      this.teams[team] = { elixir: this.map.ELIXIR_START, hand: deck.slice(0, C.HAND_SIZE), queue: deck.slice(C.HAND_SIZE), nextDeployAt: 0 };
    }

    this.heroes = {};
    for (const team of ['blue', 'red']) {
      let type = heroTypes[team];
      if (!H.list.includes(type)) type = H.list[Math.floor(Math.random() * H.list.length)]; // AI / chưa chọn → random
      const h = Heroes.createHero(this, team, type, !slots[team + '_hero']);
      if (h.ai) Heroes.autoUpgrade(h);
      this.heroes[team] = h;
    }
  }

  // Hero hồi sinh ở fountain
  spawnPoint(team) { return this.map.fountainOf(team); }
  byId(id) { return this.ents.find((e) => e.id === id); }
  event(ev) { this.onEvent(ev); }

  initInfo() {
    return {
      map: this.map.id,
      matchTime: this.map.MATCH_TIME,
      heroes: { blue: this.heroes.blue.type, red: this.heroes.red.type },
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
      try { this.update(dt); } catch (err) { console.error('update error', err); }
      if (this.running && ++tick % snapEvery === 0) this.onSnapshot(this.snapshot());
    }, 1000 / C.TICK_RATE);
  }
  stop() { this.running = false; clearInterval(this.loop); }

  update(dt) {
    this.time += dt;
    const t = this.time;

    const M = this.map;
    // ----- Giai đoạn trận -----
    if (this.phase === 'normal' && t >= M.PHASE_DOUBLE_AT) { this.phase = 'double'; this.event({ e: 'phase', phase: 'double' }); }
    if (this.phase === 'double' && t >= M.PHASE_CHECK_AT) {
      const b = this.towerSummary('blue'), r = this.towerSummary('red');
      if (b.alive !== r.alive) return this.finish(b.alive > r.alive ? 'blue' : 'red', 'towers');
      this.phase = 'chaos';
      this.event({ e: 'phase', phase: 'chaos' });
    }
    // ----- Elixir -----
    for (const tm of Object.values(this.teams)) {
      if (this.phase === 'chaos') tm.elixir = M.ELIXIR_MAX; // chaos: luôn đầy
      else tm.elixir = Math.min(M.ELIXIR_MAX, tm.elixir + M.ELIXIR_PER_SEC * (this.phase === 'double' ? M.ELIXIR_DOUBLE_MULT : 1) * dt);
    }

    for (const h of Object.values(this.heroes)) Heroes.updateHero(this, h, dt);

    for (const e of this.ents) if (e.kind === 'unit' && K.alive(e)) Units.updateUnit(this, e, dt);
    for (const tw of this.towers) this.updateTower(tw, dt);
    this.updateZones(dt);
    Units.separate(this);

    // dọn lính chết
    this.ents = this.ents.filter((e) => e.kind !== 'unit' || !e.dead);
    this.checkEnd();
  }

  // ---------------- Tower ----------------
  updateTower(tw, dt) {
    if (!K.alive(tw) || !tw.active || K.disabled(tw, this.time)) return;
    tw.atkCd = Math.max(0, tw.atkCd - dt);
    if (tw.atkCd > 0) return;
    if (!(tw.target && K.canHit(tw, tw.target) && K.edgeDist(tw, tw.target) <= tw.range))
      tw.target = K.nearest(this, tw, tw.range, (e) => K.canHit(tw, e) && e.kind !== 'tower');
    if (!tw.target) return;
    tw.atkCd = tw.cd;
    this.attack(tw, tw.target);
  }

  // ---------------- Đòn đánh thường ----------------
  attack(att, tgt) {
    if (att.kind === 'hero') att.lastCombat = this.time;
    this.event({ e: 'hit', from: att.id, to: tgt.id, p: att.projectile || 'melee' });
    if (att.splash) {
      for (const e of K.enemiesInRadius(this, att.team, tgt.x, tgt.y, att.splash)) {
        if (e === tgt || K.canHit(att, e)) this.damage(e, att.atk, att);
      }
    } else this.damage(tgt, att.atk, att);
  }

  // amount = sát thương gốc (chưa trừ thủ)
  damage(tgt, amount, src, opts = {}) {
    if (!K.alive(tgt)) return 0;
    let dmg = K.reduce(amount, (tgt.def || 0) * (1 - ((src && src.pen) || 0)));
    if (tgt.kind === 'tower' && opts.towerMult != null) dmg *= opts.towerMult;
    if (K.shielded(tgt, this.time)) {
      const ab = Math.min(tgt.st.shieldHp, dmg);
      tgt.st.shieldHp -= ab; dmg -= ab;
    }
    tgt.hp -= dmg;
    if (src && src.team && src.team !== tgt.team) {
      const st = this.stats[src.team];
      if (tgt.kind === 'tower') st.towerDmg += dmg;
      if (src.kind === 'hero') st.heroDmg += dmg;
    }
    if (tgt.kind === 'hero') tgt.lastCombat = this.time;
    if (src && src.kind === 'hero') src.lastCombat = this.time;
    if (src && src.team !== tgt.team) { tgt.lastAttacker = src; tgt.lastHitAt = this.time; }
    if (tgt.kind === 'tower' && tgt.tkind === 'king') tgt.active = true;
    if (tgt.hp <= 0) this.kill(tgt, src);
    return dmg;
  }

  kill(e, src) {
    if (e.dead) return;
    e.hp = 0;
    const enemy = C.enemyOf(e.team);
    if (e.kind === 'tower') {
      this.stats[enemy].towersDestroyed++;
      e.dead = true;
      this.event({ e: 'tower_down', id: e.id, team: e.team });
      for (const tw of this.towers) if (tw.team === e.team && tw.tkind === 'king') tw.active = true;
      // cả đội hưởng XP + vàng phá nhà
      const hh = this.heroes[enemy];
      Heroes.gainXp(this, hh, this.map.XP_TOWER, 'tower');
      Heroes.gainGold(hh, this.map.GOLD_TOWER);
      this.event({ e: 'reward', team: enemy, xp: this.map.XP_TOWER, gold: this.map.GOLD_TOWER, src: 'tower' });
      return;
    }
    if (e.kind === 'hero') {
      this.stats[e.team].heroDeaths++;
      this.stats[enemy].heroKills++;
      this.awardKill(e, src, this.map.XP_HERO_KILL + this.map.XP_HERO_KILL_PER_LV * e.lv, this.map.GOLD_HERO_KILL);
      e.dead = true; e.cmd = null;
      e.respawnIn = this.map.respawnTime(e.lv, this.time);
      this.event({ e: 'hero_down', team: e.team, respawnIn: e.respawnIn });
      return;
    }
    e.dead = true;
    if (src) this.stats[enemy].unitKills++;
    const d = UNITS[e.type];
    if (!e.noXp) this.awardKill(e, src, (d.elixirValue || 1) * this.map.XP_PER_ELIXIR, (d.elixirValue || 1) * this.map.GOLD_PER_ELIXIR);
    if (d.deathAoe) { // Bomb nổ
      for (const v of K.enemiesInRadius(this, e.team, e.x, e.y, d.deathAoe.radius, { noAir: true, includeInvisible: true }))
        this.damage(v, d.deathAoe.dmg, e, { towerMult: d.deathAoe.towerMult });
      this.event({ e: 'boom', x: r2(e.x), y: r2(e.y), r: d.deathAoe.radius });
    }
    this.event({ e: 'unit_down', id: e.id });
  }

  // Phần thưởng khi hạ địch (XP + vàng): hero ra đòn cuối nhận đủ;
  // hero cùng đội đứng gần (XP_SHARE_RADIUS) nhận XP_SHARE / GOLD_SHARE phần.
  awardKill(victim, src, xp, gold) {
    const team = C.enemyOf(victim.team), M = this.map;
    for (const h of Object.values(this.heroes)) {
      if (h.team !== team || h.dead) continue;
      let kx = 0, kg = 0;
      if (src === h) { kx = xp; kg = gold; }
      else if (K.dist(h, victim) <= M.XP_SHARE_RADIUS) { kx = xp * M.XP_SHARE; kg = gold * M.GOLD_SHARE; }
      if (!kx) continue;
      Heroes.gainXp(this, h, kx);
      Heroes.gainGold(h, kg);
      if (kg >= 4) this.event({ e: 'reward', team, xp: Math.round(kx), gold: Math.round(kg), x: r2(victim.x), y: r2(victim.y), src: src === h ? 'kill' : 'share' });
    }
  }

  // ---------------- Vùng (phép, skill) ----------------
  updateZones(dt) {
    const t = this.time;
    for (const z of this.zones) {
      if (z.kind === 'frost') {
        for (const e of K.enemiesInRadius(this, z.team, z.x, z.y, z.r, { includeInvisible: true }))
          K.applySlow(e, z.slow, 0.3, t);
      } else if (z.kind === 'fire') {
        while (z.pulsesLeft > 0 && t >= z.nextPulse) {
          z.pulsesLeft--; z.nextPulse += z.interval;
          for (const e of K.enemiesInRadius(this, z.team, z.x, z.y, z.r, { includeInvisible: true }))
            this.damage(e, z.dmg, null, { towerMult: z.towerMult });
          this.event({ e: 'pulse', x: z.x, y: z.y, r: z.r });
        }
        if (z.pulsesLeft <= 0) z.until = t;
      } else if (z.kind === 'ember') {
        for (const e of K.enemiesInRadius(this, z.team, z.x, z.y, z.r, { includeInvisible: true })) {
          if (e.kind === 'tower') continue;
          const tin = (z.inside[e.id] = (z.inside[e.id] || 0) + dt);
          const dps = z.dps * (1 + z.ramp * tin) + e.maxHp * z.maxHpPct;
          this.damage(e, dps * dt, z.src);
        }
      }
    }
    this.zones = this.zones.filter((z) => t < z.until);
  }

  // ---------------- Input ----------------
  input(slot, m) {
    if (!slot) return;
    const team = C.teamOfSlot(slot), role = C.roleOfSlot(slot);
    if (role === 'hero' && String(m.kind).startsWith('hero_')) return Heroes.handleInput(this, this.heroes[team], m);
    if (role === 'cmd' && m.kind === 'deploy') return this.deploy(team, m);
  }

  enemyPrincessDown(team) {
    const en = C.enemyOf(team);
    const down = (id) => !K.alive(this.byId(en + '_' + id));
    // tower 'right' của địch nằm bên TRÁI theo góc nhìn đội mình (map lật 180°)
    return { left: down('right'), right: down('left') };
  }

  deploy(team, m) {
    const tm = this.teams[team];
    const card = CARDS[m.card];
    const x = +m.x, y = +m.y;
    if (!card || !tm.hand.includes(m.card) || !isFinite(x) || !isFinite(y)) return;
    if (tm.elixir < card.cost) return this.event({ e: 'deny', team, reason: 'elixir' });
    if (this.phase === 'chaos' && this.time < tm.nextDeployAt) return this.event({ e: 'deny', team, reason: 'cooldown' });
    if (!canDeployAt(this.map, team, card, x, y, this.enemyPrincessDown(team), deployBlockers(this.map, this.towers)))
      return this.event({ e: 'deny', team, reason: 'zone' });

    tm.elixir -= card.cost;
    if (this.phase === 'chaos') tm.nextDeployAt = this.time + this.map.CHAOS_DEPLOY_CD;
    this.stats[team].elixir += card.cost;
    this.stats[team].deployed++;
    const i = tm.hand.indexOf(m.card);
    tm.queue.push(m.card);
    tm.hand[i] = tm.queue.shift();

    if (card.type === 'spell') {
      if (m.card === 'frost_field')
        this.zones.push({ kind: 'frost', team, x, y, r: card.radius, slow: card.slow, until: this.time + card.dur });
      else if (m.card === 'fire_rain')
        this.zones.push({ kind: 'fire', team, x, y, r: card.radius, dmg: card.dmg, towerMult: card.towerMult,
          pulsesLeft: card.pulses, interval: card.interval, nextPulse: this.time + 0.3, until: this.time + 5 });
    } else {
      for (const [type, n] of card.spawn) {
        // nhiều con (vd. Leviis Gang 5 + 3): xếp vòng tròn rộng, mỗi nhóm lệch góc để không chồng lên nhau
        const total = card.spawn.reduce((s2, x2) => s2 + x2[1], 0);
        const base = card.spawn.slice(0, card.spawn.findIndex((x2) => x2[0] === type)).reduce((s2, x2) => s2 + x2[1], 0);
        for (let k = 0; k < n; k++) {
          const idx = base + k;
          const a = (idx / Math.max(1, total)) * Math.PI * 2, rr = total > 1 ? 0.6 + 0.35 * (idx % 2) : 0;
          let ux = x + Math.cos(a) * rr, uy = y + Math.sin(a) * rr;
          if (!UNITS[type].air && !this.map.walkable(ux, uy)) { ux = x; uy = y; }
          Units.createUnit(this, type, team, ux, uy);
        }
      }
    }
    this.event({ e: 'deploy', team, card: m.card, x: r2(x), y: r2(y) });
  }

  playerLeft(playerId) {
    for (const [slot, id] of Object.entries(this.slots)) {
      if (id !== playerId) continue;
      if (C.roleOfSlot(slot) === 'hero') {
        const h = this.heroes[C.teamOfSlot(slot)];
        h.ai = true; Heroes.autoUpgrade(h);
        this.event({ e: 'hero_ai', team: h.team });
      }
      delete this.slots[slot];
    }
    // Cả đội không còn ai (người thả quân lẫn hero đều rời) → xử thua
    if (!this.running) return;
    for (const team of ['blue', 'red']) {
      const humans = Object.keys(this.slots).filter((s) => C.teamOfSlot(s) === team);
      if (!humans.length) return this.finish(C.enemyOf(team), 'forfeit');
    }
  }

  // ---------------- Kết thúc ----------------
  towerSummary(team) {
    const ts = this.towers.filter((t) => t.team === team);
    return {
      alive: ts.filter((t) => t.hp > 0).length,
      hpPct: ts.reduce((s, t) => s + Math.max(0, t.hp) / t.maxHp, 0) / ts.length,
      kingDown: ts.some((t) => t.tkind === 'king' && t.hp <= 0),
    };
  }

  checkEnd() {
    const b = this.towerSummary('blue'), r = this.towerSummary('red');
    let winner = null, reason = null;
    if (b.kingDown || r.kingDown) {           // nhà chính vỡ = thua
      winner = b.kingDown && r.kingDown ? 'draw' : b.kingDown ? 'red' : 'blue';
      reason = 'king';
    } else if (this.phase === 'chaos' && this.map.CHAOS_SUDDEN_DEATH && b.alive !== r.alive) {
      winner = b.alive > r.alive ? 'blue' : 'red'; // chaos: phá được 1 nhà là thắng
      reason = 'chaos';
    } else if (this.time >= this.map.MATCH_TIME) {
      reason = 'time';
      if (b.alive !== r.alive) winner = b.alive > r.alive ? 'blue' : 'red';
      else if (Math.abs(b.hpPct - r.hpPct) > 0.001) winner = b.hpPct > r.hpPct ? 'blue' : 'red';
      else winner = 'draw';
    }
    if (winner) this.finish(winner, reason);
  }

  finish(winner, reason) {
    if (!this.running) return;
    this.stop();
    this.onSnapshot(this.snapshot());
    const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
    this.onEnd({
      winner, reason, time: Math.round(this.time),
      blue: this.towerSummary('blue'), red: this.towerSummary('red'),
      stats: { blue: round(this.stats.blue), red: round(this.stats.red) },
      heroes: { blue: { type: this.heroes.blue.type, lv: this.heroes.blue.lv }, red: { type: this.heroes.red.type, lv: this.heroes.red.lv } },
    });
  }

  // ---------------- Snapshot ----------------
  // flags: 1 choáng | 2 chậm | 4 tàng hình | 8 đang xuất hiện | 16 hoảng sợ | 32 khiên | 64 tower bị vô hiệu
  flags(e) {
    const t = this.time;
    return (K.stunned(e, t) ? 1 : 0) | (t < e.st.slowUntil ? 2 : 0) | (e.invisible ? 4 : 0) | (e.deploying ? 8 : 0)
      | (K.feared(e, t) ? 16 : 0) | (K.shielded(e, t) ? 32 : 0) | (K.disabled(e, t) ? 64 : 0);
  }

  snapshot() {
    const t = this.time;
    const hero = (h) => ({
      type: h.type, x: r2(h.x), y: r2(h.y), hp: Math.ceil(h.hp), maxHp: h.maxHp, lv: h.lv,
      gold: Math.floor(h.gold), items: h.items, xp: Math.floor(h.xp), xpNeed: h.lv >= this.map.HERO_MAX_LEVEL ? 0 : this.map.xpNeed(h.lv),
      atk: Math.round(h.atk), def: h.def, as: r2(h.as),
      alive: !h.dead, rs: h.dead ? Math.ceil(h.respawnIn) : 0, ai: h.ai, mv: h.moving, f: h.facing,
      sk: h.sk, pts: Heroes.pointsLeft(h),
      cd: { s1: r2(h.cds.s1), s2: r2(h.cds.s2), ult: r2(h.cds.ult) },
      heal: h.healing ? 1 : 0,
      giant: t < h.giantUntil ? r2(h.giantUntil - t) : 0, haste: t < h.hasteUntil ? 1 : 0,
      mark: h.mark ? { id: h.mark.target, left: r2(h.mark.until - t) } : null,
      fl: this.flags(h), sh: K.shielded(h, t) ? Math.ceil(h.st.shieldHp) : 0,
      tg: h.cmd && h.cmd.type === 'attack' && h.cmd.target ? h.cmd.target.id : null,
      cast: h.cmd && h.cmd.type === 'cast' ? h.cmd.slot : null,
    });
    return {
      time: r2(t), phase: this.phase, fast: this.phase !== 'normal',
      towers: this.towers.map((tw) => [tw.id, Math.ceil(Math.max(0, tw.hp)), tw.active ? 1 : 0, this.flags(tw)]),
      heroes: { blue: hero(this.heroes.blue), red: hero(this.heroes.red) },
      elixir: { blue: r2(this.teams.blue.elixir), red: r2(this.teams.red.elixir) },
      units: this.ents.filter((e) => e.kind === 'unit').map((u) =>
        [u.id, u.type, u.team, r2(u.x), r2(u.y), Math.ceil(u.hp), u.maxHp, this.flags(u), u.facing]),
      zones: this.zones.map((z) => [z.kind, z.team, r2(z.x), r2(z.y), z.r, r2(z.until - t)]),
    };
  }

  // Thông tin riêng cho từng người (tay bài chỉ gửi cho người thả quân của đội đó)
  privateFor(slot) {
    if (C.roleOfSlot(slot) !== 'cmd') return null;
    const team = C.teamOfSlot(slot), tm = this.teams[team];
    return { hand: tm.hand, next: tm.queue[0], pocket: this.enemyPrincessDown(team), cd: r2(Math.max(0, tm.nextDeployAt - this.time)) };
  }
}

module.exports = { Match };
