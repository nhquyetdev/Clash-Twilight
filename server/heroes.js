// ============================================================
// server/heroes.js — Hero: chỉ số, lệnh người chơi, skill, AI
// Chỉ số + thông số skill ở shared/heroes.js
// ============================================================
const C = require('../shared/config');
const H = require('../shared/heroes');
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
    lv: 1, sk: { s1: 0, s2: 0, ult: 0 }, cds: { s1: 0, s2: 0, ult: 0 },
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
function acquire(match, h, radius) {
  const ok = (e) => K.canHit(h, e);
  if (h.type === 'winter') { // ưu tiên tướng
    const eh = match.heroes[C.enemyOf(h.team)];
    if (ok(eh) && K.edgeDist(h, eh) <= radius) return eh;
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
  if (!h || h.dead) return;
  if (m.kind === 'hero_move') {
    const x = +m.x, y = +m.y;
    if (!isFinite(x) || !isFinite(y)) return;
    h.cmd = { type: 'move', x: clampX(x), y: clampY(y) };
  } else if (m.kind === 'hero_attack') {
    h.cmd = { type: 'attack', target: acquire(match, h, C.HERO_ACQUIRE) };
    if (!h.cmd.target) h.cmd = null;
  } else if (m.kind === 'hero_next_target') {
    nextTarget(match, h);
  } else if (m.kind === 'hero_upgrade') {
    upgrade(h, m.slot);
  } else if (m.kind === 'hero_skill') {
    const aim = isFinite(+m.x) && isFinite(+m.y) && m.x !== null ? { x: clampX(+m.x), y: clampY(+m.y) } : null;
    if (m.cancel) { if (h.cmd && h.cmd.type === 'cast' && h.cmd.slot === m.slot) h.cmd = null; return; }
    tryCast(match, h, m.slot, aim);
  }
}
const clampX = (x) => Math.max(0.5, Math.min(C.MAP_W - 0.5, x));
const clampY = (y) => Math.max(0.5, Math.min(C.MAP_H - 0.5, y));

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
      const land = K.landingPoint(h, to);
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
      const land = K.landingPoint(h, aim || h);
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
  if (h._giant !== t < h.giantUntil || h._haste !== t < h.hasteUntil) recalc(h, t);
  if (h.mark && t >= h.mark.until) h.mark = null;

  // Fountain: ngừng giao tranh FOUNTAIN_IDLE giây thì hồi máu rất nhanh
  h.healing = K.dist(h, C.fountainOf(h.team)) <= C.FOUNTAIN.radius + 0.3 &&
    t - h.lastCombat >= C.FOUNTAIN_IDLE && h.hp < h.maxHp;
  if (h.healing) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * C.FOUNTAIN_HEAL * dt);

  const sm = K.slowMult(h, t);
  h.atkCd = Math.max(0, h.atkCd - dt * sm);
  h.moving = false;
  if (K.stunned(h, t)) return;

  if (h.ai) { h.thinkIn -= dt; if (h.thinkIn <= 0) { h.thinkIn = 0.25; aiThink(match, h); } }

  const step = h.speed * sm * dt;
  const c = h.cmd;
  if (c && c.type === 'move') {
    h.moving = !K.moveToward(h, c, step);
    if (!h.moving) h.cmd = null;
    return;
  }
  if (c && c.type === 'cast') {
    const sk = skillDef(h, c.slot);
    if (!canCast(match, h, c.slot)) { h.cmd = null; return; }
    if (K.dist(h, c) <= sk.range) { h.cmd = null; castNow(match, h, c.slot, { x: c.x, y: c.y }); }
    else h.moving = true, K.moveToward(h, c, step);
    return;
  }
  let tgt = null;
  if (c && c.type === 'attack') {
    tgt = c.target;
    if (!K.canHit(h, tgt) || K.edgeDist(h, tgt) > C.HERO_ACQUIRE * 1.6) {
      tgt = c.target = acquire(match, h, C.HERO_ACQUIRE);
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
  const inF = C.inFountain(h.team, h, 0);
  if (K.edgeDist(h, tgt) <= h.range + 0.15 && !inF) {
    if (Math.abs(tgt.x - h.x) > 0.05) h.facing = tgt.x < h.x ? -1 : 1;
    if (h.atkCd <= 0) { h.atkCd = 1 / h.as; match.attack(h, tgt); }
  } else if (c && c.type === 'attack') {
    h.moving = true;
    K.moveToward(h, tgt, step);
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

  // ---- di chuyển ----
  if (hpPct < 0.3) h.retreating = true;
  if (h.retreating && hpPct >= 0.95) h.retreating = false;
  if (h.retreating) { h.cmd = { type: 'move', x: home.x, y: home.y }; return; }

  // Winter thả diều tướng cận chiến
  if (h.type === 'winter' && ehOk && !eh.ranged && dEh < 2.2) {
    const dx = h.x - eh.x, dy = h.y - eh.y, l = Math.hypot(dx, dy) || 1;
    const p = K.landingPoint(h, { x: h.x + (dx / l) * 2.5, y: h.y + (dy / l) * 2.5 });
    h.cmd = { type: 'move', x: p.x, y: p.y };
    return;
  }

  let target = null;
  if (ehOk && dEh < 6 && K.canHit(h, eh)) target = eh;
  if (!target) target = K.nearest(match, h, 5, (e) => K.canHit(h, e) && e.kind === 'unit');
  if (!target && h.lv >= C.HERO_AI_PUSH_LEVEL) {
    target = K.nearest(match, h, 99, (e) => K.canHit(h, e) && (e.kind === 'tower' || e.isBuilding) && !e.id.endsWith('_king'))
      || K.nearest(match, h, 99, (e) => K.canHit(h, e) && (e.kind === 'tower' || e.isBuilding));
  }
  if (target) { h.cmd = { type: 'attack', target }; return; }

  // Không có gì: giữ cầu gần tướng địch
  const ref = ehOk ? eh : h;
  const bridge = C.BRIDGES.reduce((a, b) => (Math.abs(b.x - ref.x) < Math.abs(a.x - ref.x) ? b : a));
  const gy = h.team === 'blue' ? C.RIVER_Y1 + 2.5 : C.RIVER_Y0 - 2.5;
  if (Math.hypot(h.x - bridge.x, h.y - gy) > 0.6) h.cmd = { type: 'move', x: bridge.x, y: gy };
}

module.exports = { createHero, updateHero, handleInput, setLevel, recalc, pointsLeft, autoUpgrade };
