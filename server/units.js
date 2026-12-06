// ============================================================
// server/units.js — Lính & công trình: tạo, AI di chuyển/đánh, chết
// Chỉ số lấy từ shared/cards.js (UNITS)
// ============================================================
const C = require('../shared/config');
const { UNITS } = require('../shared/cards');
const K = require('./combat');

function createUnit(match, type, team, x, y, overrides = {}) {
  const d = UNITS[type];
  const u = {
    id: 'u' + match.nextId++, kind: 'unit', type, team, x, y,
    hp: d.hp, maxHp: d.hp, atk: d.atk, as: d.as, range: d.range, speed: d.speed, def: 0,
    radius: d.radius, air: d.air || false, isBuilding: !!d.building,
    targets: d.targets, hitsAir: d.targets === 'all', splash: d.splash || 0, projectile: d.projectile,
    st: K.newStatus(), atkCd: 0.3, target: null, facing: team === 'blue' ? -1 : 1,
    born: match.time, deploying: true, readyAt: match.time + match.map.DEPLOY_DELAY,
    lastAttacker: null, lastHitAt: -99, invisible: false, dead: false, laneX: x,
    ...overrides,
  };
  if (d.building) u.decay = u.maxHp / d.lifetime;
  match.ents.push(u);
  return u;
}

// Đích hành quân: lính thả bên nào đi LÀN bên đó (trái/phải theo vị trí thả).
//   - Có công trình địch (vd. Arrow Tower) trong tầm nhìn → đánh nó trước
//   - Nhà phụ cùng làn còn → đánh nhà phụ đó; vỡ rồi → đánh nhà chính (không đổi sang làn kia)
function marchTarget(match, u) {
  const M = match.map;
  let best = null, bd = M.UNIT_SIGHT;
  for (const e of match.ents) {
    if (e.team === u.team || !K.alive(e) || !e.isBuilding || e.kind === 'tower') continue;
    const d = K.dist(u, e);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) return best;
  const left = (u.laneX != null ? u.laneX : u.x) < M.MAP_W / 2;
  let princess = null, king = null;
  for (const tw of match.towers) {
    if (tw.team === u.team || !K.alive(tw)) continue;
    if (tw.tkind === 'king') king = tw;
    else if ((tw.x < M.MAP_W / 2) === left) princess = tw;
  }
  return princess || king;
}

function updateUnit(match, u, dt) {
  const t = match.time;
  const d = UNITS[u.type];
  if (u.deploying) { if (t >= u.readyAt) u.deploying = false; else return; }

  // Công trình: mất máu dần theo thời gian
  if (u.isBuilding) {
    u.hp -= u.decay * dt;
    if (u.hp <= 0) { match.kill(u, null); return; }
  }

  // Tàng hình theo chu kỳ (Assassin)
  if (d.stealth) {
    const cyc = d.stealth.visible + d.stealth.hidden;
    const ph = (t - u.readyAt) % cyc;
    const inv = ph >= d.stealth.visible;
    if (inv !== u.invisible) { u.invisible = inv; match.event({ e: 'stealth', id: u.id, on: inv }); }
  }

  if (K.stunned(u, t)) return;
  const sm = K.slowMult(u, t);
  u.atkCd = Math.max(0, u.atkCd - dt * sm);

  // Hoảng sợ: chạy ra xa nguồn, không đánh
  if (K.feared(u, t) && u.speed > 0) {
    const f = u.st.fearFrom;
    const away = { x: u.x + (u.x - f.x) * 3, y: u.y + (u.y - f.y) * 3 };
    const ox = u.x, oy = u.y;
    K.moveToward(u, away, u.speed * sm * dt, match.map);
    if (!u.air && !match.map.walkable(u.x, u.y)) { u.x = ox; u.y = oy; }
    return;
  }

  // ---- chọn mục tiêu ----
  let tgt = null;
  const la = u.lastAttacker;
  if (u.invisible) {
    tgt = marchTarget(match, u); // đang tàng hình: chỉ đi về phía tower
  } else if (d.retaliate && la && t - u.lastHitAt < 2.5 && K.alive(la) && !la.invisible &&
             la.air !== 'high' && K.dist(u, la) < 4.5) {
    tgt = la; // bị đánh → đánh trả
  } else {
    const cur = u.target;
    const isB = cur && (cur.kind === 'tower' || cur.isBuilding);
    if (cur && K.canHit(u, cur) && (isB || K.edgeDist(u, cur) <= match.map.UNIT_SIGHT + 1.5)) tgt = cur;
    if (!tgt) {
      tgt = u.targets === 'buildings'
        ? marchTarget(match, u)
        : K.nearest(match, u, Math.max(match.map.UNIT_SIGHT, u.range), (e) => K.canHit(u, e));
    }
  }
  u.target = tgt;

  // ---- đánh hoặc di chuyển ----
  if (tgt && K.edgeDist(u, tgt) <= u.range + u.radius * 0.5) {
    if (Math.abs(tgt.x - u.x) > 0.05) u.facing = tgt.x < u.x ? -1 : 1;
    if (u.atkCd <= 0) {
      u.atkCd = 1 / u.as;
      if (d.kamikaze) { match.kill(u, null); return; } // Bomb chạm tower → nổ
      match.attack(u, tgt);
    }
    return;
  }
  if (u.speed <= 0) return;
  const dest = tgt || marchTarget(match, u);
  if (!dest) return;
  K.moveToward(u, dest, u.speed * sm * dt, match.map, match.towers);
}

// Đẩy các quân không chồng lên nhau (cùng tầng: đất với đất, bay với bay)
function separate(match) {
  const movers = match.ents.filter((e) => (e.kind === 'unit' || e.kind === 'hero') && K.alive(e) && !e.isBuilding);
  for (let i = 0; i < movers.length; i++) {
    const a = movers[i];
    for (let j = i + 1; j < movers.length; j++) {
      const b = movers[j];
      if (!!a.air !== !!b.air) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const min = (a.radius + b.radius) * 0.85;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (min - d) / 2;
      const nx = dx / d, ny = dy / d;
      const wa = a.kind === 'hero' ? 0.3 : 1, wb = b.kind === 'hero' ? 0.3 : 1;
      nudge(a, -nx * push * wa, -ny * push * wa, match.map);
      nudge(b, nx * push * wb, ny * push * wb, match.map);
    }
    // không đè lên tower
    if (!a.air) for (const tw of match.towers) {
      if (!K.alive(tw)) continue;
      const r = tw.radius + a.radius * 0.6, dx = a.x - tw.x, dy = a.y - tw.y, d = Math.hypot(dx, dy);
      if (d < r && d > 1e-6) {
        // đẩy ra + trượt vòng quanh tower (để đi từ fountain vòng qua nhà chính không bị kẹt)
        const nx = dx / d, ny = dy / d, side = Math.abs(dx) > 0.05 ? Math.sign(dx) : (a.team === 'blue' ? 1 : -1);
        nudge(a, nx * (r - d) + side * Math.abs(ny) * 0.12, ny * (r - d), match.map);
      }
    }
  }
}
function nudge(e, dx, dy, M) {
  const nx = Math.max(0.4, Math.min(M.MAP_W - 0.4, e.x + dx));
  const ny = Math.max(0.4, Math.min(M.MAP_H - 0.4, e.y + dy));
  if (!e.air && !M.walkable(nx, ny)) return;
  e.x = nx; e.y = ny;
}

module.exports = { createUnit, updateUnit, separate, marchTarget };
