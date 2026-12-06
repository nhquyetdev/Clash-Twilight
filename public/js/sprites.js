// ============================================================
// js/sprites.js — Ảnh nhân vật / lính / nhà + ANIMATION
//
// 1) Ảnh TĨNH (1 hình PNG): game tự tạo animation bằng code
//    (thở khi đứng, nhún + nghiêng khi đi, lao tới khi đánh, phồng khi dùng skill, chớp sáng khi trúng đòn)
//      Hero : img/heroes/<loại>_<đội>.png → img/heroes/<loại>.png      (vd. alpha_blue.png, godk.png)
//      Lính : img/units/<loại>_<đội>.png  → img/units/<loại>.png       (vd. golem_red.png, dragon.png)
//      Nhà  : img/towers/king_blue.png, princess_red.png ...
// 2) SPRITE SHEET (tuỳ chọn, đẹp hơn): dải ngang nhiều khung VUÔNG xếp liền nhau
//      img/heroes/<loại>_idle.png / _walk.png / _attack.png / _cast.png
//      img/units/<loại>_idle.png  / _walk.png / _attack.png
//    Số khung = chiều rộng ÷ chiều cao (vd. 6 khung 128px → ảnh 768×128). Có sheet nào thì dùng sheet đó.
// Ảnh nhìn NGANG sang PHẢI, nền trong suốt. Game tự lật khi quay trái.
// ============================================================
const Sprites = (() => {
  const imgs = {};
  const wanted = {}; // key → đường dẫn
  const STATES = ['idle', 'walk', 'attack', 'cast'];
  function load(key, src) { wanted[key] = src; }
  for (const team of ['blue', 'red']) {
    load('king_' + team, `img/towers/king_${team}.png`);
    load('princess_' + team, `img/towers/princess_${team}.png`);
    for (const h of HEROES.list) load(`hero_${h}_${team}`, `img/heroes/${h}_${team}.png`);
    for (const u in CARDS_DATA.UNITS) load(`unit_${u}_${team}`, `img/units/${u}_${team}.png`);
  }
  // tướng + các skin theo map (shared/maps.js → heroSkins, vd. winter_xmas)
  const skins = new Set(HEROES.list);
  for (const id of MAPS.LIST) Object.values(MAPS.get(id).heroSkins || {}).forEach((k) => skins.add(k));
  for (const team of ['blue', 'red']) for (const h of skins) load(`hero_${h}_${team}`, `img/heroes/${h}_${team}.png`);
  for (const h of skins) {
    load(`hero_${h}`, `img/heroes/${h}.png`);
    for (const st of STATES) load(`hero_${h}@${st}`, `img/heroes/${h}_${st}.png`);
  }
  for (const u in CARDS_DATA.UNITS) {
    load(`unit_${u}`, `img/units/${u}.png`);
    for (const st of STATES) load(`unit_${u}@${st}`, `img/units/${u}_${st}.png`);
  }

  // Hỏi server có những ảnh nào rồi chỉ tải những ảnh đó
  // img/pixel.json = danh sách ảnh pixel art (vẽ sắc nét); ảnh khác (vd. ảnh tự vẽ) vẽ mượt
  Promise.all([
    fetch('/api/images').then((r) => r.json()).catch(() => null),
    fetch('img/pixel.json').then((r) => r.json()).catch(() => []),
  ]).then(([list, pixel]) => {
    const px = new Set(pixel);
    for (const key in wanted) {
      if (list && !list.includes(wanted[key])) continue;
      const im = new Image();
      im.pixel = px.has(wanted[key]);
      im.onload = () => (imgs[key] = im);
      im.src = wanted[key];
    }
  });
  const img = (base, team) => imgs[`${base}_${team}`] || imgs[base];

  const TEAM = {
    blue: { main: '#3d8bff', dark: '#1f5fc7', light: '#9cc6ff' },
    red: { main: '#ff4d4d', dark: '#c22e2e', light: '#ffb3b3' },
  };
  const canFilter = (() => { try { return 'filter' in document.createElement('canvas').getContext('2d'); } catch (e) { return false; } })();

  // ---------- Animation ----------
  // a = { atk, hurt, cast } = thời điểm (giây) bắt đầu đánh / trúng đòn / dùng skill
  const ATK_T = 0.28, HURT_T = 0.18, CAST_T = 0.45;
  function anim(a, time, moving, seed) {
    const atkK = a ? (time - a.atk) / ATK_T : 9;
    const hurtK = a ? (time - a.hurt) / HURT_T : 9;
    const castK = a ? (time - a.cast) / CAST_T : 9;
    const p = { sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, flash: 0, glow: 0, state: moving ? 'walk' : 'idle', k: 0 };
    if (moving) {
      const ph = time * 11 + seed;
      p.dy = -Math.abs(Math.sin(ph)) * 0.1;
      p.rot = Math.sin(ph) * 0.07;
      p.sy = 1 + Math.abs(Math.cos(ph)) * 0.03;
    } else {
      const b = Math.sin(time * 2.6 + seed);
      p.sy = 1 + b * 0.025; p.sx = 1 - b * 0.012;
    }
    if (atkK >= 0 && atkK < 1) {
      const k = Math.sin(atkK * Math.PI);
      p.dx += 0.28 * k; p.sx *= 1 + 0.12 * k; p.sy *= 1 - 0.1 * k; p.rot += 0.18 * k;
      p.state = 'attack'; p.k = atkK;
    }
    if (castK >= 0 && castK < 1) {
      const k = Math.sin(castK * Math.PI);
      p.sx *= 1 + 0.18 * k; p.sy *= 1 + 0.18 * k; p.dy -= 0.15 * k; p.glow = k;
      p.state = 'cast'; p.k = castK;
    }
    if (hurtK >= 0 && hurtK < 1) p.flash = 1 - hurtK;
    return p;
  }

  // Vẽ khung từ sprite sheet (nếu có) hoặc ảnh tĩnh. Trả về false nếu không có ảnh nào.
  function drawImageAnim(g, base, team, p, time, h) {
    let sheet = imgs[`${base}@${p.state}`];
    if (!sheet && p.state === 'cast') sheet = imgs[`${base}@attack`];
    if (!sheet && p.state === 'walk') sheet = imgs[`${base}@idle`];
    if (sheet) {
      g.imageSmoothingEnabled = !sheet.pixel;
      const n = Math.max(1, Math.round(sheet.width / sheet.height));
      const fw = sheet.width / n;
      const fi = p.state === 'attack' || p.state === 'cast'
        ? Math.min(n - 1, Math.floor(p.k * n)) : Math.floor(time * 10) % n;
      const w = (fw / sheet.height) * h;
      g.drawImage(sheet, fi * fw, 0, fw, sheet.height, -w / 2, -h, w, h);
      return true;
    }
    let im = img(base, team);
    if (!im) { // chỉ có sheet khác: dùng khung đầu của sheet bất kỳ
      const any = STATES.map((st) => imgs[`${base}@${st}`]).find(Boolean);
      if (!any) return false;
      g.imageSmoothingEnabled = !any.pixel;
      const n = Math.max(1, Math.round(any.width / any.height)), fw = any.width / n, w = (fw / any.height) * h;
      g.drawImage(any, 0, 0, fw, any.height, -w / 2, -h, w, h);
      return true;
    }
    g.imageSmoothingEnabled = !im.pixel;
    const w = (im.width / im.height) * h;
    g.drawImage(im, -w / 2, -h, w, h);
    return true;
  }

  // Áp biến đổi animation quanh điểm chân (x, y)
  function beginAnim(g, x, y, T, facing, p, extraScale) {
    g.save();
    g.translate(x + facing * p.dx * T, y + p.dy * T);
    g.rotate(facing * p.rot);
    g.scale(p.sx * extraScale, p.sy * extraScale);
    if (p.flash > 0 && canFilter) g.filter = `brightness(${1 + 1.6 * p.flash}) saturate(${1 - 0.5 * p.flash})`;
  }
  function endAnim(g, T, p) {
    if (canFilter) g.filter = 'none';
    if (p.flash > 0 && !canFilter) { // trình duyệt không hỗ trợ filter: chớp đỏ
      g.fillStyle = `rgba(255,80,80,${0.35 * p.flash})`;
      g.beginPath(); g.ellipse(0, -T * 0.5, T * 0.5, T * 0.6, 0, 0, 7); g.fill();
    }
    g.restore();
  }

  // ---------- Hero ----------
  function drawHero(g, x, y, T, type, team, facing, time, moving, scale = 1, a = null, skin = type) {
    const p = anim(a, time, moving, type.length * 1.7 + (team === 'red' ? 3 : 0));
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath(); g.ellipse(x, y + T * 0.35, T * 0.45 * scale, T * 0.16 * scale, 0, 0, 7); g.fill();
    if (p.glow) {
      g.fillStyle = `rgba(255,255,255,${0.35 * p.glow})`;
      g.beginPath(); g.arc(x, y - T * 0.5 * scale, T * (0.8 + 0.4 * p.glow) * scale, 0, 7); g.fill();
    }
    beginAnim(g, x, y + T * 0.4, T, facing, p, scale);
    // ảnh PNG / sprite sheet
    g.save();
    if (facing < 0) g.scale(-1, 1);
    const drawn = drawImageAnim(g, 'hero_' + skin, team, p, time, T * 1.6) || (skin !== type && drawImageAnim(g, 'hero_' + type, team, p, time, T * 1.6));
    g.restore();
    if (!drawn) drawHeroPlaceholder(g, T, type, team, facing);
    endAnim(g, T, p);
  }

  // Hình tạm khi chưa có ảnh (gốc toạ độ ở chân)
  function drawHeroPlaceholder(g, T, type, team, facing) {
    const c = TEAM[team], hc = HEROES[type].color;
    g.save();
    g.translate(0, -T * 0.4);
    g.scale(1.3, 1.3);
    g.fillStyle = c.dark;
    g.beginPath(); g.ellipse(0, -T * 0.05, T * 0.34, T * 0.4, 0, 0, 7); g.fill();
    g.fillStyle = c.main;
    g.beginPath(); g.ellipse(0, -T * 0.08, T * 0.3, T * 0.35, 0, 0, 7); g.fill();
    g.fillStyle = hc;
    g.fillRect(-T * 0.3, -T * 0.05, T * 0.6, T * 0.1);
    g.fillStyle = '#ffe0bd';
    g.beginPath(); g.arc(0, -T * 0.55, T * 0.24, 0, 7); g.fill();
    g.fillStyle = hc;
    g.beginPath(); g.arc(0, -T * 0.6, T * 0.25, Math.PI, 0); g.fill();
    g.fillStyle = '#222';
    g.beginPath(); g.arc(facing * T * 0.08, -T * 0.53, T * 0.035, 0, 7); g.fill();
    if (type === 'winter') {
      g.strokeStyle = '#8d5c2f'; g.lineWidth = T * 0.06;
      g.beginPath(); g.moveTo(facing * T * 0.32, T * 0.2); g.lineTo(facing * T * 0.32, -T * 0.6); g.stroke();
      g.fillStyle = '#9be7ff'; g.beginPath(); g.arc(facing * T * 0.32, -T * 0.65, T * 0.1, 0, 7); g.fill();
    } else if (type === 'godk') {
      g.fillStyle = '#c0c6d0';
      g.beginPath(); g.ellipse(facing * T * 0.3, -T * 0.08, T * 0.16, T * 0.24, 0, 0, 7); g.fill();
      g.strokeStyle = hc; g.lineWidth = T * 0.04; g.stroke();
    } else {
      g.strokeStyle = '#e9eef5'; g.lineWidth = T * 0.07; g.lineCap = 'round';
      g.beginPath(); g.moveTo(facing * T * 0.3, -T * 0.05); g.lineTo(facing * T * 0.55, -T * 0.55); g.stroke();
    }
    g.restore();
  }

  // ---------- Lính / công trình ----------
  const UNIT_VIS = 1.45; // phóng to hình lính cho dễ nhìn (không đổi va chạm)
  function drawUnit(g, x, y, T, def, team, facing, time, alpha, moving = false, a = null, seed = 0) {
    const r = def.radius * T * UNIT_VIS;
    const lift = def.air === 'high' ? T * 0.75 : def.air === 'low' ? T * 0.4 : 0;
    const fly = def.air ? Math.sin(time * 4 + seed) * T * 0.06 : 0;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath(); g.ellipse(x, y + r * 0.6, r * 0.9, r * 0.35, 0, 0, 7); g.fill();
    const yy = y - lift + fly;
    const p = def.building ? anim(a, time, false, seed) : anim(a, time, moving && !def.air, seed);
    if (def.building) { p.sx = 1; p.sy = 1; p.rot = 0; p.dx = 0; p.dy = 0; }
    const feet = yy + r * 0.75;
    beginAnim(g, x, feet, T * 0.8, facing, p, 1);
    g.save();
    if (facing < 0 && !def.building) g.scale(-1, 1);
    const drawn = drawImageAnim(g, 'unit_' + def.id, team, p, time, r * 2.8);
    g.restore();
    if (!drawn) {
      const c = TEAM[team];
      g.translate(0, -r * 0.75);
      if (def.building) {
        g.fillStyle = '#b9b2a3'; g.fillRect(-r * 0.7, -r * 1.4, r * 1.4, r * 1.6);
        g.fillStyle = '#d7d0c0'; g.fillRect(-r * 0.7, -r * 1.4, r * 0.4, r * 1.6);
        g.fillStyle = c.main;
        g.beginPath(); g.moveTo(-r * 0.9, -r * 1.3); g.lineTo(0, -r * 2.1); g.lineTo(r * 0.9, -r * 1.3); g.fill();
      } else {
        g.fillStyle = c.dark;
        g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
        g.fillStyle = c.main;
        g.beginPath(); g.arc(0, -r * 0.08, r * 0.86, 0, 7); g.fill();
      }
      g.font = `${Math.round(r * (def.building ? 1.0 : 1.25))}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (facing < 0 && !def.building) g.scale(-1, 1);
      g.fillText(def.icon, 0, def.building ? -r * 0.6 : 0);
    }
    endAnim(g, T * 0.8, p);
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

  return { drawHero, drawUnit, drawTower, hpBar, roundRect, TEAM, get images() { return imgs; } };
})();
