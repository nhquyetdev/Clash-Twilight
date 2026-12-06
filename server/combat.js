// ============================================================
// server/combat.js — Hàm dùng chung: khoảng cách, di chuyển qua cầu,
// chọn mục tiêu, trạng thái (choáng / chậm / hoảng sợ / khiên)
//
// Mọi "thực thể" (tower, hero, unit) có chung các trường:
//   id, kind ('tower'|'hero'|'unit'), team, x, y, hp, maxHp, def, radius,
//   air (false|'low'|'high'), isBuilding, st (trạng thái)
// ============================================================
const C = require('../shared/config');
const H = require('../shared/heroes');

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const edgeDist = (a, b) => dist(a, b) - (b.radius || 0.5);

function newStatus() {
  return { stunUntil: 0, slowUntil: 0, slowAmt: 0, fearUntil: 0, fearFrom: null, shieldUntil: 0, shieldHp: 0, disabledUntil: 0 };
}

const alive = (e) => e && e.hp > 0 && !e.dead;
const shielded = (e, t) => t < e.st.shieldUntil && e.st.shieldHp > 0;
const stunned = (e, t) => t < e.st.stunUntil;
const feared = (e, t) => t < e.st.fearUntil;
const disabled = (e, t) => t < e.st.disabledUntil;
const slowMult = (e, t) => (t < e.st.slowUntil ? 1 - e.st.slowAmt : 1);

function applyStun(e, dur, t) {
  if (e.kind === 'tower' || e.isBuilding || shielded(e, t)) return false;
  e.st.stunUntil = Math.max(e.st.stunUntil, t + dur);
  return true;
}
function applySlow(e, amt, dur, t) {
  if (e.kind === 'tower' || e.isBuilding || shielded(e, t)) return false;
  if (t < e.st.slowUntil && e.st.slowAmt > amt) return false;
  e.st.slowAmt = amt; e.st.slowUntil = Math.max(e.st.slowUntil, t + dur);
  return true;
}
function applyFear(e, from, dur, t) {
  if (e.kind !== 'unit' || e.isBuilding || shielded(e, t)) return false;
  e.st.fearUntil = t + dur; e.st.fearFrom = { x: from.x, y: from.y };
  return true;
}
function applyShield(e, amount, dur, t) {
  e.st.shieldHp = Math.max(shielded(e, t) ? e.st.shieldHp : 0, amount);
  e.st.shieldUntil = t + dur;
}

// Có thể tấn công mục tiêu này không?
function canHit(att, tgt) {
  if (!alive(tgt) || tgt.team === att.team) return false;
  if (tgt.invisible || tgt.deploying) return false;
  if (tgt.air === 'high' && !att.hitsAir) return false;
  if (att.targets === 'buildings' && !(tgt.kind === 'tower' || tgt.isBuilding)) return false;
  return true;
}

// Tìm mục tiêu gần nhất trong bán kính (tính tới mép)
function nearest(match, from, radius, filter) {
  let best = null, bd = radius;
  for (const e of match.ents) {
    if (!filter(e)) continue;
    const d = edgeDist(from, e);
    if (d <= bd) { bd = d; best = e; }
  }
  return best;
}

function enemiesInRadius(match, team, x, y, r, opts = {}) {
  const out = [];
  for (const e of match.ents) {
    if (!alive(e) || e.team === team || e.deploying) continue;
    if (e.invisible && !opts.includeInvisible) continue;
    if (opts.noAir && e.air === 'high') continue;
    if (Math.hypot(e.x - x, e.y - y) <= r + (e.radius || 0.5) * 0.5) out.push(e);
  }
  return out;
}

// Ô hợp lệ cho quân đi bộ (không đứng giữa sông trừ khi trên cầu)
function walkable(x, y, M = C) {
  return M.walkable(x, y);
}

// Di chuyển tới đích; quân đi bộ phải qua cầu gần nhất. Trả về true nếu đã tới.
// M = map của trận (shared/maps.js), mặc định map 1.
function moveToward(e, dest, step, M = C, obs = null) {
  let wp = dest;
  if (!e.air) {
    const sideE = M.sideOf(e.y), sideD = M.sideOf(dest.y);
    if (sideE !== sideD || (sideE === 'river' && !M.onBridge(e.x))) {
      const bridge = M.BRIDGES.reduce((a, b) =>
        Math.abs(b.x - e.x) + Math.abs(b.x - dest.x) < Math.abs(a.x - e.x) + Math.abs(a.x - dest.x) ? b : a);
      if (sideE !== 'river' && Math.abs(e.x - bridge.x) > 0.35) {
        wp = { x: bridge.x, y: sideE === 'blue' ? M.RIVER_Y1 + 0.4 : M.RIVER_Y0 - 0.4 };
      } else if (sideD !== 'river') {
        wp = { x: bridge.x, y: sideD === 'blue' ? M.RIVER_Y1 + 0.5 : M.RIVER_Y0 - 0.5 };
      }
    }
  }
  const d = dist(e, wp);
  if (d < 1e-6) return wp === dest;
  if (d <= step) { e.x = wp.x; e.y = wp.y; return wp === dest; }
  let ux = (wp.x - e.x) / d, uy = (wp.y - e.y) / d;
  // Né vật cản (tower): nếu tower nằm chắn đường phía trước → đi vòng theo hướng tiếp tuyến
  if (obs && !e.air) {
    for (const o of obs) {
      if (o === dest || !alive(o)) continue;
      const ox = o.x - e.x, oy = o.y - e.y, od = Math.hypot(ox, oy);
      const rr = (o.radius || 1) + (e.radius || 0.4) + 0.15;
      if (od > rr + 1.2 || od >= d + rr) continue;    // ở xa hoặc sau đích
      const ahead = ox * ux + oy * uy;                 // tower nằm phía trước?
      if (ahead <= 0) continue;
      const lateral = Math.abs(ox * uy - oy * ux);     // khoảng cách ngang tới đường đi
      if (lateral >= rr) continue;
      // chọn phía vòng (giữ nguyên phía đã chọn để không lắc qua lắc lại khi đi thẳng vào giữa tower)
      let side;
      if (e._avoid && e._avoid.o === o) side = e._avoid.side;
      else {
        const cr = ox * uy - oy * ux;
        side = Math.abs(cr) > 0.15 ? (cr >= 0 ? 1 : -1) : (e.x <= o.x ? 1 : -1);
        e._avoid = { o, side };
      }
      const tx = (-oy / od) * -side, ty = (ox / od) * -side;
      ux = tx; uy = ty;
      break;
    }
  }
  const nx = e.x + ux * step;
  const ny = e.y + uy * step;
  if (Math.abs(ux) > 0.05) e.facing = ux < 0 ? -1 : 1;
  e.x = Math.max(0.4, Math.min(M.MAP_W - 0.4, nx));
  e.y = Math.max(0.4, Math.min(M.MAP_H - 0.4, ny));
  return false;
}

// Điểm hạ cánh hợp lệ khi lướt/nhảy theo đường thẳng
function landingPoint(from, to, M = C) {
  const d = dist(from, to);
  const steps = Math.max(1, Math.ceil(d / 0.1));
  let last = { x: from.x, y: from.y };
  for (let i = 1; i <= steps; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    p.x = Math.max(0.4, Math.min(M.MAP_W - 0.4, p.x));
    p.y = Math.max(0.4, Math.min(M.MAP_H - 0.4, p.y));
    if (M.walkable(p.x, p.y)) last = p;
  }
  return last;
}

const reduce = (dmg, def) => (dmg * H.DEF_K) / (H.DEF_K + Math.max(0, def || 0));

module.exports = {
  dist, edgeDist, newStatus, alive, shielded, stunned, feared, disabled, slowMult,
  applyStun, applySlow, applyFear, applyShield, canHit, nearest, enemiesInRadius,
  walkable, moveToward, landingPoint, reduce,
};
