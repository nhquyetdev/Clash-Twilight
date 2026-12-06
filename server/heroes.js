// ============================================================
// server/heroes.js — Hero: chỉ số, lệnh người chơi, skill, AI
// Chỉ số + thông số skill ở shared/heroes.js
// ============================================================
const C = require('../shared/config');
const H = require('../shared/heroes');
const ITEMS = require('../shared/items');
const K = require('./combat');
const { createUnit } = require('./units');

// ---------------- Tạo hero ----------------
function createHero(match, team, type, ai) {
  const d = H[type];
  const sp = match.spawnPoint(team);
  const h = {
    id: 'hero_' + team, kind: 'hero', type, team, ai,
    x: sp.x, y: sp.y, radius: C.HERO_RADIUS, air: false, isBuilding: false,
    hitsAir: d.hitsAir, ranged: d.ranged, projectile: d.projectile, pen: d.pen || 0,
    lv: 1, xp: 0, gold: C.GOLD_START, items: [], sk: { s1: 0, s2: 0, ult: 0 }, cds: { s1: 0, s2: 0, ult: 0 }, lane: null, laneCheck: 0,
    st: K.newStatus(), atkCd: 0, cmd: null, autoTarget: null,
    giantUntil: 0, hasteUntil: 0, mark: null,
    respawnIn: 0, dead: false, facing: team === 'blue' ? -1 : 1, moving: false,
    retreating: false, thinkIn: 0, lastAttacker: null, lastHitAt: -99, lastCombat: -99, healing: false,
  };
  recalc(h, match.time, true);
  match.ents.push(h);
  return h;
}

// Tính lại chỉ số (level + buff), giữ nguyên % máu
function recalc(h, t, full = false) {
  const s = H.statsAt(h.type, h.lv);
  const b = ITEMS.bonus(h.items || []); // cộng chỉ số item
  s.maxHp += b.hp; s.atk += b.atk; s.def += b.def; s.as *= 1 + b.as; s.speed *= 1 + b.speed;
  const giant = t < h.giantUntil, haste = t < h.hasteUntil;
  const ult = H[h.type].skills.ult, s2 = H[h.type].skills.s2;
  const ratio = full || !h.maxHp ? 1 : h.hp / h.maxHp;
  h.maxHp = Math.round(s.maxHp * (giant ? ult.mult : 1));
  h.atk = s.atk * (giant ? ult.mult : 1);
  h.range = s.range * (giant ? ult.mult : 1);
  h.def = s.def;
  h.as = s.as * (haste ? 1 + s2.as : 1);
  h.speed = s.speed * (haste ? 1 + s2.move : 1);
  h.radius = C.HERO_RADIUS * (giant ? 1.35 : 1);
  h.hp = Math.max(1, ratio * h.maxHp);
  h._giant = giant; h._haste = haste;
}

function setLevel(match, h, lv) {
  h.lv = lv;
  h.sk.ult = H.ultLevelAt(lv);
  recalc(h, match.time);
  if (h.ai) autoUpgrade(h);
}

// ---------------- Kinh nghiệm ----------------
// Thụ động (XP_PASSIVE/giây) + hạ lính / tướng / nhà (game.js → awardKillXp, kill tower).
function gainXp(match, h, amount, src) {
  const M = match.map;
  if (!h || h.lv >= M.HERO_MAX_LEVEL || amount <= 0) return;
  h.xp += amount;
  while (h.lv < M.HERO_MAX_LEVEL && h.xp >= M.xpNeed(h.lv)) {
    h.xp -= M.xpNeed(h.lv);
    setLevel(match, h, h.lv + 1);
    match.event({ e: 'levelup', team: h.team, level: h.lv, ult: H.ULT_LEVELS.includes(h.lv) });
  }
  if (h.lv >= M.HERO_MAX_LEVEL) h.xp = 0;
}

// ---------------- Vàng + item ----------------
function gainGold(h, amount) { if (h) h.gold += amount; }

// Mua món mới (tốn 1 ô) hoặc nâng cấp món đã có. Mua ở đâu cũng được.
function buyItem(match, h, id) {
  if (!h || !ITEMS[id] || !ITEMS.canBuy(h.items, h.gold, id)) return false;
  const cur = h.items.find((x) => x[0] === id);
  const tier = cur ? cur[1] : 0;
  h.gold -= ITEMS.nextCost(id, tier);
  if (cur) cur[1]++; else h.items.push([id, 1]);
  recalc(h, match.time);
  match.event({ e: 'buy', team: h.team, item: id, tier: tier + 1 });
  return true;
}

// AI: giày trước, rồi dồn 1 món chính theo tướng, rồi món phụ
const AI_BUILD = { alpha: ['boots', 'atk', 'hp', 'as'], godk: ['boots', 'def', 'hp', 'atk'], winter: ['boots', 'atk', 'as', 'hp'] };
function aiBuy(match, h) {
  for (const id of AI_BUILD[h.type] || ITEMS.list) {
    const cur = h.items.find((x) => x[0] === id);
    if (cur && cur[1] >= ITEMS[id].tiers.length) continue; // món này đã tối đa → món kế
    buyItem(match, h, id);
    return; // chỉ dồn tiền cho món đang theo đuổi
  }
}

function pointsLeft(h) { return H.pointsAt(h.lv) - h.sk.s1 - h.sk.s2; }

function upgrade(h, slot) {
  if (slot !== 's1' && slot !== 's2') return false;
  if (pointsLeft(h) <= 0 || h.sk[slot] >= H.SKILL_MAX_LV) return false;
  h.sk[slot]++;
  return true;
}
function autoUpgrade(h) {
  while (pointsLeft(h) > 0) {
    const pick = h.sk.s1 <= h.sk.s2 ? 's1' : 's2';
    if (!upgrade(h, pick) && !upgrade(h, pick === 's1' ? 's2' : 's1')) break;
  }
}

// ---------------- Chọn mục tiêu ----------------
// prefer: 'hero' = ưu tiên tướng | 'struct' = ưu tiên nhà / lính | không có = mặc định của tướng
function acquire(match, h, radius, prefer) {
  const ok = (e) => K.canHit(h, e);
  const eh = match.heroes[C.enemyOf(h.team)];
  if (prefer === 'hero' || (!prefer && h.type === 'winter')) {
    if (ok(eh) && K.edgeDist(h, eh) <= radius) return eh;
  }
  if (prefer === 'struct') {
    return K.nearest(match, h, radius, (e) => ok(e) && (e.kind === 'tower' || e.isBuilding))
      || K.nearest(match, h, radius, (e) => ok(e) && e.kind === 'unit')
      || K.nearest(match, h, radius, ok);
  }
  return K.nearest(match, h, radius, ok);
}

function nextTarget(match, h) {
  const list = match.ents
    .filter((e) => K.canHit(h, e) && K.edgeDist(h, e) <= C.HERO_ACQUIRE)
    .sort((a, b) => K.dist(h, a) - K.dist(h, b));
  if (!list.length) return;
  const cur = h.cmd && h.cmd.type === 'attack' ? h.cmd.target : null;
  const i = list.indexOf(cur);
  h.cmd = { type: 'attack', target: list[(i + 1) % list.length] };
}

// ---------------- Lệnh từ người chơi ----------------
function handleInput(match, h, m) {
  if (h && m.kind === 'hero_buy') return buyItem(match, h, String(m.item)); // mua được cả khi đang chờ hồi sinh
  if (!h || h.dead) return;
  if (m.kind === 'hero_move') {
    const x = +m.x, y = +m.y;
    if (!isFinite(x) || !isFinite(y)) return;
    h.cmd = { type: 'move', x: clampX(x, match.map), y: clampY(y, match.map) };
  } else if (m.kind === 'hero_attack') {
    const prefer = m.prefer === 'hero' || m.prefer === 'struct' ? m.prefer : null;
    h.cmd = { type: 'attack', target: acquire(match, h, C.HERO_ACQUIRE, prefer), prefer };
    if (!h.cmd.target) h.cmd = null;
  } else if (m.kind === 'hero_attack_target') {
    // Kiểu MOBA: chọn đích danh 1 mục tiêu → đuổi theo tới khi nó chết / biến mất
    const t = match.byId(String(m.id));
    if (t && K.canHit(h, t)) h.cmd = { type: 'attack', target: t, locked: true };
  } else if (m.kind === 'hero_next_target') {
    nextTarget(match, h);
  } else if (m.kind === 'hero_upgrade') {
    upgrade(h, m.slot);
  } else if (m.kind === 'hero_skill') {
    const aim = isFinite(+m.x) && isFinite(+m.y) && m.x !== null ? { x: clampX(+m.x, match.map), y: clampY(+m.y, match.map) } : null;
    if (m.cancel) { if (h.cmd && h.cmd.type === 'cast' && h.cmd.slot === m.slot) h.cmd = null; return; }
    tryCast(match, h, m.slot, aim);
  }
}
const clampX = (x, M) => Math.max(0.5, Math.min(M.MAP_W - 0.5, x));
const clampY = (y, M) => Math.max(0.5, Math.min(M.MAP_H - 0.5, y));

// ---------------- Skill ----------------
function skillDef(h, slot) { return H[h.type].skills[slot]; }

function canCast(match, h, slot) {
  if (h.dead || K.stunned(h, match.time)) return false;
  if (h.sk[slot] <= 0) return false;
  if (h.type === 'godk' && slot === 's2' && h.mark && match.time < h.mark.until) return true; // lần 2
  return h.cds[slot] <= 0;
}

function tryCast(match, h, slot, aim) {
  if (!['s1', 's2', 'ult'].includes(slot) || !canCast(match, h, slot)) return false;
  const sk = skillDef(h, slot);
  if (sk.aim === 'point') {
    if (!aim) return false;
    if (K.dist(h, aim) > sk.range) { // quá tầm → đi tới rồi mới dùng
      h.cmd = { type: 'cast', slot, x: aim.x, y: aim.y };
      return true;
    }
  }
  return castNow(match, h, slot, aim);
}

function castNow(match, h, slot, aim) {
  const t = match.time, sk = skillDef(h, slot), lv = h.sk[slot];
  const fx = (o) => match.event({ e: 'skill', hero: h.id, type: h.type, slot, ...o });
  const startCd = () => (h.cds[slot] = H.skillCd(sk, lv));
  const enemy = C.enemyOf(h.team);

  switch (h.type + '.' + slot) {
    // ===== Agent Alpha =====
    case 'alpha.s1': {
      let dir = aim;
      const tg = h.cmd && h.cmd.type === 'attack' && h.cmd.target;
      if (!dir && tg && K.alive(tg)) dir = tg;
      if (!dir && h.cmd && h.cmd.type === 'move') dir = h.cmd;
      if (!dir) dir = { x: h.x, y: h.y + (h.team === 'blue' ? -1 : 1) };
      let dx = dir.x - h.x, dy = dir.y - h.y, len = Math.hypot(dx, dy);
      if (len < 0.01) { dx = 0; dy = h.team === 'blue' ? -1 : 1; len = 1; }
      const to = { x: h.x + (dx / len) * sk.dist, y: h.y + (dy / len) * sk.dist };
      const from = { x: h.x, y: h.y };
      const land = K.landingPoint(h, to, match.map);
      h.x = land.x; h.y = land.y;
      const dmg = sk.dmg + sk.dmgLv * (lv - 1) + sk.atkRatio * h.atk;
      for (const e of K.enemiesInRadius(match, h.team, h.x, h.y, sk.radius, { noAir: true })) {
        match.damage(e, dmg, h, { towerMult: 0.5 });
        if (e.kind !== 'tower') K.applyStun(e, sk.stun, t);
      }
      fx({ from, x: h.x, y: h.y, r: sk.radius });
      break;
    }
    case 'alpha.s2': {
      const dmg = sk.dmg + sk.dmgLv * (lv - 1) + sk.atkRatio * h.atk;
      for (const e of K.enemiesInRadius(match, h.team, h.x, h.y, sk.radius, { noAir: true })) {
        match.damage(e, dmg, h, { towerMult: 0.5 });
        K.applySlow(e, sk.slow, sk.slowDur, t);
      }
      fx({ x: h.x, y: h.y, r: sk.radius });
      break;
    }
    case 'alpha.ult': {
      h.giantUntil = t + sk.dur;
      recalc(h, t);
      fx({ x: h.x, y: h.y, dur: sk.dur });
      break;
    }

    // ===== Godk =====
    case 'godk.s1': {
      const pct = sk.pct + sk.pctLv * (lv - 1);
      for (const e of match.ents) {
        if (e.team !== h.team || !K.alive(e) || e.kind === 'tower' || e.isBuilding) continue;
        if (K.dist(h, e) > sk.radius) continue;
        K.applyShield(e, e.maxHp * pct, sk.dur, t);
      }
      fx({ x: h.x, y: h.y, r: sk.radius });
      break;
    }
    case 'godk.s2': {
      if (h.mark && t < h.mark.until) { // lần 2: hồi máu
        const tgt = match.byId(h.mark.target);
        const melee = tgt && ((tgt.kind === 'hero' && !tgt.ranged) || (tgt.kind === 'unit' && tgt.range <= 1));
        const heal = (h.maxHp - h.hp) * (sk.healPct + sk.healPctLv * (lv - 1)) * (melee ? sk.meleeBonus : 1);
        h.hp = Math.min(h.maxHp, h.hp + heal);
        h.mark = null;
        fx({ x: h.x, y: h.y, heal: Math.round(heal), second: true });
        return true; // không reset hồi chiêu
      }
      const cur = h.cmd && h.cmd.type === 'attack' && h.cmd.target;
      let tgt = cur && K.canHit(h, cur) && K.edgeDist(h, cur) <= sk.range ? cur : null;
      if (!tgt) {
        const eh = match.heroes[enemy];
        tgt = eh && K.alive(eh) && K.edgeDist(h, eh) <= sk.range ? eh : K.nearest(match, h, sk.range, (e) => K.alive(e) && e.team === enemy && !e.invisible && !e.deploying);
      }
      if (!tgt) return false;
      h.mark = { target: tgt.id, until: t + sk.dur };
      startCd();
      fx({ target: tgt.id, dur: sk.dur });
      return true;
    }
    case 'godk.ult': {
      const from = { x: h.x, y: h.y };
      const land = K.landingPoint(h, aim || h, match.map);
      h.x = land.x; h.y = land.y;
      const dmg = sk.dmg[lv - 1] + sk.atkRatio * h.atk;
      for (const e of K.enemiesInRadius(match, h.team, h.x, h.y, sk.radius, { includeInvisible: true })) {
        if (e.kind === 'tower' || e.isBuilding) {
          e.st.disabledUntil = Math.max(e.st.disabledUntil, t + sk.towerDisable[lv - 1]);
          continue;
        }
        if (e.air === 'high') continue;
        match.damage(e, dmg, h);
        if (e.kind === 'hero') K.applyStun(e, sk.stunHero, t);
        else K.applyFear(e, h, sk.fearUnit, t);
      }
      fx({ from, x: h.x, y: h.y, r: sk.radius });
      break;
    }

    // ===== Winter =====
    case 'winter.s1': {
      match.zones.push({
        kind: 'ember', team: h.team, x: aim.x, y: aim.y, r: sk.radius, until: t + sk.dur, src: h,
        dps: sk.dps + sk.dpsLv * (lv - 1) + sk.atkRatio * h.atk, ramp: sk.ramp, maxHpPct: sk.maxHpPct, inside: {},
      });
      fx({ x: aim.x, y: aim.y, r: sk.radius, dur: sk.dur });
      break;
    }
    case 'winter.s2': {
      h.hasteUntil = t + sk.dur + sk.durLv * (lv - 1);
      recalc(h, t);
      fx({ x: h.x, y: h.y });
      break;
    }
    case 'winter.ult': {
      const front = { x: h.x, y: h.y + (h.team === 'blue' ? -0.8 : 0.8) };
      createUnit(match, 'phoenix', h.team, front.x, front.y, {
        hp: sk.hp[lv - 1], maxHp: sk.hp[lv - 1], atk: sk.atk[lv - 1], deploying: false,
      });
      fx({ x: front.x, y: front.y });
      break;
    }
    default: return false;
  }
  startCd();
  return true;
}

// ---------------- Cập nhật mỗi tick ----------------
function updateHero(match, h, dt) {
  const t = match.time;
  if (h.dead) {
    gainXp(match, h, match.map.XP_PASSIVE * dt, 'passive'); // XP + vàng thụ động vẫn chạy khi chờ hồi sinh
    gainGold(h, match.map.GOLD_PASSIVE * dt);
    h.respawnIn -= dt;
    if (h.respawnIn <= 0) {
      const sp = match.spawnPoint(h.team);
      Object.assign(h, { dead: false, x: sp.x, y: sp.y, cmd: null, atkCd: 0, st: K.newStatus(), giantUntil: 0, hasteUntil: 0, mark: null, retreating: false, lastCombat: -99 });
      recalc(h, t, true);
      match.event({ e: 'respawn', team: h.team });
    }
    return;
  }
  for (const k in h.cds) h.cds[k] = Math.max(0, h.cds[k] - dt);
  gainXp(match, h, match.map.XP_PASSIVE * dt, 'passive');
  gainGold(h, match.map.GOLD_PASSIVE * dt);
  if (h._giant !== t < h.giantUntil || h._haste !== t < h.hasteUntil) recalc(h, t);
  if (h.mark && t >= h.mark.until) h.mark = null;

  // Fountain: ngừng giao tranh FOUNTAIN_IDLE giây thì hồi máu rất nhanh
  h.healing = match.map.inFountain(h.team, h, 0.3) &&
    t - h.lastCombat >= match.map.FOUNTAIN_IDLE && h.hp < h.maxHp;
  if (h.healing) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * match.map.FOUNTAIN_HEAL * dt);

  const sm = K.slowMult(h, t);
  h.atkCd = Math.max(0, h.atkCd - dt * sm);
  h.moving = false;
  if (K.stunned(h, t)) return;

  if (h.ai) { h.thinkIn -= dt; if (h.thinkIn <= 0) { h.thinkIn = 0.25; aiBuy(match, h); aiThink(match, h); } }

  const step = h.speed * sm * dt;
  const c = h.cmd;
  if (c && c.type === 'move') {
    h.moving = !K.moveToward(h, c, step, match.map);
    if (!h.moving) h.cmd = null;
    return;
  }
  if (c && c.type === 'cast') {
    const sk = skillDef(h, c.slot);
    if (!canCast(match, h, c.slot)) { h.cmd = null; return; }
    if (K.dist(h, c) <= sk.range) { h.cmd = null; castNow(match, h, c.slot, { x: c.x, y: c.y }); }
    else h.moving = true, K.moveToward(h, c, step, match.map);
    return;
  }
  let tgt = null;
  if (c && c.type === 'attack') {
    tgt = c.target;
    const tooFar = !c.locked && K.edgeDist(h, tgt) > C.HERO_ACQUIRE * 1.6;
    if (!K.canHit(h, tgt) || tooFar) {
      c.locked = false;
      tgt = c.target = acquire(match, h, C.HERO_ACQUIRE, c.prefer);
      if (!tgt) { h.cmd = null; }
    }
  } else {
    // Đứng yên: tự đánh thứ trong tầm (không đuổi theo)
    tgt = h.autoTarget && K.canHit(h, h.autoTarget) && K.edgeDist(h, h.autoTarget) <= h.range + 0.2
      ? h.autoTarget : acquire(match, h, h.range + 0.2);
    h.autoTarget = tgt;
  }
  if (!tgt) return;
  // Trong fountain: không đánh thường được (chỉ để hồi máu, không thủ nhà từ đây)
  const inF = match.map.inFountain(h.team, h, 0);
  if (K.edgeDist(h, tgt) <= h.range + 0.15 && !inF) {
    if (Math.abs(tgt.x - h.x) > 0.05) h.facing = tgt.x < h.x ? -1 : 1;
    if (h.atkCd <= 0) { h.atkCd = 1 / h.as; match.attack(h, tgt); }
  } else if (c && c.type === 'attack') {
    h.moving = true;
    K.moveToward(h, tgt, step, match.map);
  }
}

// ---------------- AI ----------------
function aiThink(match, h) {
  const t = match.time;
  const enemy = C.enemyOf(h.team);
  const eh = match.heroes[enemy];
  const ehOk = eh && K.alive(eh) && !eh.dead;
  const dEh = ehOk ? K.dist(h, eh) : 99;
  const near = (r) => K.enemiesInRadius(match, h.team, h.x, h.y, r);
  const home = match.spawnPoint(h.team);
  const hpPct = h.hp / h.maxHp;

  // ---- skill ----
  if (h.type === 'alpha') {
    if (canCast(match, h, 's1') && ((ehOk && dEh <= 4.5 && K.canHit(h, eh)) || near(4).length >= 3))
      tryCast(match, h, 's1', ehOk && dEh <= 4.5 ? { x: eh.x, y: eh.y } : null);
    if (canCast(match, h, 's2') && (near(2.4).length >= 2 || dEh <= 2.2)) tryCast(match, h, 's2');
    if (canCast(match, h, 'ult') && (dEh <= 5 || near(3).some((e) => e.kind === 'tower'))) tryCast(match, h, 'ult');
  } else if (h.type === 'godk') {
    const allyHurt = match.ents.some((e) => e.team === h.team && e.kind === 'hero' && e !== h && K.alive(e) && e.hp / e.maxHp < 0.5 && K.dist(h, e) < 4.5);
    if (canCast(match, h, 's1') && ((hpPct < 0.65 && near(4).length) || allyHurt)) tryCast(match, h, 's1');
    if (h.mark && t < h.mark.until) {
      if (hpPct < 0.6 || h.mark.until - t < 0.6) tryCast(match, h, 's2');
    } else if (canCast(match, h, 's2') && (dEh <= 4.5 || (hpPct < 0.85 && near(4).length))) tryCast(match, h, 's2');
    if (canCast(match, h, 'ult')) {
      if (ehOk && dEh <= 6.5) tryCast(match, h, 'ult', { x: eh.x, y: eh.y });
      else {
        const grp = near(6).filter((e) => e.kind === 'unit');
        if (grp.length >= 4) tryCast(match, h, 'ult', { x: grp[0].x, y: grp[0].y });
      }
    }
  } else if (h.type === 'winter') {
    if (canCast(match, h, 's1')) {
      if (ehOk && dEh <= 7) tryCast(match, h, 's1', { x: eh.x, y: eh.y });
      else { const g = near(7); if (g.length >= 3) tryCast(match, h, 's1', { x: g[0].x, y: g[0].y }); }
    }
    if (canCast(match, h, 's2') && ((ehOk && !eh.ranged && dEh < 3) || h.retreating)) tryCast(match, h, 's2');
    if (canCast(match, h, 'ult') && h.lv >= 5) tryCast(match, h, 'ult');
  }
  if (h.cmd && h.cmd.type === 'cast') return;

  // ---- di chuyển (kiểu MOBA): luôn đẩy làn, chỉ về fountain khi máu thấp ----
  const M = match.map;
  if (hpPct < M.HERO_AI_RETREAT) h.retreating = true;
  if (h.retreating && hpPct >= 0.95) h.retreating = false;
  if (h.retreating) { h.cmd = { type: 'move', x: home.x, y: home.y }; return; }

  // Winter thả diều tướng cận chiến
  if (h.type === 'winter' && ehOk && !eh.ranged && dEh < 2.2) {
    const dx = h.x - eh.x, dy = h.y - eh.y, l = Math.hypot(dx, dy) || 1;
    const p = K.landingPoint(h, { x: h.x + (dx / l) * 2.5, y: h.y + (dy / l) * 2.5 }, M);
    h.cmd = { type: 'move', x: p.x, y: p.y };
    return;
  }

  // Chọn làn (xét lại mỗi 4s): làn có nhiều lính phe mình nhất → làn có tướng địch → giữ làn cũ
  h.laneCheck -= 0.25;
  if (!h.lane || h.laneCheck <= 0) {
    h.laneCheck = 4;
    const cnt = { L: 0, R: 0 };
    for (const e of match.ents) if (e.kind === 'unit' && e.team === h.team && K.alive(e) && !e.isBuilding) cnt[e.x < M.MAP_W / 2 ? 'L' : 'R']++;
    if (cnt.L !== cnt.R) h.lane = cnt.L > cnt.R ? 'L' : 'R';
    else if (ehOk) h.lane = eh.x < M.MAP_W / 2 ? 'L' : 'R';
    else if (!h.lane) h.lane = h.team === 'blue' ? 'L' : 'R';
  }

  // 1) Tướng địch ở gần → đánh (trừ khi nó đứng dưới nhà địch mà mình máu không đủ)
  const enemyTowers = match.towers.filter((tw) => tw.team === enemy && K.alive(tw));
  const underTower = (p) => enemyTowers.find((tw) => tw.active && K.dist(p, tw) <= tw.range + 0.5);
  if (ehOk && dEh < 6 && K.canHit(h, eh) && (!underTower(eh) || hpPct > 0.6)) { h.cmd = { type: 'attack', target: eh }; return; }
  // 2) Lính / công trình địch gần → dọn
  const foe = K.nearest(match, h, 5, (e) => K.canHit(h, e) && (e.kind === 'unit' || (e.isBuilding && e.kind !== 'tower')) && (!underTower(e) || hpPct > 0.5));
  if (foe) { h.cmd = { type: 'attack', target: foe }; return; }
  // 3) Đẩy nhà của làn: nhà phụ làn đó, vỡ rồi thì nhà chính
  const laneLeft = h.lane === 'L';
  const tgtTower = enemyTowers.find((tw) => tw.tkind === 'princess' && (tw.x < M.MAP_W / 2) === laneLeft)
    || enemyTowers.find((tw) => tw.tkind === 'king');
  if (!tgtTower) return;
  // An toàn để đánh nhà khi: có lính phe mình đang ở trong tầm nhà, hoặc nhà đang bắn mục tiêu khác, hoặc nhà chưa thức (king)
  const alliesTanking = match.ents.some((e) => e.team === h.team && e.kind === 'unit' && K.alive(e) && K.dist(e, tgtTower) <= tgtTower.range);
  const safe = !tgtTower.active || alliesTanking || (tgtTower.target && tgtTower.target !== h) || hpPct > 0.85 && h.lv >= 8;
  if (safe) { h.cmd = { type: 'attack', target: tgtTower }; return; }
  // Chưa an toàn: đứng chờ ngay ngoài tầm nhà, phía làn mình, đợi lính lên
  const bridge = M.BRIDGES.reduce((a, b2) => (Math.abs(b2.x - tgtTower.x) < Math.abs(a.x - tgtTower.x) ? b2 : a));
  const by = h.team === 'blue' ? M.RIVER_Y1 : M.RIVER_Y0;
  const dx = bridge.x - tgtTower.x, dy = by - tgtTower.y, l = Math.hypot(dx, dy) || 1;
  const wait = { x: tgtTower.x + (dx / l) * (tgtTower.range + 1.3), y: tgtTower.y + (dy / l) * (tgtTower.range + 1.3) };
  const w = K.landingPoint(wait, wait, M);
  if (Math.hypot(h.x - w.x, h.y - w.y) > 0.6) h.cmd = { type: 'move', x: w.x, y: w.y };
}

module.exports = { createHero, updateHero, handleInput, setLevel, gainXp, gainGold, buyItem, recalc, pointsLeft, autoUpgrade };
