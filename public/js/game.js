// ============================================================
// js/game.js — Màn chơi: nhận snapshot, vẽ, xử lý input
// Người đội Đỏ thấy map xoay 180° → nhà mình luôn ở dưới.
// Vẽ chi tiết: js/render.js, js/sprites.js | UI: js/cards-ui.js, js/hero-ui.js
// ============================================================
const Game = (() => {
  const C = GAME_CONFIG;
  const { UNITS, CARDS, canDeployAt } = CARDS_DATA;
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
  let aim = null;    // { kind:'card', card, idx } | { kind:'skill', slot }
  let hover = null;  // vị trí chuột trên map (toạ độ thế giới)
  let clickMarker = null;
  let lastFrame = 0, clock = 0;

  // ---------------- Bắt đầu / dừng ----------------
  function start(info) {
    mySlot = info.you;
    myTeam = C.teamOfSlot(mySlot) || 'blue';
    myRole = C.roleOfSlot(mySlot) || 'cmd';
    flip = myTeam === 'red';
    towers = {};
    for (const t of [...C.towerLayout('blue'), ...C.towerLayout('red')]) {
      const hp = C.TOWER_STATS[t.kind].hp;
      towers[t.uid] = { ...t, hp, maxHp: hp, active: t.kind !== 'king', fl: 0 };
    }
    heroes = {}; units = {}; snap = null; priv = null; aim = null;
    $('#hud-role').textContent = I18N.t(myRole === 'hero' ? 'role_banner_hero' : 'role_banner_cmd', { team: I18N.t('team_' + myTeam) });
    $('#hud-role').className = 'team-' + myTeam;
    $('#hud-cmd').style.display = myRole === 'cmd' ? '' : 'none';
    $('#hud-hero').style.display = myRole === 'hero' ? '' : 'none';
    CardsUI.reset(); HeroUI.reset();
    if (myRole === 'hero') HeroUI.build(info.heroes[myTeam]);
    setHint(I18N.t(myRole === 'hero' ? 'keys_hero' : 'keys_cmd'));
    running = true;
    resize();
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
  function stop() { running = false; aim = null; }

  function setHint(text, warn) {
    const h = $('#hud-hint');
    h.textContent = text || '';
    h.classList.toggle('warn', !!warn);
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
      if (!u || Math.hypot(x - u.dx, y - u.dy) > 3) units[id] = { id, type, team, x, y, hp, maxHp, fl, f, dx: x, dy: y };
      else Object.assign(u, { x, y, hp, maxHp, fl, f });
    }
    for (const id in units) if (!seen[id]) delete units[id];

    if (myRole === 'cmd') CardsUI.update(s, priv, myTeam);
    else HeroUI.update(s.heroes[myTeam], aim);
    // skill đang ngắm nhưng không còn dùng được → huỷ
    if (aim && aim.kind === 'skill') {
      const h = s.heroes[myTeam];
      if (!h.alive || h.sk[aim.slot] <= 0 || h.cd[aim.slot] > 0) setAim(null);
    }
  }

  function onEvent(ev) {
    switch (ev.e) {
      case 'hit': {
        const from = posOf(ev.from), to = posOf(ev.to);
        if (from && to) Render.addHit(from, to, ev.p);
        break;
      }
      case 'skill': skillFx(ev); break;
      case 'boom': Render.addRing(ev.x, ev.y, ev.r, '#ff9f1a', 0.6); Render.addPuff(ev.x, ev.y, '#ffb347'); break;
      case 'pulse': Render.addRing(ev.x, ev.y, ev.r, '#ff7a1a', 0.4); break;
      case 'deploy': Render.addPuff(ev.x, ev.y, ev.team === myTeam ? '#ffffff' : '#ff9a9a'); break;
      case 'deny':
        if (ev.team === myTeam && myRole === 'cmd') banner(I18N.t(ev.reason === 'elixir' ? 'deny_elixir' : 'deny_zone'), true);
        break;
      case 'levelup':
        if (ev.team === myTeam && (ev.ult || ev.level === C.HERO_MAX_LEVEL)) banner(I18N.t('level_up', { lv: ev.level }));
        break;
      case 'fast_pace': banner(I18N.t('fast_pace')); break;
      case 'tower_down': banner(I18N.t(ev.team === myTeam ? 'tower_down_mine' : 'tower_down_enemy')); break;
      case 'hero_down':
        if (ev.team === myTeam && myRole === 'hero') banner(I18N.t('hero_down_me', { n: Math.ceil(ev.respawnIn) }), true);
        break;
      case 'hero_ai': if (ev.team === myTeam) banner(I18N.t('hero_ai_now')); break;
    }
  }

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
    if (flip) { x = C.MAP_W - x; y = C.MAP_H - y; }
    return { x: ox + x * T, y: oy + y * T };
  }
  function toWorld(sx, sy) {
    let x = (sx - ox) / T, y = (sy - oy) / T;
    if (flip) { x = C.MAP_W - x; y = C.MAP_H - y; }
    return { x, y };
  }
  function clientToWorld(cx, cy) {
    const r = canvas.getBoundingClientRect();
    return toWorld((cx - r.left) * dpr, (cy - r.top) * dpr);
  }

  function resize() {
    const wrap = $('#game-wrap');
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const panel = myRole === 'cmd' ? $('#hud-cmd') : $('#hud-hero');
    const top = 98 * dpr, bot = ((panel && panel.offsetHeight) || 90) * dpr + 14 * dpr;
    T = Math.max(6, Math.floor(Math.min(canvas.width / C.MAP_W, (canvas.height - top - bot) / C.MAP_H)));
    ox = Math.floor((canvas.width - C.MAP_W * T) / 2);
    oy = Math.floor(top + Math.max(0, (canvas.height - top - bot - C.MAP_H * T) / 2));
    MapRenderer.invalidate();
  }
  window.addEventListener('resize', () => running && resize());

  // ---------------- Input ----------------
  function setAim(a) {
    aim = a;
    if (!a) {
      if (myRole === 'cmd') CardsUI.deselect();
      setHint(I18N.t(myRole === 'hero' ? 'keys_hero' : 'keys_cmd'));
    } else if (a.kind === 'card') setHint(I18N.t('aim_card', { name: CARDS[a.card].name }));
    else setHint(I18N.t('aim_point'));
  }

  function inMap(w) { return w.x >= 0 && w.y >= 0 && w.x <= C.MAP_W && w.y <= C.MAP_H; }

  // bấm (hoặc thả thẻ kéo) tại vị trí client
  function pointerAt(cx, cy, fromDrag) {
    if (!running) return;
    const w = clientToWorld(cx, cy);
    if (!inMap(w)) return;
    const x = +w.x.toFixed(2), y = +w.y.toFixed(2);
    if (aim && aim.kind === 'card') {
      const card = CARDS[aim.card];
      if (CardsUI.elixir < card.cost) { banner(I18N.t('deny_elixir'), true); return; }
      if (!canDeployAt(C, myTeam, card, x, y, (priv && priv.pocket) || {})) { banner(I18N.t('deny_zone'), true); return; }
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
      Net.send('input', { kind: 'hero_move', x, y });
      clickMarker = { x, y, t: 0 };
    }
  }

  canvas.addEventListener('pointerdown', (e) => { hover = clientToWorld(e.clientX, e.clientY); pointerAt(e.clientX, e.clientY, false); });
  canvas.addEventListener('pointermove', (e) => { hover = clientToWorld(e.clientX, e.clientY); });
  window.addEventListener('pointermove', (e) => {
    if (!running) return;
    const r = canvas.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    hover = clientToWorld(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => (hover = null));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function heroAttack() { Net.send('input', { kind: 'hero_attack' }); }

  function heroSkill(slot) {
    if (!snap) return;
    const h = snap.heroes[myTeam];
    const sk = HEROES[h.type].skills[slot];
    if (sk.aim === 'point') {
      // bấm lần 2 khi đang ngắm hoặc đang đi tới để dùng → huỷ
      if ((aim && aim.kind === 'skill' && aim.slot === slot) || h.cast === slot) {
        setAim(null);
        Net.send('input', { kind: 'hero_skill', slot, cancel: true });
        return;
      }
      if (h.sk[slot] <= 0 || h.cd[slot] > 0 || !h.alive) return;
      setAim({ kind: 'skill', slot });
      return;
    }
    // hướng (Alpha lướt): dùng vị trí chuột nếu có
    const msg = { kind: 'hero_skill', slot };
    if (sk.aim === 'direction' && hover && inMap(hover)) { msg.x = +hover.x.toFixed(2); msg.y = +hover.y.toFixed(2); }
    Net.send('input', msg);
  }

  document.addEventListener('keydown', (e) => {
    if (!running || document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (aim && aim.kind === 'skill') Net.send('input', { kind: 'hero_skill', slot: aim.slot, cancel: true }); setAim(null); return; }
    if (myRole === 'cmd' && '1234'.includes(k)) { CardsUI.key(+k - 1); return; }
    if (myRole === 'hero') {
      if (k === 'a') heroAttack();
      else if (k === 'q') heroSkill('s1');
      else if (k === 'w') heroSkill('s2');
      else if (k === 'r') heroSkill('ult');
      else if (k === 't') Net.send('input', { kind: 'hero_next_target' });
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

    const view = { g: ctx, T, dpr, clock, myTeam, toScreen, flip };
    ctx.fillStyle = '#4f8f2a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    MapRenderer.draw(ctx, ox, oy, T, flip, clock);

    if (aim && aim.kind === 'card') Render.deployOverlay(view, myTeam, CARDS[aim.card], (priv && priv.pocket) || {});
    if (snap) Render.zones(view, snap.zones);

    // Dấu mục tiêu của hero mình
    const myH = snap && snap.heroes[myTeam];
    if (myRole === 'hero' && myH && myH.tg) {
      const p = posOf(myH.tg);
      if (p) { const s = toScreen(p.x, p.y + 0.4); ctx.strokeStyle = 'rgba(255,60,60,0.9)'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.ellipse(s.x, s.y, T * 0.6, T * 0.25, 0, 0, 7); ctx.stroke(); }
    }
    if (clickMarker) {
      clickMarker.t += dt;
      const p = toScreen(clickMarker.x, clickMarker.y);
      ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 1 - clickMarker.t)})`; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(p.x, p.y, T * (0.2 + clickMarker.t * 0.4), 0, 7); ctx.stroke();
      if (clickMarker.t > 1) clickMarker = null;
    }

    // Sắp xếp theo y màn hình; quân bay vẽ sau cùng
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

    // dấu đánh dấu (Godk)
    for (const h of Object.values(heroes)) {
      if (!h.mark) continue;
      const p = posOf(h.mark.id);
      if (!p) continue;
      const s = toScreen(p.x, p.y - 0.9);
      ctx.font = `${Math.round(T * 0.55)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🎯', s.x, s.y + Math.sin(clock * 5) * T * 0.05);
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
    Sprites.drawHero(ctx, p.x, p.y, T, h.type, team, facing, clock, h.mv, scale);
    const top = p.y - T * (1.15 * scale + 0.1);
    Sprites.hpBar(ctx, p.x, top, T * 1.2, h.hp / h.maxHp, team, team === myTeam);
    if (h.sh) { // thanh khiên
      const w = T * 1.2 * Math.min(1, h.sh / h.maxHp);
      ctx.fillStyle = 'rgba(170,225,255,0.95)';
      ctx.fillRect(p.x - T * 0.6, top - T * 0.14, w, Math.max(3, T * 0.1));
    }
    ctx.fillStyle = Sprites.TEAM[team].dark;
    ctx.beginPath(); ctx.arc(p.x - T * 0.78, top + T * 0.05, T * 0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(T * 0.26)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(h.lv, p.x - T * 0.78, top + T * 0.06);
    ctx.font = `${Math.round(T * 0.32)}px sans-serif`;
    ctx.fillText(h.ai ? '🤖' : HEROES[h.type].icon, p.x + T * 0.8, top + T * 0.05);
    Render.status({ g: ctx, T }, p.x, top - T * 0.45, h.fl);
  }

  function drawUnitEnt(u, d) {
    const p = toScreen(u.dx, u.dy);
    const facing = flip ? -u.f : u.f;
    const alpha = u.fl & 8 ? 0.5 : u.fl & 4 ? 0.35 : 1;
    const yy = Sprites.drawUnit(ctx, p.x, p.y, T, d, u.team, facing, clock, alpha);
    const top = yy - d.radius * T * 1.45 - T * 0.28;
    if (u.hp < u.maxHp || d.building) Sprites.hpBar(ctx, p.x, top, T * Math.max(0.7, d.radius * 2), u.hp / u.maxHp, u.team, u.team === myTeam);
    if (u.fl & ~12) Render.status({ g: ctx, T }, p.x, top - T * 0.3, u.fl);
  }

  function drawAim(view) {
    if (!hover || !inMap(hover) || !snap) return;
    if (aim && aim.kind === 'card') {
      const card = CARDS[aim.card];
      const ok = canDeployAt(C, myTeam, card, hover.x, hover.y, (priv && priv.pocket) || {}) && CardsUI.elixir >= card.cost;
      const r = card.type === 'spell' ? card.radius : UNITS[card.spawn[0][0]].radius + (card.spawn.reduce((s, x) => s + x[1], 0) > 1 ? 0.6 : 0);
      Render.aimPreview(view, hover.x, hover.y, r, ok, card.icon);
    } else if (aim && aim.kind === 'skill') {
      const h = snap.heroes[myTeam], sk = HEROES[h.type].skills[aim.slot];
      Render.rangeCircle(view, heroes[myTeam].dx, heroes[myTeam].dy, sk.range, 'rgba(255,255,255,0.6)');
      Render.aimPreview(view, hover.x, hover.y, sk.radius || 1, true, sk.icon);
    }
  }

  function updateHud() {
    if (!snap) return;
    const left = Math.max(0, C.MATCH_TIME - snap.time);
    const m = Math.floor(left / 60), s = Math.floor(left % 60);
    const timer = $('#hud-timer');
    timer.textContent = `${m}:${String(s).padStart(2, '0')}${snap.fast ? ' ⚡' : ''}`;
    timer.classList.toggle('urgent', left <= 60);
    timer.classList.toggle('fast', !!snap.fast);
    const alive = (team) => Object.values(towers).filter((t) => t.team === team && t.hp > 0).length;
    $('#hud-my-towers').textContent = alive(myTeam);
    $('#hud-enemy-towers').textContent = alive(C.enemyOf(myTeam));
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
    get team() { return myTeam; }, get aim() { return aim; },
  };
})();
