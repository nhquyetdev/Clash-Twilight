// ============================================================
// js/game.js — Màn chơi: nhận snapshot từ server, vẽ, gửi input
// Người đội Đỏ thấy map xoay 180° → nhà mình luôn ở dưới.
// ============================================================
const Game = (() => {
  const C = GAME_CONFIG;
  const $ = (s) => document.querySelector(s);
  const canvas = $('#game-canvas');
  const ctx = canvas.getContext('2d');

  let running = false;
  let mySlot = null, myTeam = 'blue', myRole = 'cmd', flip = false;
  let T = 20, ox = 0, oy = 0, dpr = 1;
  let snap = null;
  let towers = {};    // uid → { ...layout, hp, maxHp, active }
  let heroes = {};    // team → hiển thị (đã làm mượt)
  let effects = [];   // hiệu ứng tạm (mũi tên, chém, chữ bay)
  let clickMarker = null;
  let lastFrame = 0;
  let clock = 0;

  // ---------------- Khởi động / dừng ----------------
  function start(info) {
    mySlot = info.you;
    myTeam = C.teamOfSlot(mySlot) || 'blue';
    myRole = C.roleOfSlot(mySlot) || 'cmd';
    flip = myTeam === 'red';
    towers = {};
    for (const t of [...C.towerLayout('blue'), ...C.towerLayout('red')]) {
      const hp = C.TOWER_STATS[t.kind].hp;
      towers[t.uid] = { ...t, hp, maxHp: hp, active: t.kind !== 'king' };
    }
    heroes = {};
    effects = [];
    snap = null;
    $('#hud-role').textContent = I18N.t(myRole === 'hero' ? 'role_banner_hero' : 'role_banner_cmd', { team: I18N.t('team_' + myTeam) });
    $('#hud-role').className = 'team-' + myTeam;
    $('#hud-bottom').style.display = myRole === 'cmd' ? '' : 'none';
    $('#card-hand').textContent = I18N.t('cards_soon');
    running = true;
    resize();
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  function stop() { running = false; }

  // ---------------- Dữ liệu từ server ----------------
  function onSnap(s) {
    snap = s;
    for (const [uid, hp, active] of s.towers) {
      const t = towers[uid];
      if (t) { t.hp = hp; t.active = !!active; }
    }
    for (const team of ['blue', 'red']) {
      const h = s.heroes[team];
      const d = heroes[team];
      if (!d || !h.alive || !d.alive) heroes[team] = { ...h, dx: h.x, dy: h.y };
      else Object.assign(d, h);
    }
  }

  function onEvent(ev) {
    if (ev.e === 'hit') {
      const from = posOf(ev.from), to = posOf(ev.to);
      if (from && to) effects.push({ type: ev.kind, from, to, t: 0, life: ev.kind === 'arrow' ? 0.25 : 0.2 });
    } else if (ev.e === 'levelup' && ev.team === myTeam && (ev.level % 5 === 0 || ev.level === C.HERO_MAX_LEVEL)) {
      banner(I18N.t('level_up', { lv: ev.level }));
    } else if (ev.e === 'tower_down') {
      banner(I18N.t(ev.team === myTeam ? 'tower_down_mine' : 'tower_down_enemy'));
    } else if (ev.e === 'hero_down' && ev.team === myTeam && myRole === 'hero') {
      banner(I18N.t('hero_down_me', { n: Math.ceil(ev.respawnIn) }));
    } else if (ev.e === 'hero_ai' && ev.team === myTeam) {
      banner(I18N.t('hero_ai_now'));
    }
  }

  function posOf(id) {
    if (towers[id]) return { x: towers[id].x, y: towers[id].y - 0.8 };
    if (id && id.startsWith('hero_')) { const h = heroes[id.slice(5)]; return h ? { x: h.dx, y: h.dy - 0.3 } : null; }
    return null;
  }

  // ---------------- Toạ độ ----------------
  function toScreen(x, y) {
    if (flip) { x = C.MAP_W - x; y = C.MAP_H - y; }
    return { x: ox + x * T, y: oy + y * T };
  }
  function toWorld(sx, sy) {
    let x = (sx - ox) / T, y = (sy - oy) / T;
    if (flip) { x = C.MAP_W - x; y = C.MAP_H - y; }
    return { x, y };
  }

  function resize() {
    const wrap = $('#game-wrap');
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    // chừa chỗ cho HUD trên (giờ, vai trò) và dưới (elixir, thẻ)
    const top = 84 * dpr, bot = (myRole === 'cmd' ? 70 : 10) * dpr;
    T = Math.floor(Math.min(canvas.width / C.MAP_W, (canvas.height - top - bot) / C.MAP_H));
    ox = Math.floor((canvas.width - C.MAP_W * T) / 2);
    oy = Math.floor(top + (canvas.height - top - bot - C.MAP_H * T) / 2);
    MapRenderer.invalidate();
  }
  window.addEventListener('resize', () => running && resize());

  // ---------------- Input ----------------
  canvas.addEventListener('pointerdown', (e) => {
    if (!running) return;
    const rect = canvas.getBoundingClientRect();
    const w = toWorld((e.clientX - rect.left) * dpr, (e.clientY - rect.top) * dpr);
    if (w.x < 0 || w.y < 0 || w.x > C.MAP_W || w.y > C.MAP_H) return;
    if (myRole === 'hero') {
      Net.send('input', { kind: 'hero_move', x: +w.x.toFixed(2), y: +w.y.toFixed(2) });
      clickMarker = { x: w.x, y: w.y, t: 0 };
    }
    // TODO (lệnh sau): myRole === 'cmd' → chọn thẻ + thả quân (Net.send('input',{kind:'deploy',...}))
  });

  // ---------------- Vẽ ----------------
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    clock += dt;

    // làm mượt vị trí hero
    for (const h of Object.values(heroes)) {
      const k = Math.min(1, dt * 12);
      h.dx += (h.x - h.dx) * k; h.dy += (h.y - h.dy) * k;
    }

    ctx.fillStyle = '#4f8f2a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    MapRenderer.draw(ctx, ox, oy, T, flip, clock);

    // Danh sách vật thể, sắp theo y màn hình để vẽ trước/sau đúng
    const list = [];
    for (const t of Object.values(towers)) list.push({ kind: 'tower', o: t, sy: toScreen(t.x, t.y).y });
    for (const [team, h] of Object.entries(heroes)) if (h.alive) list.push({ kind: 'hero', team, o: h, sy: toScreen(h.dx, h.dy).y });
    list.sort((a, b) => a.sy - b.sy);

    if (clickMarker) {
      clickMarker.t += dt;
      const p = toScreen(clickMarker.x, clickMarker.y);
      ctx.strokeStyle = `rgba(255,255,255,${1 - clickMarker.t})`; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(p.x, p.y, T * (0.2 + clickMarker.t * 0.4), 0, 7); ctx.stroke();
      if (clickMarker.t > 1) clickMarker = null;
    }

    for (const it of list) {
      if (it.kind === 'tower') {
        const t = it.o, p = toScreen(t.x, t.y);
        Sprites.drawTower(ctx, p.x, p.y, T, t.kind, t.team, t.hp / t.maxHp, t.hp > 0, t.active);
        if (t.hp > 0 && t.hp < t.maxHp) Sprites.hpBar(ctx, p.x, p.y - T * 2.3, T * 1.8, t.hp / t.maxHp, t.team, t.team === myTeam);
      } else {
        const h = it.o, p = toScreen(h.dx, h.dy);
        const facing = flip ? -h.f : h.f;
        Sprites.drawHero(ctx, p.x, p.y, T, it.team, facing, clock, h.mv);
        Sprites.hpBar(ctx, p.x, p.y - T * 1.15, T * 1.1, h.hp / h.maxHp, it.team, it.team === myTeam);
        // huy hiệu level
        ctx.fillStyle = Sprites.TEAM[it.team].dark;
        ctx.beginPath(); ctx.arc(p.x - T * 0.7, p.y - T * 1.05, T * 0.24, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(T * 0.26)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(h.lv, p.x - T * 0.7, p.y - T * 1.04);
        if (h.ai) { ctx.font = `${Math.round(T * 0.3)}px sans-serif`; ctx.fillText('🤖', p.x + T * 0.7, p.y - T * 1.05); }
      }
    }

    drawEffects(dt);
    updateHud();
    requestAnimationFrame(frame);
  }

  function drawEffects(dt) {
    effects = effects.filter((f) => (f.t += dt) < f.life);
    for (const f of effects) {
      const a = toScreen(f.from.x, f.from.y), b = toScreen(f.to.x, f.to.y);
      const k = f.t / f.life;
      if (f.type === 'arrow') {
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * T * 0.6;
        ctx.fillStyle = '#5a3a1a';
        ctx.beginPath(); ctx.arc(x, y, T * 0.09, 0, 7); ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = T * 0.1;
        ctx.beginPath(); ctx.arc(b.x, b.y, T * 0.35, -1 + k * 2, 0.4 + k * 2); ctx.stroke();
      }
    }
  }

  function updateHud() {
    if (!snap) return;
    const left = Math.max(0, C.MATCH_TIME - snap.time);
    const m = Math.floor(left / 60), s = Math.floor(left % 60);
    const timer = $('#hud-timer');
    timer.textContent = `${m}:${String(s).padStart(2, '0')}`;
    timer.classList.toggle('urgent', left <= 60);
    const alive = (team) => Object.values(towers).filter((t) => t.team === team && t.hp > 0).length;
    $('#hud-my-towers').textContent = alive(myTeam);
    $('#hud-enemy-towers').textContent = alive(C.enemyOf(myTeam));
    if (myRole === 'cmd') {
      const el = snap.elixir[myTeam];
      $('#elixir-fill').style.width = (el / C.ELIXIR_MAX) * 100 + '%';
      $('#elixir-text').textContent = Math.floor(el);
    }
  }

  let bannerTimer = null;
  function banner(text) {
    const b = $('#banner');
    b.textContent = text;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), 1800);
  }

  return { start, stop, onSnap, onEvent, resize, get team() { return myTeam; } };
})();
