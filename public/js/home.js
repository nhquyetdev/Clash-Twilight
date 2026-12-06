// ============================================================
// js/home.js — Màn hình chính: tab Battle (nút Chơi), tab Cards (bộ bài 8 thẻ + xem tướng),
// các tab khác tạm khoá. Bộ bài lưu ở localStorage 'rc_deck' và gửi lên server.
// ============================================================
const Home = (() => {
  const C = GAME_CONFIG;
  const { CARDS, UNITS, ALL, DEFAULT_DECK, validDeck } = CARDS_DATA;
  const $ = (s) => document.querySelector(s);
  let deck = loadDeck();
  let sel = null; // { from: 'deck'|'col', id }
  let tab = 'battle';
  let mapSel = MAPS.MAPS[localStorage.getItem('rc_map')] ? localStorage.getItem('rc_map') : MAPS.DEFAULT;

  function loadDeck() {
    try { const d = JSON.parse(localStorage.getItem('rc_deck')); if (validDeck(d, C.DECK_SIZE)) return d; } catch (e) {}
    return DEFAULT_DECK.slice();
  }
  function saveDeck() {
    localStorage.setItem('rc_deck', JSON.stringify(deck));
    Net.send('deck_set', { deck });
  }
  const avg = () => (deck.reduce((s, id) => s + CARDS[id].cost, 0) / deck.length).toFixed(1);

  // ---------- Tab ----------
  function showTab(t) {
    const locked = ['shop', 'clan', 'events'].includes(t);
    document.querySelectorAll('.home-nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('.tab-page').forEach((p) => p.classList.toggle('show', p.dataset.page === (locked ? 'locked' : t)));
    if (locked) $('#locked-title').textContent = I18N.t('tab_' + t);
    tab = t;
    if (t === 'cards') renderCards();
    if (t === 'battle') renderBattle();
  }
  document.querySelectorAll('.home-nav button').forEach((b) => (b.onclick = () => { Sfx.play('click'); showTab(b.dataset.tab); }));

  // ---------- Thẻ nhỏ ----------
  function cardEl(id, opts = {}) {
    const c = CARDS[id];
    const el = document.createElement('div');
    el.className = 'mcard t-' + c.type + (opts.sel ? ' sel' : '') + (opts.inDeck ? ' in-deck' : '');
    el.innerHTML = `<div class="c-cost">${c.cost}</div><div class="c-icon">${Art.icon(id, c.icon)}</div><div class="c-name"></div>` +
      (opts.info ? '<button class="c-info">i</button>' : '');
    el.querySelector('.c-name').textContent = c.name;
    if (opts.info) el.querySelector('.c-info').onclick = (e) => { e.stopPropagation(); showCardInfo(id); };
    return el;
  }

  // ---------- Tab Battle ----------
  function renderBattle() {
    const mini = $('#deck-mini');
    mini.innerHTML = '';
    deck.forEach((id) => mini.appendChild(cardEl(id)));
    $('#home-avg').textContent = I18N.t('avg_elixir', { n: avg() });
    drawArena();
  }

  // Xem trước đấu trường đang chọn (◀ ▶ để đổi map; phòng tạo ra sẽ dùng map này)
  function drawArena() {
    const M = MAPS.get(mapSel);
    const cv = $('#arena-preview');
    const g = cv.getContext('2d');
    const T = cv.width / M.MAP_W;
    const h = Math.round(T * M.MAP_H);
    if (cv.height !== h) cv.height = h;
    MapRenderer.draw(g, M, 0, 0, T, false, performance.now() / 1000);
    for (const t of [...M.towerLayout('blue'), ...M.towerLayout('red')])
      Sprites.drawTower(g, t.x * T, t.y * T, T, t.kind, t.team, 1, true, true);
    $('#arena-name').textContent = I18N.pick(M.name);
  }
  function stepMap(d) {
    const L = MAPS.LIST;
    mapSel = L[(L.indexOf(mapSel) + d + L.length) % L.length];
    localStorage.setItem('rc_map', mapSel);
    Sfx.play('click');
    drawArena();
  }
  $('#arena-prev').onclick = () => stepMap(-1);
  $('#arena-next').onclick = () => stepMap(1);
  setInterval(() => { if (tab === 'battle' && $('#screen-home').classList.contains('active')) drawArena(); }, 120);

  // ---------- Tab Cards ----------
  function renderCards() {
    $('#deck-avg').textContent = I18N.t('avg_elixir', { n: avg() });
    const dg = $('#deck-grid');
    dg.innerHTML = '';
    deck.forEach((id) => {
      const el = cardEl(id, { info: true, sel: sel && sel.from === 'deck' && sel.id === id });
      el.onclick = () => clickDeck(id);
      dg.appendChild(el);
    });
    const cg = $('#collection-grid');
    cg.innerHTML = '';
    ALL.forEach((id) => {
      const el = cardEl(id, { info: true, inDeck: deck.includes(id), sel: sel && sel.from === 'col' && sel.id === id });
      el.onclick = () => clickCol(id);
      cg.appendChild(el);
    });
    renderHeroes();
  }

  function swap(deckId, colId) {
    const i = deck.indexOf(deckId);
    if (i < 0 || deck.includes(colId)) return;
    deck[i] = colId;
    sel = null;
    saveDeck();
    Sfx.play('deploy');
  }
  function clickDeck(id) {
    if (sel && sel.from === 'col') swap(id, sel.id);
    else sel = sel && sel.id === id ? null : { from: 'deck', id };
    renderCards();
  }
  function clickCol(id) {
    if (deck.includes(id)) { sel = sel && sel.id === id ? null : { from: 'deck', id }; }
    else if (sel && sel.from === 'deck') swap(sel.id, id);
    else sel = sel && sel.id === id ? null : { from: 'col', id };
    renderCards();
  }

  // ---------- Chi tiết thẻ ----------
  const TGT = { ground: 'tgt_ground', all: 'tgt_all', buildings: 'tgt_buildings' };
  function showCardInfo(id) {
    const c = CARDS[id];
    let html = `<div class="info-head"><span class="big-icon">${Art.icon(id, c.icon, 'big')}</span><div><h2></h2><span class="pill">${c.cost} 💧</span> <span class="muted">${I18N.t('type_' + c.type)}</span></div></div>
      <p class="info-desc"></p>`;
    if (c.type === 'spell') {
      html += `<table class="stat-table"><tr><td>${I18N.t('st_radius')}</td><td>${c.radius}</td></tr>` +
        (c.dmg ? `<tr><td>${I18N.t('stat_atk')}</td><td>${c.dmg} × ${c.pulses}</td></tr>` : '') +
        (c.slow ? `<tr><td>${I18N.t('st_slow')}</td><td>${Math.round(c.slow * 100)}% • ${c.dur}s</td></tr>` : '') + '</table>';
    } else {
      html += '<table class="stat-table">';
      for (const [type, n] of c.spawn) {
        const u = UNITS[type];
        html += `<tr class="sub"><td colspan="2">${u.icon} <b>${u.name}</b> × ${n}</td></tr>
          <tr><td>${I18N.t('stat_hp')}</td><td>${u.hp}</td></tr>
          <tr><td>${I18N.t('stat_atk')}</td><td>${u.atk}${u.splash ? ' (' + I18N.t('st_splash') + ')' : ''}</td></tr>
          <tr><td>${I18N.t('stat_as')}</td><td>${u.as}/s</td></tr>
          <tr><td>${I18N.t('st_range')}</td><td>${u.range}</td></tr>` +
          (u.speed ? `<tr><td>${I18N.t('st_speed')}</td><td>${u.speed}</td></tr>` : '') +
          `<tr><td>${I18N.t('st_targets')}</td><td>${I18N.t(TGT[u.targets])}</td></tr>` +
          (u.air ? `<tr><td>${I18N.t('st_air')}</td><td>${I18N.t(u.air === 'high' ? 'air_high' : 'air_low')}</td></tr>` : '') +
          (u.lifetime ? `<tr><td>${I18N.t('st_life')}</td><td>${u.lifetime}s</td></tr>` : '');
      }
      html += '</table>';
    }
    $('#info-body').innerHTML = html;
    $('#info-body h2').textContent = c.name;
    $('#info-body .info-desc').textContent = I18N.pick(c.desc);
    $('#info-overlay').classList.remove('hidden');
  }

  // ---------- Tướng ----------
  function renderHeroes() {
    const g = $('#hero-gallery');
    g.innerHTML = '';
    for (const id of HEROES.list) {
      const d = HEROES[id], s1 = HEROES.statsAt(id, 1), s20 = HEROES.statsAt(id, C.HERO_MAX_LEVEL);
      const el = document.createElement('div');
      el.className = 'hero-card';
      el.style.borderColor = d.color;
      el.innerHTML = `<div class="hc-icon">${Art.icon('hero_' + id, d.icon)}</div><b class="hc-name"></b><small class="hc-role"></small>
        <div class="hc-stats">❤ ${s1.maxHp}→${s20.maxHp}<br>⚔ ${s1.atk}→${s20.atk} 🛡 ${s1.def}→${s20.def}<br>⚡ ${s1.as}→${s20.as}</div>
        <div class="hc-skills">${['s1', 's2', 'ult'].map((k) => Art.ico(`skill_${id}_${k}`, d.skills[k].icon, 'ico-inline sk-mini')).join(' ')}</div>`;
      el.querySelector('.hc-name').textContent = d.name;
      el.querySelector('.hc-role').textContent = I18N.pick(d.role);
      el.onclick = () => showHeroInfo(id);
      g.appendChild(el);
    }
  }
  function showHeroInfo(id) {
    const d = HEROES[id], s1 = HEROES.statsAt(id, 1), s15 = HEROES.statsAt(id, 10), s20 = HEROES.statsAt(id, C.HERO_MAX_LEVEL);
    const row = (k, l) => `<tr><td>${I18N.t(l)}</td><td>${s1[k]}</td><td>${s15[k]}</td><td>${s20[k]}</td></tr>`;
    let html = `<div class="info-head"><span class="big-icon">${Art.icon('hero_' + id, d.icon, 'big')}</span><div><h2></h2><span class="muted role"></span></div></div>
      <p class="info-desc"></p>
      <table class="stat-table"><tr><th></th><th>Lv1</th><th>Lv10</th><th>Lv${C.HERO_MAX_LEVEL}</th></tr>
      ${row('maxHp', 'stat_hp')}${row('atk', 'stat_atk')}${row('def', 'stat_def')}${row('as', 'stat_as')}
      <tr><td>${I18N.t('st_range')}</td><td colspan="3">${d.range} • ${I18N.t(d.hitsAir ? 'hits_air' : 'no_air')}</td></tr></table>
      <div class="skill-list">`;
    for (const k of ['s1', 's2', 'ult']) {
      const sk = d.skills[k];
      const cd = Array.isArray(sk.cd) ? sk.cd.join('/') + 's' : `${sk.cd}s → ${HEROES.skillCd(sk, HEROES.SKILL_MAX_LV)}s`;
      html += `<div class="sk"><span class="sk-ic">${Art.ico(`skill_${id}_${k}`, sk.icon)}</span><div><b>${k === 'ult' ? 'ULT' : k.toUpperCase()} • ${escape(I18N.pick(sk.name))}</b>
        <small> (CD ${cd})</small><br><span>${escape(I18N.pick(sk.desc))}</span></div></div>`;
    }
    html += '</div>';
    $('#info-body').innerHTML = html;
    $('#info-body h2').textContent = d.name;
    $('#info-body .role').textContent = I18N.pick(d.role);
    $('#info-body .info-desc').textContent = I18N.pick(d.desc);
    $('#info-overlay').classList.remove('hidden');
  }
  const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('#btn-info-close').onclick = () => $('#info-overlay').classList.add('hidden');
  $('#info-overlay').onclick = (e) => { if (e.target.id === 'info-overlay') $('#info-overlay').classList.add('hidden'); };

  function setName(name) {
    $('#home-name').textContent = name;
    $('#home-avatar').textContent = (name || '?').trim().charAt(0).toUpperCase();
    $('#home-sub').textContent = C.GAME_NAME + ' v' + C.VERSION;
  }

  I18N.onChange(() => showTab(tab));
  Art.onReady(() => showTab(tab));
  return { showTab, setName, renderBattle, get deck() { return deck; }, get map() { return mapSel; } };
})();
