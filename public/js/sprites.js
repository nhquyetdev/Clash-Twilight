// ============================================================
// js/sprites.js — Ảnh nhân vật / lính / nhà. Có PNG thì dùng, chưa có thì vẽ tạm.
// Thứ tự tìm ảnh (cái nào có trước thì dùng):
//   Hero : img/heroes/<loại>_<đội>.png → img/heroes/<loại>.png      (vd. alpha_blue.png, godk.png)
//   Lính : img/units/<loại>_<đội>.png  → img/units/<loại>.png       (vd. golem_red.png, dragon.png)
//   Nhà  : img/towers/king_blue.png, princess_red.png ...
// Ảnh nhìn NGANG sang PHẢI, nền trong suốt. Game tự lật khi quay trái.
// ============================================================
const Sprites = (() => {
  const imgs = {};
  const wanted = {}; // key → đường dẫn
  function load(key, src) { wanted[key] = src; }
  for (const team of ['blue', 'red']) {
    load('king_' + team, `img/towers/king_${team}.png`);
    load('princess_' + team, `img/towers/princess_${team}.png`);
    for (const h of HEROES.list) load(`hero_${h}_${team}`, `img/heroes/${h}_${team}.png`);
    for (const u in CARDS_DATA.UNITS) load(`unit_${u}_${team}`, `img/units/${u}_${team}.png`);
  }
  for (const h of HEROES.list) load(`hero_${h}`, `img/heroes/${h}.png`);
  for (const u in CARDS_DATA.UNITS) load(`unit_${u}`, `img/units/${u}.png`);

  // Hỏi server có những ảnh nào rồi chỉ tải những ảnh đó
  const available = fetch('/api/images').then((r) => r.json()).catch(() => null);
  available.then((list) => {
    for (const key in wanted) {
      if (list && !list.includes(wanted[key])) continue;
      const im = new Image();
      im.onload = () => (imgs[key] = im);
      im.src = wanted[key];
    }
  });
  const img = (base, team) => imgs[`${base}_${team}`] || imgs[base];

  const TEAM = {
    blue: { main: '#3d8bff', dark: '#1f5fc7', light: '#9cc6ff' },
    red: { main: '#ff4d4d', dark: '#c22e2e', light: '#ffb3b3' },
  };

  // ---------- Hero ----------
  function drawHero(g, x, y, T, type, team, facing, time, moving, scale = 1) {
    const size = T * 1.6 * scale;
    const bob = moving ? Math.sin(time * 14) * T * 0.06 : Math.sin(time * 3) * T * 0.03;
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath(); g.ellipse(x, y + T * 0.35, T * 0.45 * scale, T * 0.16 * scale, 0, 0, 7); g.fill();

    const im = img('hero_' + type, team);
    if (im) {
      g.save();
      g.translate(x, y + bob);
      if (facing < 0) g.scale(-1, 1);
      const h = size, w = (im.width / im.height) * h;
      g.drawImage(im, -w / 2, -h + T * 0.4, w, h);
      g.restore();
      return;
    }
    // Vẽ tạm: thân màu đội + điểm nhấn màu tướng + biểu tượng
    const c = TEAM[team], hc = HEROES[type].color;
    g.save();
    g.translate(x, y + bob);
    g.scale(1.3 * scale, 1.3 * scale);
    g.fillStyle = c.dark;
    g.beginPath(); g.ellipse(0, -T * 0.05, T * 0.34, T * 0.4, 0, 0, 7); g.fill();
    g.fillStyle = c.main;
    g.beginPath(); g.ellipse(0, -T * 0.08, T * 0.3, T * 0.35, 0, 0, 7); g.fill();
    g.fillStyle = hc; // đai màu tướng
    g.fillRect(-T * 0.3, -T * 0.05, T * 0.6, T * 0.1);
    g.fillStyle = '#ffe0bd';
    g.beginPath(); g.arc(0, -T * 0.55, T * 0.24, 0, 7); g.fill();
    g.fillStyle = hc; // mũ màu tướng
    g.beginPath(); g.arc(0, -T * 0.6, T * 0.25, Math.PI, 0); g.fill();
    g.fillStyle = '#222';
    g.beginPath(); g.arc(facing * T * 0.08, -T * 0.53, T * 0.035, 0, 7); g.fill();
    if (type === 'winter') { // gậy phép
      g.strokeStyle = '#8d5c2f'; g.lineWidth = T * 0.06;
      g.beginPath(); g.moveTo(facing * T * 0.32, T * 0.2); g.lineTo(facing * T * 0.32, -T * 0.6); g.stroke();
      g.fillStyle = '#9be7ff'; g.beginPath(); g.arc(facing * T * 0.32, -T * 0.65, T * 0.1, 0, 7); g.fill();
    } else if (type === 'godk') { // khiên
      g.fillStyle = '#c0c6d0';
      g.beginPath(); g.ellipse(facing * T * 0.3, -T * 0.08, T * 0.16, T * 0.24, 0, 0, 7); g.fill();
      g.strokeStyle = hc; g.lineWidth = T * 0.04; g.stroke();
    } else { // kiếm
      g.strokeStyle = '#e9eef5'; g.lineWidth = T * 0.07; g.lineCap = 'round';
      g.beginPath(); g.moveTo(facing * T * 0.3, -T * 0.05); g.lineTo(facing * T * 0.55, -T * 0.55); g.stroke();
    }
    g.restore();
  }

  // ---------- Lính / công trình ----------
  const UNIT_VIS = 1.45; // phóng to hình lính cho dễ nhìn (không đổi va chạm)
  function drawUnit(g, x, y, T, def, team, facing, time, alpha) {
    const r = def.radius * T * UNIT_VIS;
    const lift = def.air === 'high' ? T * 0.75 : def.air === 'low' ? T * 0.4 : 0;
    const bob = def.air ? Math.sin(time * 4 + x) * T * 0.05 : 0;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath(); g.ellipse(x, y + r * 0.6, r * 0.9, r * 0.35, 0, 0, 7); g.fill();
    const yy = y - lift + bob;
    const im = img('unit_' + def.id, team);
    if (im) {
      g.translate(x, yy);
      if (facing < 0) g.scale(-1, 1);
      const h = r * 2.8, w = (im.width / im.height) * h;
      g.drawImage(im, -w / 2, -h * 0.75, w, h);
      g.restore();
      return yy;
    }
    const c = TEAM[team];
    if (def.building) {
      g.fillStyle = '#b9b2a3'; g.fillRect(x - r * 0.7, yy - r * 1.4, r * 1.4, r * 1.6);
      g.fillStyle = '#d7d0c0'; g.fillRect(x - r * 0.7, yy - r * 1.4, r * 0.4, r * 1.6);
      g.fillStyle = c.main;
      g.beginPath(); g.moveTo(x - r * 0.9, yy - r * 1.3); g.lineTo(x, yy - r * 2.1); g.lineTo(x + r * 0.9, yy - r * 1.3); g.fill();
    } else {
      g.fillStyle = c.dark;
      g.beginPath(); g.arc(x, yy, r, 0, 7); g.fill();
      g.fillStyle = c.main;
      g.beginPath(); g.arc(x, yy - r * 0.08, r * 0.86, 0, 7); g.fill();
    }
    g.font = `${Math.round(r * (def.building ? 1.0 : 1.25))}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (facing < 0 && !def.building) { g.translate(x, 0); g.scale(-1, 1); g.translate(-x, 0); }
    g.fillText(def.icon, x, def.building ? yy - r * 0.6 : yy);
    g.restore();
    return yy;
  }

  // ---------- Nhà ----------
  function drawTower(g, x, y, T, kind, team, hpPct, alive, active, disabledNow) {
    const r = GAME_CONFIG.TOWER_STATS[kind].radius * T;
    if (!alive) {
      g.fillStyle = '#9b9384';
      g.beginPath(); g.ellipse(x, y, r * 0.95, r * 0.6, 0, 0, 7); g.fill();
      g.fillStyle = '#7d766a';
      for (let i = 0; i < 6; i++) {
        g.beginPath(); g.arc(x + Math.cos(i) * r * 0.5, y + Math.sin(i * 2) * r * 0.25, r * 0.18, 0, 7); g.fill();
      }
      return;
    }
    const im = imgs[kind + '_' + team];
    if (im) {
      const w = r * 2.4, h = (im.height / im.width) * w;
      g.drawImage(im, x - w / 2, y + r * 0.6 - h, w, h);
      return;
    }
    const c = TEAM[team];
    const hgt = kind === 'king' ? r * 1.25 : r * 1.4;
    // bóng
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(x + r * 0.1, y + r * 0.55, r * 1.05, r * 0.45, 0, 0, 7); g.fill();
    // thân đá
    g.fillStyle = '#b9b2a3';
    g.fillRect(x - r * 0.85, y - hgt + r * 0.5, r * 1.7, hgt);
    g.fillStyle = '#d7d0c0';
    g.fillRect(x - r * 0.85, y - hgt + r * 0.5, r * 0.5, hgt);
    g.fillStyle = '#b9b2a3';
    g.beginPath(); g.ellipse(x, y + r * 0.5, r * 0.85, r * 0.3, 0, 0, Math.PI); g.fill();
    // mặt trên
    g.fillStyle = '#e4ddcc';
    g.beginPath(); g.ellipse(x, y - hgt + r * 0.5, r * 0.95, r * 0.4, 0, 0, 7); g.fill();
    // răng cưa
    g.fillStyle = '#a49c8c';
    for (let i = -2; i <= 2; i++) g.fillRect(x + i * r * 0.36 - r * 0.12, y - hgt + r * 0.15, r * 0.24, r * 0.28);
    // mái / cờ màu đội
    g.fillStyle = c.main;
    g.beginPath(); g.ellipse(x, y - hgt + r * 0.5, r * 0.62, r * 0.27, 0, 0, 7); g.fill();
    if (kind === 'king') {
      // vương miện
      g.fillStyle = '#ffd23f';
      g.beginPath();
      const cy = y - hgt + r * 0.35;
      g.moveTo(x - r * 0.35, cy); g.lineTo(x - r * 0.35, cy - r * 0.35); g.lineTo(x - r * 0.18, cy - r * 0.18);
      g.lineTo(x, cy - r * 0.45); g.lineTo(x + r * 0.18, cy - r * 0.18); g.lineTo(x + r * 0.35, cy - r * 0.35);
      g.lineTo(x + r * 0.35, cy); g.closePath(); g.fill();
      if (!active) { // nhà chính đang "ngủ"
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = `bold ${Math.round(T * 0.4)}px sans-serif`;
        g.textAlign = 'center'; g.fillText('z', x + r * 0.7, y - hgt);
      }
    } else {
      g.strokeStyle = c.dark; g.lineWidth = Math.max(1, T * 0.05);
      g.beginPath(); g.moveTo(x, y - hgt + r * 0.4); g.lineTo(x, y - hgt - r * 0.5); g.stroke();
      g.fillStyle = c.main;
      g.beginPath(); g.moveTo(x, y - hgt - r * 0.5); g.lineTo(x + r * 0.5, y - hgt - r * 0.35); g.lineTo(x, y - hgt - r * 0.2); g.fill();
    }
  }

  function hpBar(g, x, y, w, pct, team, mine) {
    if (w <= 0) return;
    pct = Math.max(0, Math.min(1, pct));
    const h = Math.max(4, w * 0.13);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(g, x - w / 2 - 1, y - 1, w + 2, h + 2, 3); g.fill();
    g.fillStyle = mine ? '#4cd964' : TEAM[team].main;
    if (pct > 0) { roundRect(g, x - w / 2, y, Math.max(3, w * pct), h, Math.min(2, w * pct / 2)); g.fill(); }
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  return { drawHero, drawUnit, drawTower, hpBar, roundRect, TEAM };
})();
