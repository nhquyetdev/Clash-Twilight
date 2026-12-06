// ============================================================
// js/main.js — Nối các màn hình với mạng
// Luồng: nhập tên → MÀN CHÍNH (tab) → bấm Chơi → danh sách phòng → phòng chờ → trận → kết quả
// ============================================================
(() => {
  const $ = (s) => document.querySelector(s);
  let myId = null;
  let inMatch = false;
  let inRoom = false;
  let current = 'screen-name';

  // Màn cảm ứng → hiện joystick ảo cho hero
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  // ---------- Màn hình ----------
  function show(id) {
    current = id;
    document.body.classList.toggle('in-match', id === 'screen-game');
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    if (id === 'screen-room') Chat.mount($('#room-chat-host'));
    if (id === 'screen-game') Chat.mount($('#game-chat-host'));
    if (id === 'screen-home') Home.renderBattle();
    $('#btn-leave-match').style.display = inMatch ? '' : 'none';
  }

  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- Ngôn ngữ / cài đặt ----------
  $('#game-title').textContent = GAME_CONFIG.GAME_NAME;
  document.title = GAME_CONFIG.GAME_NAME;
  $('#sel-lang').value = I18N.lang;
  $('#sel-lang').onchange = (e) => I18N.setLang(e.target.value);
  I18N.apply();

  $('#sel-dock').value = localStorage.getItem('rc_dock') || 'auto';
  $('#sel-dock').onchange = (e) => { localStorage.setItem('rc_dock', e.target.value); if (Game.running) Game.resize(); };
  $('#inp-volume').value = Sfx.volume;
  $('#vol-val').textContent = Sfx.volume + '%';
  $('#inp-volume').oninput = (e) => { Sfx.setVolume(e.target.value); $('#vol-val').textContent = Sfx.volume + '%'; };
  $('#inp-volume').onchange = () => Sfx.play('level');

  $('#game-settings').onclick = () => $('#btn-settings').click();
  $('#btn-settings').onclick = () => {
    $('#inp-name-settings').value = localStorage.getItem('rc_name') || '';
    $('#btn-leave-match').style.display = inMatch ? '' : 'none';
    $('#settings-overlay').classList.remove('hidden');
  };
  $('#btn-settings-close').onclick = () => {
    const n = $('#inp-name-settings').value.trim();
    if (n && n !== localStorage.getItem('rc_name')) {
      localStorage.setItem('rc_name', n);
      Net.send('set_name', { name: n });
      $('#lbl-me').textContent = n;
      Home.setName(n);
    }
    $('#settings-overlay').classList.add('hidden');
  };
  // Rời trận giữa chừng (nếu cả đội rời → đội đó thua)
  $('#btn-leave-match').onclick = () => {
    if (!confirm(I18N.t('leave_match_confirm'))) return;
    Net.send('room_leave');
    inMatch = false; inRoom = false;
    Game.stop();
    $('#settings-overlay').classList.add('hidden');
    Chat.clear();
    show('screen-lobby');
  };

  // ---------- Trạng thái kết nối ----------
  Net.onStatus((s) => {
    const el = $('#conn-status');
    el.className = 'conn ' + s;
    el.dataset.i18n = 'conn_' + s;
    el.textContent = I18N.t('conn_' + s);
  });

  // ---------- Màn nhập tên ----------
  $('#inp-name').value = localStorage.getItem('rc_name') || '';
  function play() {
    const name = $('#inp-name').value.trim() || 'Player' + Math.floor(Math.random() * 1000);
    localStorage.setItem('rc_name', name);
    $('#lbl-me').textContent = name;
    Home.setName(name);
    Net.connect(name);
  }
  $('#btn-play').onclick = play;
  $('#inp-name').addEventListener('keydown', (e) => e.key === 'Enter' && play());

  // ---------- Màn chính ----------
  $('#btn-home-play').onclick = () => { Sfx.play('click'); Net.send('room_list'); show('screen-lobby'); };
  $('#btn-lobby-back').onclick = () => show('screen-home');

  // ---------- Sảnh ----------
  $('#btn-create').onclick = () => Net.send('room_create', { map: Home.map });
  $('#btn-join').onclick = () => {
    const code = $('#inp-code').value.trim().toUpperCase();
    if (code) Net.send('room_join', { code });
  };
  $('#inp-code').addEventListener('keydown', (e) => e.key === 'Enter' && $('#btn-join').click());
  $('#btn-refresh').onclick = () => Net.send('room_list');
  $('#btn-leave').onclick = () => { Net.send('room_leave'); inRoom = false; Chat.clear(); show('screen-lobby'); };

  // ---------- Tin nhắn từ server ----------
  Net.on('welcome', (m) => {
    myId = m.id;
    $('#lbl-me').textContent = m.name;
    Home.setName(m.name);
    Net.send('deck_set', { deck: Home.deck });
    if (!inRoom && !inMatch && (current === 'screen-name')) show('screen-home');
  });

  Net.on('room_list', (m) => Lobby.renderRoomList(m.rooms));

  Net.on('room_state', (m) => {
    if (!m.members.some((x) => x.id === myId)) return;
    inRoom = true;
    Lobby.renderRoom(m, myId);
    if (m.status !== 'playing' && !inMatch && $('#result-overlay').classList.contains('hidden')) show('screen-room');
  });

  Net.on('countdown', (m) => { Lobby.setCountdown(m.n); if (m.n > 0) Sfx.play('click'); });

  Net.on('match_start', (m) => {
    inMatch = true; inRoom = true;
    Lobby.setCountdown(0);
    $('#result-overlay').classList.add('hidden');
    show('screen-game');
    Game.start(m);
  });

  Net.on('snap', (m) => inMatch && Game.onSnap(m));
  Net.on('ev', (m) => inMatch && Game.onEvent(m));

  Net.on('match_end', (m) => {
    if (!inMatch) return;
    inMatch = false;
    const my = Game.team;
    Game.stop();
    const title = m.winner === 'draw' ? I18N.t('draw') : m.winner === my ? I18N.t('win') : I18N.t('lose');
    $('#result-title').textContent = title;
    $('#result-title').className = m.winner === 'draw' ? '' : m.winner === my ? 'win' : 'lose';
    const mm = Math.floor(m.time / 60), ss = String(m.time % 60).padStart(2, '0');
    $('#result-detail').textContent = `${I18N.t('reason_' + m.reason)} ${I18N.t('result_towers', { b: m.blue.alive, r: m.red.alive })} • ⏱ ${mm}:${ss}`;
    renderStats(m, my);
    $('#result-overlay').classList.remove('hidden');
    Sfx.play(m.winner === my ? 'win' : 'lose');
  });

  // Bảng thống kê sau trận
  function renderStats(m, my) {
    const tb = $('#result-stats');
    tb.innerHTML = '';
    if (!m.stats) return;
    const rows = [
      ['st_towers_destroyed', 'towersDestroyed'], ['st_tower_dmg', 'towerDmg'], ['st_elixir_used', 'elixir'],
      ['st_deployed', 'deployed'], ['st_unit_kills', 'unitKills'], ['st_hero_kills', 'heroKills'],
      ['st_hero_deaths', 'heroDeaths'], ['st_hero_dmg', 'heroDmg'],
    ];
    const hero = (t) => m.heroes ? `${HEROES[m.heroes[t].type].icon} Lv${m.heroes[t].lv}` : '';
    const head = document.createElement('tr');
    head.innerHTML = `<th></th><th class="blue">${I18N.t('team_blue')}${my === 'blue' ? ' ★' : ''}<br><small>${hero('blue')}</small></th>` +
      `<th class="red">${I18N.t('team_red')}${my === 'red' ? ' ★' : ''}<br><small>${hero('red')}</small></th>`;
    tb.appendChild(head);
    for (const [label, key] of rows) {
      const b = m.stats.blue[key], r = m.stats.red[key];
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${I18N.t(label)}</td><td class="${b > r ? 'best' : ''}">${b}</td><td class="${r > b ? 'best' : ''}">${r}</td>`;
      tb.appendChild(tr);
    }
  }
  $('#btn-result-ok').onclick = () => { $('#result-overlay').classList.add('hidden'); if (inRoom) { show('screen-room'); Lobby.renderRoom(); } else show('screen-lobby'); };

  Net.on('error', (m) => toast(I18N.t(m.key)));

  // ---------- Chat trong trận: ngăn kéo gọn + dòng tin nổi trên map ----------
  let unread = 0;
  const wrap = $('#game-wrap');
  function setChatOpen(open) {
    wrap.classList.toggle('chat-open', open);
    if (open) { unread = 0; Chat.focus(); }
    $('#chat-badge').textContent = unread; $('#chat-badge').classList.toggle('show', unread > 0);
  }
  $('#chat-toggle').onclick = () => setChatOpen(!wrap.classList.contains('chat-open'));
  Chat.onClose(() => inMatch && setChatOpen(false));
  Chat.onAdd((m) => {
    if (!inMatch || wrap.classList.contains('chat-open') || m.scope === 'sys') return;
    unread++; setChatOpen(false);
    const d = document.createElement('div');
    if (m.scope === 'team') d.className = 'team';
    const b = document.createElement('b'); b.className = m.team || ''; b.textContent = m.name + ': ';
    d.append(b, m.text);
    const feed = $('#chat-feed');
    feed.appendChild(d);
    while (feed.children.length > 4) feed.firstChild.remove();
    setTimeout(() => d.classList.add('fade'), 5000);
    setTimeout(() => d.remove(), 6000);
  });
  // Enter khi đang chơi → mở chat
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && inMatch && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); setChatOpen(true); }
  });

  Home.showTab('battle');
  // Có tên sẵn → vào thẳng (tiện khi reload trang giữa trận)
  if (localStorage.getItem('rc_name') && localStorage.getItem('rc_token')) play();
})();
