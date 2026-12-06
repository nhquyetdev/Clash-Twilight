// ============================================================
// js/map.js — Vẽ map bằng code theo THEME (không cần ảnh)
//   MapRenderer.draw(ctx, map, ox, oy, tile, flip, time)   — map lấy từ MAPS.get(id) (shared/maps.js)
// Theme có sẵn: 'twilight' (đồng cỏ tươi kiểu PvZ), 'padoru' (giáng sinh: tuyết, thông, quà, đèn)
// Muốn dùng ảnh tự generate: đặt img/map/<id map>.png (vd. img/map/padoru.png), đội Xanh ở DƯỚI,
// đúng tỉ lệ MAP_W:MAP_H của map đó. Có ảnh thì game dùng ảnh thay cho map vẽ code.
// THÊM THEME: thêm 1 mục vào THEMES (màu) + nếu cần thêm hàm trang trí riêng (decor_<theme>).
// ============================================================
const MapRenderer = (() => {
  const THEMES = {
    twilight: {
      grassA: '#86cf45', grassB: '#7bc23c', grassEdgeA: '#6fb535', grassEdgeB: '#66aa2f',
      path: '#e9d49a', pathEdge: '#d4b878',
      bank: '#e6cf8f', water1: '#5fd0f5', water2: '#2fa6e3', waterLine: 'rgba(255,255,255,0.45)', bankStone: 'rgba(255,255,255,0.55)',
      wood: '#b9824c', woodDark: '#8d5c2f', woodLight: '#d19a5e', rail: '#7a4e25',
      outside: '#3f7a22',
    },
    padoru: {
      grassA: '#f4f9ff', grassB: '#e6eff9', grassEdgeA: '#dce8f4', grassEdgeB: '#d2e0ef',
      path: '#d7e2ee', pathEdge: '#b3c4d8',
      bank: '#ffffff', water1: '#6cc6ef', water2: '#2f86c9', waterLine: 'rgba(230,250,255,0.6)', bankStone: 'rgba(190,225,245,0.9)',
      wood: '#a8683a', woodDark: '#74411d', woodLight: '#c98652', rail: '#5e3416',
      outside: '#2a3d63',
    },
  };

  // Ảnh map tự làm (nếu có)
  const custom = {};
  fetch('/api/images').then((r) => r.json()).then((list) => {
    for (const id of MAPS.LIST) {
      const path = `img/map/${id}.png`, legacy = id === MAPS.DEFAULT && 'img/map/map.png';
      const src = list.includes(path) ? path : legacy && list.includes(legacy) ? legacy : null;
      if (!src) continue;
      const im = new Image();
      im.onload = () => { custom[id] = im; delete cache[id]; };
      im.src = src;
    }
  }).catch(() => {});

  // RNG cố định → map giống nhau mỗi lần vẽ
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

  const cache = {};
  const CACHE_T = 48; // vẽ 1 lần ở độ phân giải cao rồi co giãn theo zoom

  function build(M) {
    const W = M.MAP_W, H = M.MAP_H, T = CACHE_T;
    const P = THEMES[M.theme] || THEMES.twilight;
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * T); cv.height = Math.round(H * T);
    const g = cv.getContext('2d');
    if (custom[M.id]) { g.drawImage(custom[M.id], 0, 0, cv.width, cv.height); return cv; }

    // --- Nền ô cờ ---
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const edge = x === 0 || x === W - 1;
      const even = (x + y) % 2 === 0;
      g.fillStyle = edge ? (even ? P.grassEdgeA : P.grassEdgeB) : (even ? P.grassA : P.grassB);
      g.fillRect(x * T, y * T, T + 1, T + 1);
    }

    // --- Đường đi ---
    const lane = (x0, y0, x1, y1, w) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = P.pathEdge; g.lineWidth = (w + 0.25) * T;
      g.beginPath(); g.moveTo(x0 * T, y0 * T); g.lineTo(x1 * T, y1 * T); g.stroke();
      g.strokeStyle = P.path; g.lineWidth = w * T;
      g.beginPath(); g.moveTo(x0 * T, y0 * T); g.lineTo(x1 * T, y1 * T); g.stroke();
    };
    for (const team of ['blue', 'red']) {
      const ts = M.towerLayout(team);
      const king = ts.find((t) => t.kind === 'king');
      for (const p of ts.filter((t) => t.kind === 'princess')) {
        lane(p.x, p.y, p.x, team === 'blue' ? M.RIVER_Y1 : M.RIVER_Y0, 1.3);
        lane(king.x, king.y, p.x, p.y, 1.0);
      }
      const f = M.fountainOf(team);
      // đường từ fountain: tới nhà chính nếu fountain ở giữa, tới nhà phụ gần nhất nếu ở góc
      const near = ts.reduce((a, b) => (Math.hypot(b.x - f.x, b.y - f.y) < Math.hypot(a.x - f.x, a.y - f.y) ? b : a));
      lane(f.x, f.y, near.x, near.y, 1.1);
    }

    // --- Nền dưới nhà ---
    for (const t of [...M.towerLayout('blue'), ...M.towerLayout('red')]) {
      const r = M.TOWER_STATS[t.kind].radius + 0.7;
      g.fillStyle = P.pathEdge; g.beginPath(); g.arc(t.x * T, t.y * T, (r + 0.15) * T, 0, 7); g.fill();
      g.fillStyle = P.path; g.beginPath(); g.arc(t.x * T, t.y * T, r * T, 0, 7); g.fill();
    }

    // --- Trang trí theo theme ---
    (M.theme === 'padoru' ? decorPadoru : decorTwilight)(g, M, T, P);

    // --- Fountain ---
    for (const team of ['blue', 'red']) drawFountain(g, M, T, P, team);

    // --- Sông ---
    const y0 = M.RIVER_Y0 * T, y1 = M.RIVER_Y1 * T;
    g.fillStyle = P.bank;
    g.fillRect(0, y0 - T * 0.25, cv.width, (y1 - y0) + T * 0.5);
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, P.water1); grad.addColorStop(0.5, P.water2); grad.addColorStop(1, P.water1);
    g.fillStyle = grad;
    g.fillRect(0, y0, cv.width, y1 - y0);
    g.fillStyle = P.bankStone;
    for (let x = 0; x < W; x += 0.5) {
      g.beginPath(); g.ellipse((x + 0.25) * T, y0 - T * 0.05, T * 0.22, T * 0.1, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse((x + 0.25) * T, y1 + T * 0.05, T * 0.22, T * 0.1, 0, 0, 7); g.fill();
    }
    if (M.theme === 'padoru') riverPadoru(g, M, T); else riverTwilight(g, M, T);

    // --- Cầu gỗ ---
    for (const b of M.BRIDGES) {
      const bx = (b.x - b.w / 2) * T, bw = b.w * T;
      const by = y0 - T * 0.55, bh = (y1 - y0) + T * 1.1;
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(bx + T * 0.1, by + T * 0.15, bw, bh);
      const planks = 7;
      for (let i = 0; i < planks; i++) {
        const py = by + (bh / planks) * i;
        g.fillStyle = i % 2 ? P.wood : P.woodLight; g.fillRect(bx, py, bw, bh / planks - 2);
        g.fillStyle = P.woodDark; g.fillRect(bx, py + bh / planks - 2, bw, 2);
      }
      g.fillStyle = P.rail;
      g.fillRect(bx - T * 0.12, by, T * 0.16, bh);
      g.fillRect(bx + bw - T * 0.04, by, T * 0.16, bh);
      for (const px of [bx - T * 0.16, bx + bw - T * 0.08]) for (const py of [by, by + bh - T * 0.24]) {
        g.fillStyle = P.woodDark; g.fillRect(px, py, T * 0.24, T * 0.24);
      }
      if (M.theme === 'padoru') { // tuyết phủ lan can
        g.fillStyle = '#ffffff';
        g.fillRect(bx - T * 0.16, by - T * 0.06, T * 0.24, bh * 0.98);
        g.fillRect(bx + bw - T * 0.08, by - T * 0.06, T * 0.24, bh * 0.98);
      }
    }

    // --- Viền vùng sân ---
    g.setLineDash([T * 0.3, T * 0.3]);
    g.strokeStyle = M.theme === 'padoru' ? 'rgba(120,160,210,0.35)' : 'rgba(255,255,255,0.25)'; g.lineWidth = 2;
    g.strokeRect(T * 0.6, T * 0.6, cv.width - T * 1.2, cv.height - T * 1.2);
    g.setLineDash([]);
    return cv;
  }

  // ======== Trang trí: đồng cỏ ========
  function decorTwilight(g, M, T) {
    const W = M.MAP_W, H = M.MAP_H, rand = rng(20261201);
    for (let i = 0; i < 260 * (H / 40); i++) {
      const x = rand() * W, y = rand() * H;
      if (y > M.RIVER_Y0 - 0.4 && y < M.RIVER_Y1 + 0.4) continue;
      if (rand() < 0.7) {
        g.strokeStyle = 'rgba(40,110,20,0.45)'; g.lineWidth = Math.max(1, T * 0.05);
        for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x * T, y * T); g.lineTo((x + k * 0.12) * T, (y - 0.22) * T); g.stroke(); }
      } else {
        g.fillStyle = ['#ffffff', '#ffe14d', '#ff7aa8', '#ff9f43'][Math.floor(rand() * 4)];
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc((x + Math.cos(a) * 0.08) * T, (y + Math.sin(a) * 0.08) * T, T * 0.06, 0, 7); g.fill(); }
        g.fillStyle = '#ffcf3a'; g.beginPath(); g.arc(x * T, y * T, T * 0.045, 0, 7); g.fill();
      }
    }
    for (let y = 0.5; y < H; y += 0.9) {
      if (y > M.RIVER_Y0 - 0.3 && y < M.RIVER_Y1 + 0.3) continue;
      for (const x of [0.05, W - 0.05]) {
        g.fillStyle = '#3f8f2a'; g.beginPath(); g.arc(x * T, y * T, T * 0.55, 0, 7); g.fill();
        g.fillStyle = '#55a83a'; g.beginPath(); g.arc((x + (x < 1 ? 0.1 : -0.1)) * T, (y - 0.15) * T, T * 0.3, 0, 7); g.fill();
      }
    }
  }
  function riverTwilight(g, M, T) {
    const lily = (x, y, r) => {
      g.fillStyle = '#4caf50';
      g.beginPath(); g.moveTo(x * T, y * T); g.arc(x * T, y * T, r * T, 0.35, Math.PI * 2 - 0.05); g.closePath(); g.fill();
      g.strokeStyle = '#2e7d32'; g.lineWidth = 1; g.stroke();
    };
    const ry = M.RIVER_Y0;
    lily(1.6, ry + 0.6, 0.38); lily(8.2, ry + 1.3, 0.45); lily(10.6, ry + 0.5, 0.3); lily(16.6, ry + 1.4, 0.36);
  }

  // ======== Trang trí: giáng sinh (Padoru) ========
  function pine(g, x, y, s, T) {
    g.fillStyle = 'rgba(40,60,100,0.18)';
    g.beginPath(); g.ellipse(x * T, (y + 0.15) * T, s * 0.55 * T, s * 0.18 * T, 0, 0, 7); g.fill();
    g.fillStyle = '#6b3f1f'; g.fillRect((x - 0.07 * s) * T, (y - 0.25 * s) * T, 0.14 * s * T, 0.35 * s * T);
    const layers = [[0.95, 0.55], [0.75, 0.42], [0.55, 0.3]];
    layers.forEach(([yy, w], i) => {
      const top = y - yy * s - 0.35 * s, base = y - (yy - 0.42) * s;
      g.fillStyle = i % 2 ? '#2f7a45' : '#26683a';
      g.beginPath(); g.moveTo(x * T, top * T); g.lineTo((x - w * s) * T, base * T); g.lineTo((x + w * s) * T, base * T); g.closePath(); g.fill();
      g.fillStyle = '#ffffff'; // tuyết trên cành
      g.beginPath(); g.moveTo(x * T, top * T); g.lineTo((x - w * s * 0.45) * T, (top + (base - top) * 0.45) * T);
      g.lineTo((x + w * s * 0.45) * T, (top + (base - top) * 0.45) * T); g.closePath(); g.fill();
    });
  }
  function present(g, x, y, s, T, col, rib) {
    g.fillStyle = 'rgba(40,60,100,0.2)'; g.fillRect((x - s * 0.45) * T, (y + s * 0.05) * T, s * 0.95 * T, s * 0.15 * T);
    g.fillStyle = col; g.fillRect((x - s / 2) * T, (y - s) * T, s * T, s * T);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect((x - s / 2) * T, (y - s) * T, s * 0.3 * T, s * T);
    g.fillStyle = rib; g.fillRect((x - s * 0.08) * T, (y - s) * T, s * 0.16 * T, s * T); g.fillRect((x - s / 2) * T, (y - s * 0.58) * T, s * T, s * 0.16 * T);
    g.beginPath(); g.ellipse((x - s * 0.15) * T, (y - s - s * 0.08) * T, s * 0.16 * T, s * 0.1 * T, -0.5, 0, 7); g.fill();
    g.beginPath(); g.ellipse((x + s * 0.15) * T, (y - s - s * 0.08) * T, s * 0.16 * T, s * 0.1 * T, 0.5, 0, 7); g.fill();
  }
  function candyCane(g, x, y, s, T) {
    g.lineCap = 'round'; g.lineWidth = s * 0.22 * T;
    const path = () => { g.beginPath(); g.moveTo(x * T, y * T); g.lineTo(x * T, (y - s * 0.8) * T); g.arc((x + s * 0.2) * T, (y - s * 0.8) * T, s * 0.2 * T, Math.PI, 0); };
    g.strokeStyle = '#ffffff'; path(); g.stroke();
    g.strokeStyle = '#e8343c'; g.setLineDash([s * 0.12 * T, s * 0.12 * T]); path(); g.stroke(); g.setLineDash([]);
  }
  function snowman(g, x, y, s, T) {
    g.fillStyle = 'rgba(40,60,100,0.18)'; g.beginPath(); g.ellipse(x * T, (y + 0.05) * T, s * 0.45 * T, s * 0.14 * T, 0, 0, 7); g.fill();
    g.fillStyle = '#ffffff'; g.strokeStyle = '#b8cbe0'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(x * T, (y - s * 0.3) * T, s * 0.32 * T, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.arc(x * T, (y - s * 0.78) * T, s * 0.22 * T, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.moveTo((x + 0.02 * s) * T, (y - 0.78 * s) * T); g.lineTo((x + 0.25 * s) * T, (y - 0.75 * s) * T); g.lineTo((x + 0.02 * s) * T, (y - 0.72 * s) * T); g.fill();
    g.fillStyle = '#e8343c'; g.fillRect((x - 0.22 * s) * T, (y - 0.6 * s) * T, 0.44 * s * T, 0.07 * s * T);
    g.fillStyle = '#2d2b3c'; g.fillRect((x - 0.17 * s) * T, (y - 1.12 * s) * T, 0.34 * s * T, 0.2 * s * T); g.fillRect((x - 0.25 * s) * T, (y - 0.94 * s) * T, 0.5 * s * T, 0.05 * s * T);
  }
  function decorPadoru(g, M, T) {
    const W = M.MAP_W, H = M.MAP_H, rand = rng(1225);
    // tuyết lấp lánh + vết chân
    for (let i = 0; i < 300 * (H / 32); i++) {
      const x = rand() * W, y = rand() * H;
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.9)' : 'rgba(160,190,225,0.35)';
      g.beginPath(); g.arc(x * T, y * T, T * (0.03 + rand() * 0.05), 0, 7); g.fill();
    }
    // hàng thông 2 bên mép
    for (let y = 0.9; y < H; y += 1.25) {
      if (y > M.RIVER_Y0 - 0.6 && y < M.RIVER_Y1 + 0.9) continue;
      pine(g, 0.15, y, 1.0 + (Math.floor(y) % 3) * 0.12, T);
      pine(g, W - 0.15, y + 0.5, 1.0 + (Math.floor(y + 1) % 3) * 0.12, T);
    }
    // đồ trang trí ở các khoảng trống (theo góc nhìn đội Xanh, tự lật cho đội Đỏ)
    const spots = [
      ['present', 7.2, M.RIVER_Y1 + 1.4, '#e8343c', '#ffd23f'], ['present', 10.8, M.RIVER_Y1 + 2.2, '#2f9e55', '#ffffff'],
      ['present', 8.1, M.RIVER_Y1 + 2.6, '#3d6fe0', '#ffd23f'], ['cane', 6.3, M.RIVER_Y1 + 2.8], ['cane', 11.7, M.RIVER_Y1 + 1.3],
      ['snowman', 16.2, M.MAP_H - 2.0], ['present', 12.6, M.MAP_H - 1.3, '#9b4ad6', '#ffffff'], ['cane', 5.6, M.MAP_H - 1.0],
      ['present', 14.9, M.RIVER_Y1 + 5.0, '#e8343c', '#ffffff'], ['cane', 2.2, M.RIVER_Y1 + 5.5],
    ];
    for (const team of ['blue', 'red']) for (const sp of spots) {
      const p = team === 'blue' ? { x: sp[1], y: sp[2] } : M.mirror(sp[1], sp[2]);
      if (sp[0] === 'present') present(g, p.x, p.y, 0.55, T, sp[3], sp[4]);
      else if (sp[0] === 'cane') candyCane(g, p.x, p.y, 0.8, T);
      else snowman(g, p.x, p.y, 1.0, T);
    }
  }
  function riverPadoru(g, M, T) {
    const ry = M.RIVER_Y0, rand = rng(77);
    // tảng băng trôi
    for (const [x, dy, w] of [[1.4, 0.6, 0.9], [7.6, 1.2, 1.2], [10.9, 0.5, 0.7], [16.4, 1.3, 0.9], [12.6, 1.4, 0.5]]) {
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.beginPath();
      const cx = x * T, cy = (ry + dy) * T;
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2, r = w * T * (0.4 + rand() * 0.25);
        k ? g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.55) : g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.55);
      }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(150,200,235,0.9)'; g.lineWidth = 1.5; g.stroke();
    }
    // nhũ băng dưới bờ trên
    g.fillStyle = 'rgba(220,245,255,0.95)';
    for (let x = 0.2; x < M.MAP_W; x += 0.45) {
      const len = 0.12 + ((x * 7) % 3) * 0.06;
      g.beginPath(); g.moveTo((x - 0.08) * T, ry * T); g.lineTo((x + 0.08) * T, ry * T); g.lineTo(x * T, (ry + len) * T); g.fill();
    }
  }

  // ======== Fountain ========
  function drawFountain(g, M, T, P, team) {
    const f = M.fountainOf(team), R = M.FOUNTAIN.radius * T, fx = f.x * T, fy = f.y * T;
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.arc(fx + T * 0.08, fy + T * 0.12, R + T * 0.15, 0, 7); g.fill();
    g.fillStyle = M.theme === 'padoru' ? '#c9d6e6' : '#cfc8b8'; g.beginPath(); g.arc(fx, fy, R + T * 0.1, 0, 7); g.fill();
    g.fillStyle = M.theme === 'padoru' ? '#ffffff' : '#e9e3d4'; g.beginPath(); g.arc(fx, fy, R - T * 0.05, 0, 7); g.fill();
    const wg = g.createRadialGradient(fx, fy, R * 0.1, fx, fy, R * 0.8);
    if (M.theme === 'padoru') { wg.addColorStop(0, '#fff3d6'); wg.addColorStop(1, '#7fd3f0'); } // suối nước nóng
    else { wg.addColorStop(0, '#bff3ff'); wg.addColorStop(1, '#3fb6ea'); }
    g.fillStyle = wg; g.beginPath(); g.arc(fx, fy, R * 0.8, 0, 7); g.fill();
    g.strokeStyle = team === 'blue' ? '#3d8bff' : '#ff4d4d'; g.lineWidth = Math.max(2, T * 0.12);
    g.setLineDash([T * 0.35, T * 0.2]); g.beginPath(); g.arc(fx, fy, R + T * 0.02, 0, 7); g.stroke(); g.setLineDash([]);
    if (M.theme === 'padoru') {
      pine(g, f.x, f.y + 0.45, 0.85, T); // cây thông Noel giữa fountain
      g.fillStyle = '#ffd23f';
      g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = (k % 2 ? 0.07 : 0.16) * T; g.lineTo(fx + Math.cos(a) * r, (fy - 0.55 * T) + Math.sin(a) * r); } g.fill();
    } else {
      g.fillStyle = '#d9d2c2'; g.beginPath(); g.arc(fx, fy, R * 0.22, 0, 7); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(fx, fy - R * 0.05, R * 0.1, 0, 7); g.fill();
    }
  }

  // ======== Vẽ mỗi khung hình ========
  // flip=true khi người chơi đội Đỏ (xoay 180° để nhà mình luôn ở dưới)
  function draw(ctx, M, ox, oy, tile, flip, time) {
    if (!cache[M.id]) cache[M.id] = build(M);
    const W = M.MAP_W, H = M.MAP_H;
    ctx.save();
    if (flip) { ctx.translate(ox + W * tile, oy + H * tile); ctx.rotate(Math.PI); }
    else ctx.translate(ox, oy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cache[M.id], 0, 0, W * tile, H * tile);
    if (!custom[M.id]) drawWater(ctx, M, tile, time);
    drawFountainFx(ctx, M, tile, time);
    if (M.theme === 'padoru') drawLights(ctx, M, tile, time);
    ctx.restore();
    if (M.theme === 'padoru') drawSnowfall(ctx, ox, oy, W * tile, H * tile, tile, time);
  }

  // Đèn nháy trên lan can cầu (giáng sinh)
  function drawLights(g, M, T, time) {
    const cols = ['#ff4d4d', '#ffd23f', '#4cd964', '#5fd0f5'];
    const y0 = M.RIVER_Y0 - 0.5, y1 = M.RIVER_Y1 + 0.5;
    let i = 0;
    for (const b of M.BRIDGES) for (const x of [b.x - b.w / 2 - 0.05, b.x + b.w / 2 + 0.05]) {
      for (let y = y0; y <= y1; y += 0.42, i++) {
        const on = Math.sin(time * 4 + i * 1.3) > -0.2;
        g.globalAlpha = on ? 1 : 0.35;
        g.fillStyle = cols[i % 4];
        g.beginPath(); g.arc(x * T, y * T, T * 0.09, 0, 7); g.fill();
        if (on) { g.globalAlpha = 0.3; g.beginPath(); g.arc(x * T, y * T, T * 0.2, 0, 7); g.fill(); }
      }
    }
    g.globalAlpha = 1;
  }

  // Tuyết rơi (toạ độ màn hình, không xoay theo đội)
  function drawSnowfall(g, ox, oy, w, h, T, time) {
    g.save();
    g.beginPath(); g.rect(ox, oy, w, h); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    const n = 70;
    for (let i = 0; i < n; i++) {
      const sp = 0.6 + (i % 5) * 0.12;
      const x = ox + ((i * 97.3 + Math.sin(time * 0.8 + i) * 18 + time * 8) % w + w) % w;
      const y = oy + ((i * 53.7 + time * T * sp * 1.2) % h);
      g.beginPath(); g.arc(x, y, Math.max(1, T * (0.04 + (i % 3) * 0.02)), 0, 7); g.fill();
    }
    g.restore();
  }

  function drawFountainFx(g, M, T, time) {
    for (const team of ['blue', 'red']) {
      const f = M.fountainOf(team), R = M.FOUNTAIN.radius * T;
      g.strokeStyle = M.theme === 'padoru' ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.75)'; g.lineWidth = Math.max(1, T * 0.05);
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

  function drawWater(g, M, T, time) {
    const y0 = M.RIVER_Y0, y1 = M.RIVER_Y1, W = M.MAP_W;
    const P = THEMES[M.theme] || THEMES.twilight;
    g.save();
    g.beginPath(); g.rect(0, y0 * T, W * T, (y1 - y0) * T); g.clip();
    g.strokeStyle = P.waterLine; g.lineWidth = Math.max(1, T * 0.05); g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const lx = ((i * 2.7 + time * 0.6) % (W + 2)) - 1;
      const ly = y0 + 0.35 + ((i * 0.37) % 1.3);
      const len = 0.5 + (i % 3) * 0.2;
      g.beginPath(); g.moveTo(lx * T, ly * T);
      g.quadraticCurveTo((lx + len / 2) * T, (ly - 0.08 + Math.sin(time * 2 + i) * 0.04) * T, (lx + len) * T, ly * T);
      g.stroke();
    }
    g.restore();
  }

  const outside = (M) => (THEMES[M.theme] || THEMES.twilight).outside;
  return { draw, outside, rebuild: (id) => (id ? delete cache[id] : Object.keys(cache).forEach((k) => delete cache[k])) };
})();
