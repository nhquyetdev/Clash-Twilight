// ============================================================
// js/game.js — Màn chơi: nhận snapshot, camera (zoom/kéo), vẽ, input
// Người đội Đỏ thấy map xoay 180° → nhà mình luôn ở dưới.
// Vẽ chi tiết: js/render.js, js/sprites.js | UI: js/cards-ui.js, js/hero-ui.js | âm thanh: js/sfx.js
//
// Camera:
//   - Lăn chuột / chụm 2 ngón / thanh zoom bên phải: phóng to – thu nhỏ
//   - Kéo chuột (giữ trái rồi kéo, hoặc chuột phải/giữa) / kéo 1 ngón: di chuyển map
//   - Bấm nhanh (không kéo) = di chuyển hero / thả quân như cũ
//   - 🎯 bám theo hero (mặc định bật cho người điều khiển hero), ⛶ xem toàn map
// ============================================================
const Game = (() => {
  const C = GAME_CONFIG;
  let M = C; // map của trận hiện tại (shared/maps.js) — kế thừa C, có hình học riêng
  const { UNITS, CARDS, canDeployAt, deployBlockers } = CARDS_DATA;
  const $ = (s) => document.querySelector(s);
  const canvas = $('#game-canvas');
  const ctx = canvas.getContext('2d');

  let running = false;
  let mySlot = null, myTeam = 'blue', myRole = 'cmd', flip = false;
  let T = 20, ox = 0, oy = 0, dpr = 1;
  let snap = null, priv = null;
  let towers = {};   // id → dữ liệu tower
  let heroes = {};   // team → hero (vị trí hiển thị dx, dy)
  let units = {};    // id → unit (vị trí hiển thị dx, dy)
  let anims = {};    // id → { atk, hurt, cast } (thời điểm, giây)
  let aim = null;    // { kind:'card', card, idx } | { kind:'skill', slot }
  let hover = null;  // vị trí chuột trên map (toạ độ thế giới)
  let clickMarker = null;
  let lastFrame = 0, clock = 0;
  let wasDead = false;

  // ---------------- Camera ----------------
  const ZMIN = 1, ZMAX = 2.8;
  const cam = { z: 1, x: C.MAP_W / 2, y: C.MAP_H / 2, follow: false, shake: 0 }; // x,y: toạ độ "màn hình" (đã lật)
  let T0 = 20, area = { x0: 0, y0: 0, x1: 100, y1: 100 };

  function viewPos(x, y) { return flip ? { x: M.MAP_W - x, y: M.MAP_H - y } : { x, y }; }

  function layout() {
    T = T0 * cam.z;
    const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
    const vw = aw / T, vh = ah / T;
    cam.x = vw >= M.MAP_W ? M.MAP_W / 2 : Math.max(vw / 2, Math.min(M.MAP_W - vw / 2, cam.x));
    cam.y = vh >= M.MAP_H ? M.MAP_H / 2 : Math.max(vh / 2, Math.min(M.MAP_H - vh / 2, cam.y));
    const sx = cam.shake ? (Math.random() - 0.5) * cam.shake * T * 0.6 : 0;
    const sy = cam.shake ? (Math.random() - 0.5) * cam.shake * T * 0.6 : 0;
    ox = (area.x0 + area.x1) / 2 - cam.x * T + sx;
    oy = (area.y0 + area.y1) / 2 - cam.y * T + sy;
  }

  function setZoom(z, sx, sy) {
    z = Math.max(ZMIN, Math.min(ZMAX, z));
    if (sx == null) { sx = (area.x0 + area.x1) / 2; sy = (area.y0 + area.y1) / 2; }
    const vx = (sx - ox) / T, vy = (sy - oy) / T; // điểm đang chỉ (toạ độ đã lật)
    cam.z = z; T = T0 * z;
    cam.x = vx - (sx - (area.x0 + area.x1) / 2) / T;
    cam.y = vy - (sy - (area.y0 + area.y1) / 2) / T;
    layout();
    $('#zoom-slider').value = Math.round(z * 100);
  }

  function centerOn(x, y) { const v = viewPos(x, y); cam.x = v.x; cam.y = v.y; layout(); }
  function setFollow(on) {
    cam.follow = !!on;
    $('#zoom-follow').classList.toggle('on', cam.follow);
  }

  // ---------------- Bắt đầu / dừng ----------------
  function start(info) {
    M = MAPS.get(info.map);
    mySlot = info.you;
    myTeam = C.teamOfSlot(mySlot) || 'blue';
    myRole = C.roleOfSlot(mySlot) || 'cmd';
    flip = myTeam === 'red';
    towers = {};
    for (const t of [...M.towerLayout('blue'), ...M.towerLayout('red')]) {
      const hp = M.TOWER_STATS[t.kind].hp;
      towers[t.uid] = { ...t, hp, maxHp: hp, active: t.kind !== 'king', fl: 0 };
    }
    heroes = {}; units = {}; anims = {}; snap = null; priv = null; aim = null; wasDead = false;
    const touch = document.body.classList.contains('touch');
    $('#hud-role').textContent = I18N.t(myRole === 'hero' ? (touch ? 'role_banner_hero_touch' : 'role_banner_hero') : 'role_banner_cmd', { team: I18N.t('team_' + myTeam) });
    $('#hud-role').className = 'team-' + myTeam;
    setTimeout(() => $('#hud-role').classList.add('fade'), 7000); // tự ẩn cho gọn
    $('#hud-cmd').style.display = myRole === 'cmd' ? '' : 'none';
    $('#hud-hero').style.display = myRole === 'hero' ? '' : 'none';
    $('#zoom-follow').style.display = myRole === 'hero' ? '' : 'none';
    $('#game-wrap').classList.toggle('hero-mode', myRole === 'hero');
    joyStop();
    setDead(false);
    CardsUI.reset(); HeroUI.reset();
    if (myRole === 'hero') HeroUI.build(info.heroes[myTeam]);
    setHint(I18N.t(myRole === 'hero' ? 'keys_hero' : 'keys_cmd'));
    running = true;
    resize();
    // Hero: phóng to + bám theo hero. Người thả quân: xem toàn map.
    if (myRole === 'hero') { setZoom(1.7); setFollow(true); centerOn(M.fountainOf(myTeam).x, M.fountainOf(myTeam).y); }
    else { setZoom(1); setFollow(false); }
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
  function stop() { joyStop(); running = false; aim = null; setDead(false); }

  let hintTimer = null;
  function setHint(text, warn, sticky) {
    const h = $('#hud-hint');
    h.textContent = text || '';
    h.classList.toggle('warn', !!warn);
    h.classList.remove('fade');
    clearTimeout(hintTimer);
    if (!sticky) hintTimer = setTimeout(() => h.classList.add('fade'), 6000); // tự ẩn cho gọn màn hình
  }

  // Màn hình xám khi hero của mình chết
  function setDead(dead, rs) {
    canvas.classList.toggle('dead', !!dead);
    const ov = $('#dead-overlay');
    ov.classList.toggle('show', !!dead);
    if (dead) ov.querySelector('b').textContent = I18N.t('respawn_in', { n: rs });
  }

  // ---------------- Dữ liệu từ server ----------------
  function onSnap(s) {
    snap = s;
    if (s.me) priv = s.me;
    for (const [id, hp, active, fl] of s.towers) {
      const t = towers[id];
      if (t) { t.hp = hp; t.active = !!active; t.fl = fl; }
    }
    for (const team of ['blue', 'red']) {
      const h = s.heroes[team], d = heroes[team];
      if (!d || !h.alive || !d.alive || Math.hypot(h.x - d.dx, h.y - d.dy) > 3) heroes[team] = { ...h, dx: h.x, dy: h.y };
      else Object.assign(d, h);
    }
    const seen = {};
    for (const [id, type, team, x, y, hp, maxHp, fl, f] of s.units) {
      seen[id] = 1;
      const u = units[id];
      if (!u) units[id] = { id, type, team, x, y, hp, maxHp, fl, f, dx: x, dy: y, mv: false, seed: Math.random() * 6 };
      else {
        u.mv = Math.hypot(x - u.x, y - u.y) > 0.01;
        if (Math.hypot(x - u.dx, y - u.dy) > 3) { u.dx = x; u.dy = y; }
        Object.assign(u, { x, y, hp, maxHp, fl, f });
      }
    }
    for (const id in units) if (!seen[id]) { delete units[id]; delete anims[id]; }

    if (myRole === 'cmd') CardsUI.update(s, priv, myTeam);
    else {
      const h = s.heroes[myTeam];
      HeroUI.update(h, aim);
      if (!h.alive) setDead(true, h.rs);
      else if (wasDead) { setDead(false); Sfx.play('respawn'); if (cam.follow) centerOn(h.x, h.y); }
      wasDead = !h.alive;
      if (aim && aim.kind === 'skill' && (!h.alive || h.sk[aim.slot] <= 0 || h.cd[aim.slot] > 0)) setAim(null);
    }
  }

  function an(id) { return anims[id] || (anims[id] = { atk: -9, hurt: -9, cast: -9 }); }
  function visible(p) {
    if (!p) return false;
    const s = toScreen(p.x, p.y);
    return s.x > -40 && s.y > -40 && s.x < canvas.width + 40 && s.y < canvas.height + 40;
  }

  function onEvent(ev) {
    switch (ev.e) {
      case 'hit': {
        const from = posOf(ev.from), to = posOf(ev.to);
        an(ev.from).atk = clock; an(ev.to).hurt = clock;
        if (from && to) Render.addHit(from, to, ev.p);
        if (visible(to)) Sfx.play(ev.p === 'melee' ? 'hit' : ev.p === 'bolt' ? 'magic' : ev.p);
        break;
      }
      case 'skill': {
        an(ev.hero).cast = clock;
        skillFx(ev);
        Sfx.play(ev.slot === 'ult' ? 'ult' : ev.heal ? 'heal' : 'skill');
        if (ev.type === 'godk' && ev.slot === 'ult') shake(0.6);
        break;
      }
      case 'boom': Render.addRing(ev.x, ev.y, ev.r, '#ff9f1a', 0.6); Render.addPuff(ev.x, ev.y, '#ffb347'); Sfx.play('boom'); shake(0.5); break;
      case 'pulse': Render.addRing(ev.x, ev.y, ev.r, '#ff7a1a', 0.4); Sfx.play('fire'); break;
      case 'deploy': Render.addPuff(ev.x, ev.y, ev.team === myTeam ? '#ffffff' : '#ff9a9a'); if (ev.team === myTeam) Sfx.play('deploy'); break;
      case 'deny':
        if (ev.team === myTeam && myRole === 'cmd') { banner(I18N.t('deny_' + ev.reason), true); Sfx.play('deny'); }
        break;
      case 'levelup':
        if (ev.team === myTeam && (ev.ult || ev.level === M.HERO_MAX_LEVEL)) { banner(I18N.t('level_up', { lv: ev.level })); Sfx.play('level'); }
        break;
      case 'phase':
        banner(I18N.t(ev.phase === 'chaos' ? 'phase_chaos' : 'phase_double'));
        Sfx.play(ev.phase === 'chaos' ? 'ult' : 'fast');
        if (ev.phase === 'chaos') shake(0.6);
        break;
      case 'reward': // +vàng nổi ở chỗ địch chết (chỉ đội mình thấy)
        if (ev.team !== myTeam) break;
        if (ev.src === 'tower' && heroes[myTeam]) Render.addText(heroes[myTeam].dx, heroes[myTeam].dy - 1.4, `+${ev.gold} 💰  +${ev.xp} XP`, '#ffd23f');
        else if (ev.x != null && myRole === 'hero') Render.addText(ev.x, ev.y - 0.6, `+${ev.gold}`, ev.src === 'kill' ? '#ffd23f' : '#ffe9a0');
        break;
      case 'buy': if (ev.team === myTeam && myRole === 'hero') { Sfx.play('level'); banner(`${ITEMS[ev.item].icon} ${I18N.pick(ITEMS[ev.item].name)} ${ITEMS[ev.item].tiers.length > 1 ? 'Lv' + ev.tier : ''}`); } break;
      case 'tower_down': banner(I18N.t(ev.team === myTeam ? 'tower_down_mine' : 'tower_down_enemy')); Sfx.play('tower'); shake(1); break;
      case 'hero_down':
        if (ev.team === myTeam && myRole === 'hero') banner(I18N.t('hero_down_me', { n: Math.ceil(ev.respawnIn) }), true);
        break;
      case 'hero_ai': if (ev.team === myTeam) banner(I18N.t('hero_ai_now')); break;
    }
  }
  function shake(a) { cam.shake = Math.max(cam.shake, a); }

  function skillFx(ev) {
    const col = HEROES[ev.type].color;
    const key = ev.type + '.' + ev.slot;
    if (key === 'alpha.s1' || key === 'godk.ult') {
      Render.addTrail(ev.from, { x: ev.x, y: ev.y }, col);
      Render.addRing(ev.x, ev.y, ev.r, col, 0.55);
    } else if (ev.r) Render.addRing(ev.x, ev.y, ev.r, col, 0.6);
    else if (ev.x != null) Render.addRing(ev.x, ev.y, 1.2, col, 0.5);
    if (ev.heal) Render.addText(ev.x, ev.y - 1, '+' + ev.heal, '#7dff7d');
  }

  function posOf(id) {
    if (towers[id]) return { x: towers[id].x, y: towers[id].y - 0.8 };
    if (id && id.startsWith('hero_')) { const h = heroes[id.slice(5)]; return h ? { x: h.dx, y: h.dy - 0.4 } : null; }
    const u = units[id];
    if (u) { const d = UNITS[u.type]; return { x: u.dx, y: u.dy - (d.air === 'high' ? 0.75 : d.air ? 0.4 : 0.1) }; }
    return null;
  }

  // ---------------- Toạ độ ----------------
  function toScreen(x, y) {
    const v = viewPos(x, y);
    return { x: ox + v.x * T, y: oy + v.y * T };
  }
  function toWorld(sx, sy) {
    let x = (sx - ox) / T, y = (sy - oy) / T;
    if (flip) { x = M.MAP_W - x; y = M.MAP_H - y; }
    return { x, y };
  }
  function clientToCanvas(cx, cy) {
    const r = canvas.getBoundingClientRect();
    return { x: (cx - r.left) * dpr, y: (cy - r.top) * dpr };
  }
  function clientToWorld(cx, cy) { const p = clientToCanvas(cx, cy); return toWorld(p.x, p.y); }

  // Bố cục: màn NGANG → bảng điều khiển dọc bên phải; màn DỌC (điện thoại) → tay bài ở dưới như Clash Royale.
  // Map luôn được phóng to tối đa trong phần còn lại.
  function resize() {
    const wrap = $('#game-wrap');
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    // Tuỳ chọn trong ⚙ Cài đặt: auto (màn ngang → bên phải) | side (luôn bên phải) | bottom (luôn ở dưới)
    const pref = localStorage.getItem('rc_dock') || 'auto';
    const side = w >= 640 && (pref === 'side' || (pref === 'auto' && w > h * 0.95));
    wrap.classList.toggle('layout-side', side);
    wrap.classList.toggle('layout-bottom', !side);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const dock = $('#hud-dock');
    const top = 44 * dpr;
    if (side) {
      const dw = (dock.offsetWidth || 228) + 16;
      area = { x0: 52 * dpr, y0: top, x1: canvas.width - dw * dpr, y1: canvas.height - 6 * dpr };
    } else {
      // hero ở bố cục dưới: cụm nút nền trong suốt nằm đè lên map → chỉ chừa chỗ cho dải thông tin
      const strip = myRole === 'hero' && $('#hud-hero .hh-info');
      const dh = (strip ? strip.offsetHeight + 14 : dock.offsetHeight || 120) + 8;
      area = { x0: 0, y0: top, x1: canvas.width, y1: canvas.height - dh * dpr };
    }
    T0 = Math.max(4, Math.min((area.x1 - area.x0) / M.MAP_W, (area.y1 - area.y0) / M.MAP_H));
    layout();
  }
  window.addEventListener('resize', () => running && resize());
  // tay bài / thanh skill đổi kích thước → tính lại vùng map
  if (window.ResizeObserver) new ResizeObserver(() => running && resize()).observe($('#hud-dock'));

  // ---------------- Input: bấm / kéo / zoom ----------------
  function setAim(a) {
    aim = a;
    if (!a) {
      if (myRole === 'cmd') CardsUI.deselect();
      setHint(I18N.t(myRole === 'hero' ? 'keys_hero' : 'keys_cmd'));
    } else if (a.kind === 'card') setHint(I18N.t('aim_card', { name: CARDS[a.card].name }), false, true);
    else setHint(I18N.t('aim_point'), false, true);
  }

  function inMap(w) { return w.x >= 0 && w.y >= 0 && w.x <= M.MAP_W && w.y <= M.MAP_H; }
  const blockers = () => deployBlockers(M, Object.values(towers));

  // bấm (hoặc thả thẻ kéo) tại vị trí client
  function pointerAt(cx, cy, fromDrag) {
    if (!running) return;
    const w = clientToWorld(cx, cy);
    if (!inMap(w)) return;
    const x = +w.x.toFixed(2), y = +w.y.toFixed(2);
    if (aim && aim.kind === 'card') {
      const card = CARDS[aim.card];
      if (CardsUI.elixir < card.cost) { banner(I18N.t('deny_elixir'), true); Sfx.play('deny'); return; }
      if (CardsUI.cooldown > 0) { banner(I18N.t('deny_cooldown'), true); Sfx.play('deny'); return; }
      if (!canDeployAt(M, myTeam, card, x, y, (priv && priv.pocket) || {}, blockers())) { banner(I18N.t('deny_zone'), true); Sfx.play('deny'); return; }
      Net.send('input', { kind: 'deploy', card: aim.card, x, y });
      setAim(null);
      return;
    }
    if (fromDrag) return;
    if (aim && aim.kind === 'skill') {
      Net.send('input', { kind: 'hero_skill', slot: aim.slot, x, y });
      setAim(null);
      return;
    }
    if (myRole === 'hero') {
      // Kiểu MOBA: bấm (hoặc chuột phải) vào kẻ địch = đánh nó; bấm chỗ trống = đi tới
      const foe = enemyAt(w.x, w.y);
      if (foe) {
        Net.send('input', { kind: 'hero_attack_target', id: foe.id });
        clickMarker = { x: foe.x, y: foe.y, t: 0, attack: true };
        return;
      }
      Net.send('input', { kind: 'hero_move', x, y });
      clickMarker = { x, y, t: 0 };
    }
  }

  // Kẻ địch dưới vị trí bấm (tính cả độ cao của quân bay)
  function enemyAt(x, y) {
    const enemy = C.enemyOf(myTeam);
    let best = null, bd = 1e9;
    const test = (id, ex, ey, r) => {
      const d = Math.hypot(x - ex, y - ey);
      if (d <= r + 0.45 && d < bd) { bd = d; best = { id, x: ex, y: ey }; }
    };
    const eh = heroes[enemy];
    if (eh && eh.alive) test('hero_' + enemy, eh.dx, eh.dy - 0.4, 0.6);
    for (const u of Object.values(units)) {
      if (u.team !== enemy || (u.fl & 12)) continue;
      const d = UNITS[u.type], lift = d.air === 'high' ? 0.75 : d.air ? 0.4 : 0;
      test(u.id, u.dx, u.dy - lift - 0.2, d.radius * 1.2);
    }
    for (const t of Object.values(towers)) if (t.team === enemy && t.hp > 0) test(t.uid, t.x, t.y - 0.5, M.TOWER_STATS[t.kind].radius);
    return best;
  }

  const ptrs = new Map(); // pointerId → { x, y, sx, sy, moved, btn }
  let pinch = null;
  const DRAG_PX = 8;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = clientToCanvas(e.clientX, e.clientY);
    ptrs.set(e.pointerId, { x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, moved: e.button === 1, btn: e.button });
    hover = toWorld(p.x, p.y);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      a.moved = b.moved = true;
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z };
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = clientToCanvas(e.clientX, e.clientY);
    hover = toWorld(p.x, p.y);
    const pt = ptrs.get(e.pointerId);
    if (!pt) return;
    if (ptrs.size === 2 && pinch) {
      pt.x = p.x; pt.y = p.y;
      const [a, b] = [...ptrs.values()];
      setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
      setFollow(false);
      return;
    }
    if (!pt.moved && Math.hypot(e.clientX - pt.sx, e.clientY - pt.sy) > DRAG_PX) pt.moved = true;
    if (pt.moved) {
      cam.x -= (p.x - pt.x) / T; cam.y -= (p.y - pt.y) / T;
      if (cam.z > 1.001) setFollow(false);
      layout();
    }
    pt.x = p.x; pt.y = p.y;
  });
  function endPtr(e, cancel) {
    const pt = ptrs.get(e.pointerId);
    if (!pt) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (!cancel && !pt.moved && (pt.btn === 0 || pt.btn === 2) && ptrs.size === 0) pointerAt(e.clientX, e.clientY, false);
  }
  canvas.addEventListener('pointerup', (e) => endPtr(e, false));
  canvas.addEventListener('pointercancel', (e) => endPtr(e, true));
  canvas.addEventListener('pointerleave', () => { if (!ptrs.size) hover = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = clientToCanvas(e.clientX, e.clientY);
    setZoom(cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), p.x, p.y);
  }, { passive: false });
  // Di chuột trên thanh bài khi đang kéo thẻ
  window.addEventListener('pointermove', (e) => {
    if (!running) return;
    const r = canvas.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    hover = clientToWorld(e.clientX, e.clientY);
  });

  // Thanh zoom
  $('#zoom-slider').addEventListener('input', (e) => setZoom(+e.target.value / 100));
  $('#zoom-in').onclick = () => setZoom(cam.z * 1.25);
  $('#zoom-out').onclick = () => setZoom(cam.z / 1.25);
  $('#zoom-fit').onclick = () => { setFollow(false); setZoom(1); };
  $('#zoom-follow').onclick = () => {
    setFollow(!cam.follow);
    if (cam.follow) { if (cam.z < 1.3) setZoom(1.7); const h = heroes[myTeam]; if (h) centerOn(h.dx, h.dy); }
  };

  // ---------------- Joystick ảo (điện thoại) ----------------
  // Kéo núm → hero đi theo hướng đó (gửi lệnh đi tới điểm cách hero ~2 ô, 8 lần/giây). Thả ra → dừng.
  // Hướng trên màn hình được đổi sang hướng trong map (đội Đỏ nhìn map xoay 180°).
  const joy = { on: false, vx: 0, vy: 0, id: null, sent: 0 };
  const joyEl = $('#joystick'), knob = joyEl.querySelector('.joy-knob');
  function joyWorldDir() { return flip ? { x: -joy.vx, y: -joy.vy } : { x: joy.vx, y: joy.vy }; }
  function joySet(e) {
    const r = joyEl.querySelector('.joy-base').getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(1, l / R);
    joy.vx = l ? (dx / Math.max(1, Math.hypot(dx, dy))) * m : 0;
    joy.vy = l ? (dy / Math.max(1, Math.hypot(dx, dy))) * m : 0;
  }
  function joyStop() {
    if (joy.on && running && heroes[myTeam]) {
      const h = heroes[myTeam];
      Net.send('input', { kind: 'hero_move', x: +h.x.toFixed(2), y: +h.y.toFixed(2) }); // dừng tại chỗ
    }
    joy.on = false; joy.id = null; joy.vx = joy.vy = 0;
    knob.style.transform = '';
    joyEl.classList.remove('active');
  }
  joyEl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); joyEl.setPointerCapture(e.pointerId);
    joy.on = true; joy.id = e.pointerId; joyEl.classList.add('active'); joySet(e); joy.sent = 0;
  });
  joyEl.addEventListener('pointermove', (e) => { if (joy.on && e.pointerId === joy.id) joySet(e); });
  joyEl.addEventListener('pointerup', joyStop);
  joyEl.addEventListener('pointercancel', joyStop);
  function joyTick(dt) {
    if (!joy.on || myRole !== 'hero') return;
    joy.sent -= dt;
    if (joy.sent > 0 || Math.hypot(joy.vx, joy.vy) < 0.2) return;
    joy.sent = 0.12;
    const h = heroes[myTeam];
    if (!h || !h.alive) return;
    const d = joyWorldDir(), k = 2.2;
    const x = Math.max(0.5, Math.min(M.MAP_W - 0.5, h.x + d.x * k)), y = Math.max(0.5, Math.min(M.MAP_H - 0.5, h.y + d.y * k));
    Net.send('input', { kind: 'hero_move', x: +x.toFixed(2), y: +y.toFixed(2) });
    if (!cam.follow) setFollow(true);
  }

  function heroAttack(prefer) { Net.send('input', { kind: 'hero_attack', prefer }); }

  function heroSkill(slot) {
    if (!snap) return;
    const h = snap.heroes[myTeam];
    const sk = HEROES[h.type].skills[slot];
    if (sk.aim === 'point') {
      if ((aim && aim.kind === 'skill' && aim.slot === slot) || h.cast === slot) {
        setAim(null);
        Net.send('input', { kind: 'hero_skill', slot, cancel: true });
        return;
      }
      if (h.sk[slot] <= 0 || h.cd[slot] > 0 || !h.alive) return;
      setAim({ kind: 'skill', slot });
      return;
    }
    const msg = { kind: 'hero_skill', slot };
    if (sk.aim === 'direction' && joy.on && Math.hypot(joy.vx, joy.vy) > 0.2 && heroes[myTeam]) {
      const d = joyWorldDir(), h = heroes[myTeam]; // điện thoại: lướt theo hướng joystick
      msg.x = +(h.x + d.x * 4).toFixed(2); msg.y = +(h.y + d.y * 4).toFixed(2);
    } else if (sk.aim === 'direction' && hover && inMap(hover)) { msg.x = +hover.x.toFixed(2); msg.y = +hover.y.toFixed(2); }
    Net.send('input', msg);
  }

  document.addEventListener('keydown', (e) => {
    if (!running || document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (aim && aim.kind === 'skill') Net.send('input', { kind: 'hero_skill', slot: aim.slot, cancel: true }); setAim(null); return; }
    if (k === '+' || k === '=') return setZoom(cam.z * 1.2);
    if (k === '-' || k === '_') return setZoom(cam.z / 1.2);
    if (myRole === 'cmd' && '1234'.includes(k)) { CardsUI.key(+k - 1); return; }
    if (myRole === 'hero') {
      if (k === 'a') heroAttack();
      else if (k === 'z') heroAttack('hero');
      else if (k === 'x') heroAttack('struct');
      else if (k === 'q') heroSkill('s1');
      else if (k === 'w') heroSkill('s2');
      else if (k === 'r') heroSkill('ult');
      else if (k === 't') Net.send('input', { kind: 'hero_next_target' });
      else if (k === ' ') { e.preventDefault(); $('#zoom-follow').click(); }
    }
  });

  // ---------------- Vẽ ----------------
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    clock += dt;
    const k = Math.min(1, dt * 12);
    for (const h of Object.values(heroes)) { h.dx += (h.x - h.dx) * k; h.dy += (h.y - h.dy) * k; }
    for (const u of Object.values(units)) { u.dx += (u.x - u.dx) * k; u.dy += (u.y - u.dy) * k; }

    // camera bám hero
    const mh = heroes[myTeam];
    if (cam.follow && mh && mh.alive) {
      const v = viewPos(mh.dx, mh.dy);
      cam.x += (v.x - cam.x) * Math.min(1, dt * 5);
      cam.y += (v.y - cam.y) * Math.min(1, dt * 5);
    }
    cam.shake = Math.max(0, cam.shake - dt * 2.5);
    joyTick(dt);
    layout();

    const view = { g: ctx, T, dpr, clock, myTeam, toScreen, flip, map: M };
    ctx.fillStyle = MapRenderer.outside(M);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    MapRenderer.draw(ctx, M, ox, oy, T, flip, clock);

    if (aim && aim.kind === 'card') Render.deployOverlay(view, myTeam, CARDS[aim.card], (priv && priv.pocket) || {}, blockers());
    if (snap) Render.zones(view, snap.zones);

    const myH = snap && snap.heroes[myTeam];
    if (myRole === 'hero' && myH && myH.tg) {
      const p = posOf(myH.tg);
      if (p) { const s = toScreen(p.x, p.y + 0.4); ctx.strokeStyle = 'rgba(255,60,60,0.9)'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.ellipse(s.x, s.y, T * 0.6, T * 0.25, 0, 0, 7); ctx.stroke(); }
    }
    if (clickMarker) {
      clickMarker.t += dt;
      const p = toScreen(clickMarker.x, clickMarker.y);
      ctx.strokeStyle = clickMarker.attack ? `rgba(255,70,70,${Math.max(0, 1 - clickMarker.t)})` : `rgba(255,255,255,${Math.max(0, 1 - clickMarker.t)})`; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(p.x, p.y, T * (0.2 + clickMarker.t * 0.4), 0, 7); ctx.stroke();
      if (clickMarker.t > 1) clickMarker = null;
    }

    const list = [];
    for (const t of Object.values(towers)) list.push({ k: 'tower', o: t, sy: toScreen(t.x, t.y).y, layer: 0 });
    for (const [team, h] of Object.entries(heroes)) if (h.alive) list.push({ k: 'hero', team, o: h, sy: toScreen(h.dx, h.dy).y, layer: 0 });
    for (const u of Object.values(units)) {
      const d = UNITS[u.type];
      if ((u.fl & 4) && u.team !== myTeam) continue; // địch tàng hình: không thấy
      list.push({ k: 'unit', o: u, d, sy: toScreen(u.dx, u.dy).y, layer: d.air === 'high' ? 2 : d.air ? 1 : 0 });
    }
    list.sort((a, b) => a.layer - b.layer || a.sy - b.sy);
    for (const it of list) {
      if (it.k === 'tower') drawTower(it.o);
      else if (it.k === 'hero') drawHeroEnt(it.team, it.o);
      else drawUnitEnt(it.o, it.d);
    }

    // Hero chờ hồi sinh: đếm ngược ở fountain
    for (const [team, h] of Object.entries(heroes)) {
      if (h.alive) continue;
      const f = M.fountainOf(team), s = toScreen(f.x, f.y);
      ctx.font = `bold ${Math.round(T * 0.55)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = '#000';
      const txt = `${h.rs}s`;
      Render.icon(ctx, 'skull', '💀', s.x - T * 0.55, s.y, T * 0.6);
      ctx.textAlign = 'left';
      ctx.strokeText(txt, s.x - T * 0.15, s.y); ctx.fillStyle = '#fff'; ctx.fillText(txt, s.x - T * 0.15, s.y);
      ctx.textAlign = 'center';
    }
    // dấu đánh dấu (Godk)
    for (const h of Object.values(heroes)) {
      if (!h.mark) continue;
      const p = posOf(h.mark.id);
      if (!p) continue;
      const s = toScreen(p.x, p.y - 0.9);
      Render.icon(ctx, 'st_mark', '🎯', s.x, s.y + Math.sin(clock * 5) * T * 0.05, T * 0.55);
    }

    Render.effects(view, dt);
    drawAim(view);
    updateHud();
    requestAnimationFrame(frame);
  }

  function drawTower(t) {
    const p = toScreen(t.x, t.y);
    Sprites.drawTower(ctx, p.x, p.y, T, t.kind, t.team, t.hp / t.maxHp, t.hp > 0, t.active);
    if (t.hp > 0 && t.hp < t.maxHp) Sprites.hpBar(ctx, p.x, p.y - T * 2.3, T * 1.8, t.hp / t.maxHp, t.team, t.team === myTeam);
    if (t.hp > 0 && t.fl) Render.status({ g: ctx, T }, p.x, p.y - T * 2.75, t.fl);
  }

  function drawHeroEnt(team, h) {
    const p = toScreen(h.dx, h.dy);
    const facing = flip ? -h.f : h.f;
    const scale = h.giant ? 1.35 : 1;
    if (h.haste) { ctx.fillStyle = 'rgba(180,240,255,0.35)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + T * 0.3, T * 0.7, T * 0.25, 0, 0, 7); ctx.fill(); }
    if (h.giant) { ctx.fillStyle = `rgba(255,176,46,${0.18 + Math.sin(clock * 6) * 0.06})`; ctx.beginPath(); ctx.arc(p.x, p.y - T * 0.3, T * 1.1, 0, 7); ctx.fill(); }
    Sprites.drawHero(ctx, p.x, p.y, T, h.type, team, facing, clock, h.mv, scale, anims['hero_' + team], MAPS.heroSkin(M.id, h.type));
    if (h.heal) {
      ctx.fillStyle = '#5dff7a'; ctx.font = `bold ${Math.round(T * 0.4)}px sans-serif`; ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const k = (clock * 1.5 + i / 3) % 1;
        ctx.globalAlpha = 1 - k;
        ctx.fillText('+', p.x + (i - 1) * T * 0.4, p.y - T * (0.4 + k * 1.1));
      }
      ctx.globalAlpha = 1;
    }
    const top = p.y - T * (1.15 * scale + 0.1);
    Sprites.hpBar(ctx, p.x, top, T * 1.2, h.hp / h.maxHp, team, team === myTeam);
    if (h.sh) {
      ctx.fillStyle = 'rgba(170,225,255,0.95)';
      ctx.fillRect(p.x - T * 0.6, top - T * 0.14, T * 1.2 * Math.min(1, h.sh / h.maxHp), Math.max(3, T * 0.1));
    }
    ctx.fillStyle = Sprites.TEAM[team].dark;
    ctx.beginPath(); ctx.arc(p.x - T * 0.78, top + T * 0.05, T * 0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(T * 0.26)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(h.lv, p.x - T * 0.78, top + T * 0.06);
    if (h.ai) Render.icon(ctx, 'robot', '🤖', p.x + T * 0.8, top + T * 0.05, T * 0.42);
    else { ctx.font = `${Math.round(T * 0.32)}px sans-serif`; ctx.fillText(HEROES[h.type].icon, p.x + T * 0.8, top + T * 0.05); }
    Render.status({ g: ctx, T }, p.x, top - T * 0.45, h.fl);
  }

  function drawUnitEnt(u, d) {
    const p = toScreen(u.dx, u.dy);
    const facing = flip ? -u.f : u.f;
    const alpha = u.fl & 8 ? 0.5 : u.fl & 4 ? 0.35 : 1;
    const yy = Sprites.drawUnit(ctx, p.x, p.y, T, d, u.team, facing, clock, alpha, u.mv, anims[u.id], u.seed);
    const top = yy - d.radius * T * 1.45 - T * 0.28;
    if (u.hp < u.maxHp || d.building) Sprites.hpBar(ctx, p.x, top, T * Math.max(0.7, d.radius * 2), u.hp / u.maxHp, u.team, u.team === myTeam);
    if (u.fl & ~12) Render.status({ g: ctx, T }, p.x, top - T * 0.3, u.fl);
  }

  function drawAim(view) {
    if (!hover || !inMap(hover) || !snap) return;
    if (aim && aim.kind === 'card') {
      const card = CARDS[aim.card];
      const ok = canDeployAt(M, myTeam, card, hover.x, hover.y, (priv && priv.pocket) || {}, blockers()) && CardsUI.elixir >= card.cost;
      const r = card.type === 'spell' ? card.radius : UNITS[card.spawn[0][0]].radius + (card.spawn.reduce((s, x) => s + x[1], 0) > 1 ? 0.6 : 0);
      Render.aimPreview(view, hover.x, hover.y, r, ok, card.icon);
    } else if (aim && aim.kind === 'skill' && heroes[myTeam]) {
      const h = snap.heroes[myTeam], sk = HEROES[h.type].skills[aim.slot];
      Render.rangeCircle(view, heroes[myTeam].dx, heroes[myTeam].dy, sk.range, 'rgba(255,255,255,0.6)');
      Render.aimPreview(view, hover.x, hover.y, sk.radius || 1, true, sk.icon, `skill_${h.type}_${aim.slot}`);
    }
  }

  function updateHud() {
    if (!snap) return;
    const left = Math.max(0, M.MATCH_TIME - snap.time);
    const m = Math.floor(left / 60), s = Math.floor(left % 60);
    const timer = $('#hud-timer');
    const tag = snap.phase === 'chaos' ? ' 🔥' : snap.phase === 'double' ? ' x2' : '';
    timer.textContent = `${m}:${String(s).padStart(2, '0')}${tag}`;
    timer.classList.toggle('urgent', snap.phase !== 'chaos' && left - (M.MATCH_TIME - M.PHASE_CHECK_AT) <= 30 && snap.phase === 'double');
    timer.classList.toggle('fast', snap.phase === 'double');
    timer.classList.toggle('chaos', snap.phase === 'chaos');
    $('#game-wrap').classList.toggle('chaos', snap.phase === 'chaos');
    const alive = (team) => Object.values(towers).filter((t) => t.team === team && t.hp > 0).length;
    $('#hud-my-towers').textContent = alive(myTeam);
    $('#hud-enemy-towers').textContent = alive(C.enemyOf(myTeam));
    // Bảng mục tiêu (hero)
    const tp = $('#target-panel');
    const h = myRole === 'hero' && snap.heroes[myTeam];
    const info = h && h.alive && h.tg && targetInfo(h.tg);
    tp.classList.toggle('show', !!info);
    if (info) { tp.querySelector('.tp-name').textContent = info.name; tp.querySelector('.tp-bar i').style.width = Math.max(0, info.pct * 100) + '%'; }
  }

  function targetInfo(id) {
    if (towers[id]) { const t = towers[id]; return { name: (t.kind === 'king' ? '👑 ' : '🏰 ') + I18N.t(t.kind === 'king' ? 'tower_king' : 'tower_princess'), pct: t.hp / t.maxHp }; }
    if (id.startsWith('hero_')) { const h = heroes[id.slice(5)]; return h && { name: HEROES[h.type].icon + ' ' + HEROES[h.type].name + ' Lv' + h.lv, pct: h.hp / h.maxHp }; }
    const u = units[id];
    return u && { name: UNITS[u.type].icon + ' ' + UNITS[u.type].name, pct: u.hp / u.maxHp };
  }

  let bannerTimer = null;
  function banner(text, warn) {
    const b = $('#banner');
    b.textContent = text;
    b.classList.toggle('warn', !!warn);
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), 1600);
  }

  return {
    start, stop, onSnap, onEvent, resize, setAim, pointerAt, heroAttack, heroSkill,
    get team() { return myTeam; }, get aim() { return aim; }, get running() { return running; }, get map() { return M; },
  };
})();
