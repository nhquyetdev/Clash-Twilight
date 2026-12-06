// ============================================================
// js/render.js — Vẽ vùng phép, hiệu ứng, trạng thái, vùng thả quân, ô ngắm
// view = { g, T, dpr, clock, myTeam, toScreen(x,y), flip }
// ============================================================
const Render = (() => {
  const C = GAME_CONFIG;
  const { UNITS, CARDS, canDeployAt } = CARDS_DATA;

  // ---------- Vùng (frost / fire / ember) ----------
  const ZONE_STYLE = {
    frost: { fill: 'rgba(150,225,255,0.28)', stroke: 'rgba(220,250,255,0.9)', icon: '❄' },
    fire: { fill: 'rgba(255,120,40,0.25)', stroke: 'rgba(255,190,80,0.9)', icon: '☄' },
    ember: { fill: 'rgba(255,70,30,0.30)', stroke: 'rgba(255,140,40,0.95)', icon: '🔥' },
  };
  function zones(v, list) {
    const { g, T, clock } = v;
    for (const [kind, team, x, y, r] of list) {
      const st = ZONE_STYLE[kind]; if (!st) continue;
      const p = v.toScreen(x, y);
      const pulse = 1 + Math.sin(clock * 6) * 0.03;
      g.fillStyle = st.fill;
      g.beginPath(); g.arc(p.x, p.y, r * T * pulse, 0, 7); g.fill();
      g.setLineDash([T * 0.25, T * 0.18]);
      g.strokeStyle = st.stroke; g.lineWidth = Math.max(2, T * 0.07);
      g.beginPath(); g.arc(p.x, p.y, r * T, clock * 0.8, clock * 0.8 + 7); g.stroke();
      g.setLineDash([]);
      g.font = `${Math.round(T * 0.45)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 5; i++) {
        const a = clock * (kind === 'frost' ? 0.6 : 1.4) + (i / 5) * Math.PI * 2;
        const rr = r * T * (0.35 + 0.3 * ((i * 37) % 10) / 10);
        g.globalAlpha = 0.75;
        g.fillText(st.icon, p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr - (kind === 'fire' ? ((clock * 60 + i * 20) % (T)) : 0));
      }
      g.globalAlpha = 1;
      // viền màu đội
      g.strokeStyle = team === v.myTeam ? 'rgba(76,217,100,0.7)' : 'rgba(255,77,77,0.7)';
      g.lineWidth = Math.max(1, T * 0.04);
      g.beginPath(); g.arc(p.x, p.y, r * T + T * 0.08, 0, 7); g.stroke();
    }
  }

  // ---------- Biểu tượng trạng thái trên đầu ----------
  function status(v, x, y, flags) {
    const { g, T } = v;
    const icons = [];
    if (flags & 1) icons.push(['st_stun', '💫']);
    if (flags & 2) icons.push(['st_slow', '🐌']);
    if (flags & 16) icons.push(['st_fear', '😱']);
    if (flags & 64) icons.push(['st_disabled', '⛔']);
    if (flags & 32) { // khiên
      g.strokeStyle = 'rgba(160,220,255,0.9)'; g.lineWidth = Math.max(2, T * 0.06);
      g.fillStyle = 'rgba(160,220,255,0.18)';
      g.beginPath(); g.arc(x, y - T * 0.3, T * 0.75, 0, 7); g.fill(); g.stroke();
    }
    if (!icons.length) return;
    g.font = `${Math.round(T * 0.38)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sz = T * 0.42;
    icons.forEach(([name, emo], i) => {
      const cx = x + (i - (icons.length - 1) / 2) * T * 0.46;
      icon(g, name, emo, cx, y, sz);
    });
  }

  // Vẽ icon pixel (img/icons) lên canvas; chưa có ảnh thì vẽ emoji
  function icon(g, name, emoji, cx, cy, size) {
    const im = Art.image(name);
    if (im) {
      const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
      g.drawImage(im, cx - size / 2, cy - size / 2, size, size);
      g.imageSmoothingEnabled = sm;
    } else {
      g.font = `${Math.round(size * 0.9)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(emoji, cx, cy);
    }
  }

  // ---------- Hiệu ứng tạm ----------
  let fx = [];
  const PROJ = { arrow: '#6b4421', bolt: '#b26bff', fire: '#ff7a1a', frost: '#7fe3ff' };

  function addHit(from, to, p) { fx.push({ type: p === 'melee' ? 'slash' : 'proj', p, from, to, t: 0, life: p === 'melee' ? 0.2 : 0.28 }); }
  function addRing(x, y, r, color, life = 0.5) { fx.push({ type: 'ring', x, y, r, color, t: 0, life }); }
  function addTrail(from, to, color) { fx.push({ type: 'trail', from, to, color, t: 0, life: 0.35 }); }
  function addText(x, y, text, color) { fx.push({ type: 'text', x, y, text, color, t: 0, life: 1.1 }); }
  function addPuff(x, y, color) { fx.push({ type: 'puff', x, y, color, t: 0, life: 0.45 }); }

  function effects(v, dt) {
    const { g, T } = v;
    fx = fx.filter((f) => (f.t += dt) < f.life);
    for (const f of fx) {
      const k = f.t / f.life;
      if (f.type === 'proj') {
        const a = v.toScreen(f.from.x, f.from.y), b = v.toScreen(f.to.x, f.to.y);
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * T * (f.p === 'arrow' ? 0.6 : 0.2);
        g.fillStyle = PROJ[f.p] || '#333';
        g.beginPath(); g.arc(x, y, T * (f.p === 'arrow' ? 0.08 : 0.14), 0, 7); g.fill();
        if (f.p !== 'arrow') { g.globalAlpha = 0.35; g.beginPath(); g.arc(x, y, T * 0.24, 0, 7); g.fill(); g.globalAlpha = 1; }
      } else if (f.type === 'slash') {
        const b = v.toScreen(f.to.x, f.to.y);
        g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = T * 0.09;
        g.beginPath(); g.arc(b.x, b.y, T * 0.35, -1 + k * 2, 0.4 + k * 2); g.stroke();
      } else if (f.type === 'ring') {
        const p = v.toScreen(f.x, f.y);
        g.strokeStyle = f.color; g.globalAlpha = 1 - k; g.lineWidth = T * 0.15 * (1 - k) + 1;
        g.beginPath(); g.arc(p.x, p.y, f.r * T * (0.4 + 0.6 * k), 0, 7); g.stroke();
        g.globalAlpha = 1;
      } else if (f.type === 'trail') {
        const a = v.toScreen(f.from.x, f.from.y), b = v.toScreen(f.to.x, f.to.y);
        g.strokeStyle = f.color; g.globalAlpha = 1 - k; g.lineWidth = T * 0.5 * (1 - k); g.lineCap = 'round';
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        g.globalAlpha = 1;
      } else if (f.type === 'text') {
        const p = v.toScreen(f.x, f.y);
        g.globalAlpha = 1 - k;
        g.font = `bold ${Math.round(T * 0.45)}px sans-serif`; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = '#000'; g.strokeText(f.text, p.x, p.y - k * T);
        g.fillStyle = f.color; g.fillText(f.text, p.x, p.y - k * T);
        g.globalAlpha = 1;
      } else if (f.type === 'puff') {
        const p = v.toScreen(f.x, f.y);
        g.fillStyle = f.color; g.globalAlpha = 0.5 * (1 - k);
        g.beginPath(); g.arc(p.x, p.y, T * (0.3 + k * 0.8), 0, 7); g.fill();
        g.globalAlpha = 1;
      }
    }
  }

  // ---------- Vùng thả quân (tô đỏ chỗ không được thả) ----------
  function deployOverlay(v, team, card, pocket, blockers) {
    const { g, T } = v, M = v.map || C;
    g.fillStyle = 'rgba(255,40,40,0.22)';
    for (let y = 0; y < M.MAP_H; y++) for (let x = 0; x < M.MAP_W; x++) {
      if (canDeployAt(M, team, card, x + 0.5, y + 0.5, pocket, blockers)) continue;
      const p = v.toScreen(x + (v.flip ? 1 : 0), y + (v.flip ? 1 : 0));
      g.fillRect(p.x, p.y, T + 0.5, T + 0.5);
    }
  }

  // Bóng mờ khi ngắm (thẻ hoặc skill)
  function aimPreview(v, x, y, r, ok, icon, iconName) {
    const { g, T } = v;
    const p = v.toScreen(x, y);
    g.fillStyle = ok ? 'rgba(255,255,255,0.25)' : 'rgba(255,60,60,0.3)';
    g.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,60,60,0.9)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(p.x, p.y, Math.max(0.5, r) * T, 0, 7); g.fill(); g.stroke();
    if (icon) {
      g.globalAlpha = 0.85;
      if (iconName && Art.image(iconName)) Render.icon(g, iconName, icon, p.x, p.y, T * 0.9);
      else { g.font = `${Math.round(T * 0.8)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icon, p.x, p.y); }
      g.globalAlpha = 1;
    }
  }

  function rangeCircle(v, x, y, r, color) {
    const { g, T } = v;
    const p = v.toScreen(x, y);
    g.setLineDash([T * 0.2, T * 0.2]);
    g.strokeStyle = color; g.lineWidth = 2;
    g.beginPath(); g.arc(p.x, p.y, r * T, 0, 7); g.stroke();
    g.setLineDash([]);
  }

  return { icon, zones, status, effects, addHit, addRing, addTrail, addText, addPuff, deployOverlay, aimPreview, rangeCircle };
})();
