// ============================================================
// js/map.js — Vẽ map tone sáng kiểu Plants vs Zombies (thủ tục, không cần ảnh)
// Muốn dùng ảnh tự generate: đặt file  img/map/map.png  (tỉ lệ 18:40 = 9:20, dọc,
// đội Xanh ở DƯỚI). Nếu file tồn tại, game tự dùng ảnh thay cho map vẽ code.
// ============================================================
const MapRenderer = (() => {
  const C = GAME_CONFIG;
  const W = C.MAP_W, H = C.MAP_H;

  const COLORS = {
    grassA: '#86cf45', grassB: '#7bc23c', grassEdgeA: '#6fb535', grassEdgeB: '#66aa2f',
    path: '#e9d49a', pathEdge: '#d4b878',
    bank: '#e6cf8f', water1: '#5fd0f5', water2: '#2fa6e3', waterLine: 'rgba(255,255,255,0.45)',
    wood: '#b9824c', woodDark: '#8d5c2f', woodLight: '#d19a5e', rail: '#7a4e25',
    hedge: '#3f8f2a', hedgeLight: '#55a83a', flowerColors: ['#ffffff', '#ffe14d', '#ff7aa8', '#ff9f43'],
    pad: 'rgba(255,255,255,0.18)',
  };

  let customImg = null;
  const img = new Image();
  img.onload = () => { customImg = img; cache = null; };
  fetch('/api/images').then((r) => r.json())
    .then((list) => { if (list.includes('img/map/map.png')) img.src = 'img/map/map.png'; })
    .catch(() => (img.src = 'img/map/map.png'));

  // RNG cố định → map giống nhau mỗi lần vẽ
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

  let cache = null, cacheTile = 0;

  function build(tile) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * tile); cv.height = Math.round(H * tile);
    const g = cv.getContext('2d');
    const T = tile;

    if (customImg) { g.drawImage(customImg, 0, 0, cv.width, cv.height); return cv; }

    // --- Cỏ ô cờ ---
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const edge = x === 0 || x === W - 1;
      const even = (x + y) % 2 === 0;
      g.fillStyle = edge ? (even ? COLORS.grassEdgeA : COLORS.grassEdgeB) : (even ? COLORS.grassA : COLORS.grassB);
      g.fillRect(x * T, y * T, T + 1, T + 1);
    }

    // --- Đường đất (từ nhà phụ → cầu, nhà chính → nhà phụ) ---
    const lane = (x0, y0, x1, y1, w) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = COLORS.pathEdge; g.lineWidth = (w + 0.25) * T;
      g.beginPath(); g.moveTo(x0 * T, y0 * T); g.lineTo(x1 * T, y1 * T); g.stroke();
      g.strokeStyle = COLORS.path; g.lineWidth = w * T;
      g.beginPath(); g.moveTo(x0 * T, y0 * T); g.lineTo(x1 * T, y1 * T); g.stroke();
    };
    for (const team of ['blue', 'red']) {
      const ts = C.towerLayout(team);
      const king = ts.find((t) => t.kind === 'king');
      for (const p of ts.filter((t) => t.kind === 'princess')) {
        const riverEdge = team === 'blue' ? C.RIVER_Y1 : C.RIVER_Y0;
        lane(p.x, p.y, p.x, riverEdge, 1.3);
        lane(king.x, king.y, p.x, p.y, 1.0);
      }
    }

    // --- Fountain sau nhà chính ---
    for (const team of ['blue', 'red']) {
      const f = C.fountainOf(team), king = C.towerLayout(team).find((t) => t.kind === 'king');
      lane(f.x, f.y, king.x, king.y, 1.2);
      const R = C.FOUNTAIN.radius * T;
      const fx = f.x * T, fy = f.y * T;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath(); g.arc(fx + T * 0.08, fy + T * 0.12, R + T * 0.15, 0, 7); g.fill();
      g.fillStyle = '#cfc8b8';                       // vành đá
      g.beginPath(); g.arc(fx, fy, R + T * 0.1, 0, 7); g.fill();
      g.fillStyle = '#e9e3d4';
      g.beginPath(); g.arc(fx, fy, R - T * 0.05, 0, 7); g.fill();
      const wg = g.createRadialGradient(fx, fy, R * 0.1, fx, fy, R * 0.8);
      wg.addColorStop(0, '#bff3ff'); wg.addColorStop(1, '#3fb6ea');
      g.fillStyle = wg;                              // nước
      g.beginPath(); g.arc(fx, fy, R * 0.8, 0, 7); g.fill();
      g.strokeStyle = team === 'blue' ? '#3d8bff' : '#ff4d4d';   // viền màu đội
      g.lineWidth = Math.max(2, T * 0.12);
      g.setLineDash([T * 0.35, T * 0.2]);
      g.beginPath(); g.arc(fx, fy, R + T * 0.02, 0, 7); g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#d9d2c2';                       // trụ giữa
      g.beginPath(); g.arc(fx, fy, R * 0.22, 0, 7); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(fx, fy - R * 0.05, R * 0.1, 0, 7); g.fill();
    }

    // --- Nền sáng dưới nhà ---
    for (const t of [...C.towerLayout('blue'), ...C.towerLayout('red')]) {
      const r = C.TOWER_STATS[t.kind].radius + 0.7;
      g.fillStyle = COLORS.pathEdge;
      g.beginPath(); g.arc(t.x * T, t.y * T, (r + 0.15) * T, 0, Math.PI * 2); g.fill();
      g.fillStyle = COLORS.path;
      g.beginPath(); g.arc(t.x * T, t.y * T, r * T, 0, Math.PI * 2); g.fill();
    }

    // --- Cỏ, hoa trang trí ---
    const rand = rng(20261201);
    for (let i = 0; i < 260; i++) {
      const x = rand() * W, y = rand() * H;
      if (y > C.RIVER_Y0 - 0.4 && y < C.RIVER_Y1 + 0.4) continue;
      const tuft = rand() < 0.7;
      if (tuft) {
        g.strokeStyle = 'rgba(40,110,20,0.45)'; g.lineWidth = Math.max(1, T * 0.05);
        for (let k = -1; k <= 1; k++) {
          g.beginPath(); g.moveTo(x * T, y * T); g.lineTo((x + k * 0.12) * T, (y - 0.22) * T); g.stroke();
        }
      } else {
        g.fillStyle = COLORS.flowerColors[Math.floor(rand() * COLORS.flowerColors.length)];
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          g.beginPath(); g.arc((x + Math.cos(a) * 0.08) * T, (y + Math.sin(a) * 0.08) * T, T * 0.06, 0, 7); g.fill();
        }
        g.fillStyle = '#ffcf3a';
        g.beginPath(); g.arc(x * T, y * T, T * 0.045, 0, 7); g.fill();
      }
    }

    // --- Bụi cây 2 bên mép ---
    for (let y = 0.5; y < H; y += 0.9) {
      if (y > C.RIVER_Y0 - 0.3 && y < C.RIVER_Y1 + 0.3) continue;
      for (const x of [0.05, W - 0.05]) {
        g.fillStyle = COLORS.hedge;
        g.beginPath(); g.arc(x * T, y * T, T * 0.55, 0, 7); g.fill();
        g.fillStyle = COLORS.hedgeLight;
        g.beginPath(); g.arc((x + (x < 1 ? 0.1 : -0.1)) * T, (y - 0.15) * T, T * 0.3, 0, 7); g.fill();
      }
    }

    // --- Sông ---
    const y0 = C.RIVER_Y0 * T, y1 = C.RIVER_Y1 * T;
    g.fillStyle = COLORS.bank;
    g.fillRect(0, y0 - T * 0.25, cv.width, (y1 - y0) + T * 0.5);
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, COLORS.water1); grad.addColorStop(0.5, COLORS.water2); grad.addColorStop(1, COLORS.water1);
    g.fillStyle = grad;
    g.fillRect(0, y0, cv.width, y1 - y0);
    // Viền đá bờ sông
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let x = 0; x < W; x += 0.5) {
      g.beginPath(); g.ellipse((x + 0.25) * T, y0 - T * 0.05, T * 0.22, T * 0.1, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse((x + 0.25) * T, y1 + T * 0.05, T * 0.22, T * 0.1, 0, 0, 7); g.fill();
    }
    // Lá súng
    const lily = (x, y, r) => {
      g.fillStyle = '#4caf50';
      g.beginPath(); g.moveTo(x * T, y * T); g.arc(x * T, y * T, r * T, 0.35, Math.PI * 2 - 0.05); g.closePath(); g.fill();
      g.strokeStyle = '#2e7d32'; g.lineWidth = 1; g.stroke();
    };
    const ry = C.RIVER_Y0;
    lily(1.6, ry + 0.6, 0.38); lily(8.2, ry + 1.3, 0.45); lily(10.6, ry + 0.5, 0.3); lily(16.6, ry + 1.4, 0.36);

    // --- Cầu gỗ ---
    for (const b of C.BRIDGES) {
      const bx = (b.x - b.w / 2) * T, bw = b.w * T;
      const by = y0 - T * 0.55, bh = (y1 - y0) + T * 1.1;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(bx + T * 0.1, by + T * 0.15, bw, bh);
      g.fillStyle = COLORS.wood;
      g.fillRect(bx, by, bw, bh);
      const planks = 7;
      for (let i = 0; i < planks; i++) {
        const py = by + (bh / planks) * i;
        g.fillStyle = i % 2 ? COLORS.wood : COLORS.woodLight;
        g.fillRect(bx, py, bw, bh / planks - 2);
        g.fillStyle = COLORS.woodDark;
        g.fillRect(bx, py + bh / planks - 2, bw, 2);
      }
      // Lan can
      g.fillStyle = COLORS.rail;
      g.fillRect(bx - T * 0.12, by, T * 0.16, bh);
      g.fillRect(bx + bw - T * 0.04, by, T * 0.16, bh);
      for (const px of [bx - T * 0.16, bx + bw - T * 0.08]) for (const py of [by, by + bh - T * 0.24]) {
        g.fillStyle = COLORS.woodDark; g.fillRect(px, py, T * 0.24, T * 0.24);
      }
    }

    // --- Vạch giữa mỗi nửa sân (vùng thả quân, nhạt) ---
    g.setLineDash([T * 0.3, T * 0.3]);
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2;
    g.strokeRect(T * 0.6, T * 0.6, cv.width - T * 1.2, cv.height - T * 1.2);
    g.setLineDash([]);
    return cv;
  }

  // Vẽ map. flip=true khi người chơi đội Đỏ (xoay 180° để nhà mình luôn ở dưới)
  // Map được vẽ 1 lần ở độ phân giải cao rồi co giãn theo zoom (không vẽ lại khi zoom)
  const CACHE_T = 48;
  function draw(ctx, ox, oy, tile, flip, time) {
    if (!cache) { cache = build(CACHE_T); cacheTile = CACHE_T; }
    ctx.save();
    if (flip) {
      ctx.translate(ox + W * tile, oy + H * tile);
      ctx.rotate(Math.PI);
    } else ctx.translate(ox, oy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cache, 0, 0, W * tile, H * tile);
    if (!customImg) drawWater(ctx, tile, time);
    drawFountainFx(ctx, tile, time);
    ctx.restore();
  }

  // Tia nước + lấp lánh ở fountain
  function drawFountainFx(g, T, time) {
    for (const team of ['blue', 'red']) {
      const f = C.fountainOf(team), R = C.FOUNTAIN.radius * T;
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = Math.max(1, T * 0.05);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 0.5;
        const k = (time * 1.2 + i * 0.17) % 1;
        const rr = R * (0.25 + k * 0.5);
        g.globalAlpha = 1 - k;
        g.beginPath(); g.arc(f.x * T + Math.cos(a) * rr, f.y * T + Math.sin(a) * rr, T * 0.07, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  // Sóng nước lấp lánh động
  function drawWater(g, T, time) {
    const y0 = C.RIVER_Y0, y1 = C.RIVER_Y1;
    g.save();
    g.beginPath(); g.rect(0, y0 * T, W * T, (y1 - y0) * T); g.clip();
    g.strokeStyle = COLORS.waterLine; g.lineWidth = Math.max(1, T * 0.05); g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const lx = ((i * 2.7 + time * 0.6) % (W + 2)) - 1;
      const ly = y0 + 0.35 + ((i * 0.37) % 1.3);
      const len = 0.5 + (i % 3) * 0.2;
      g.beginPath();
      g.moveTo(lx * T, ly * T);
      g.quadraticCurveTo((lx + len / 2) * T, (ly - 0.08 + Math.sin(time * 2 + i) * 0.04) * T, (lx + len) * T, ly * T);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 8; i++) {
      const a = (Math.sin(time * 3 + i * 1.7) + 1) / 2;
      if (a < 0.7) continue;
      const sx = (i * 2.3 + 1) % W, sy = y0 + 0.4 + ((i * 0.53) % 1.2);
      g.globalAlpha = (a - 0.7) / 0.3;
      g.beginPath(); g.arc(sx * T, sy * T, T * 0.06, 0, 7); g.fill();
    }
    g.restore();
  }

  return { draw, invalidate: () => {}, rebuild: () => (cache = null), get usingImage() { return !!customImg; } };
})();
