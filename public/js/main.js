// ============================================================
// js/main.js — Nối các màn hình với mạng
// ============================================================
(() => {
  const $ = (s) => document.querySelector(s);
  let myId = null;
  let inMatch = false;

  // ---------- Màn hình ----------
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    if (id === 'screen-room') Chat.mount($('#room-chat-host'));
    if (id === 'screen-game') Chat.mount($('#game-chat-host'));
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

  $('#btn-settings').onclick = () => {
    $('#inp-name-settings').value = localStorage.getItem('rc_name') || '';
    $('#settings-overlay').classList.remove('hidden');
  };
  $('#btn-settings-close').onclick = () => {
    const n = $('#inp-name-settings').value.trim();
    if (n && n !== localStorage.getItem('rc_name')) {
      localStorage.setItem('rc_name', n);
      Net.send('set_name', { name: n });
      $('#lbl-me').textContent = n;
    }
    $('#settings-overlay').classList.add('hidden');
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
    Net.connect(name);
  }
  $('#btn-play').onclick = play;
  $('#inp-name').addEventListener('keydown', (e) => e.key === 'Enter' && play());

  // ---------- Sảnh ----------
  $('#btn-create').onclick = () => Net.send('room_create');
  $('#btn-join').onclick = () => {
    const code = $('#inp-code').value.trim().toUpperCase();
    if (code) Net.send('room_join', { code });
  };
  $('#inp-code').addEventListener('keydown', (e) => e.key === 'Enter' && $('#btn-join').click());
  $('#btn-refresh').onclick = () => Net.send('room_list');
  $('#btn-leave').onclick = () => { Net.send('room_leave'); Chat.clear(); };

  // ---------- Tin nhắn từ server ----------
  Net.on('welcome', (m) => {
    myId = m.id;
    $('#lbl-me').textContent = m.name;
    if (!Lobby.room && !inMatch) show('screen-lobby');
  });

  Net.on('room_list', (m) => {
    Lobby.renderRoomList(m.rooms);
    if (!inMatch) show('screen-lobby');
  });

  Net.on('room_state', (m) => {
    if (!m.members.some((x) => x.id === myId)) return;
    Lobby.renderRoom(m, myId);
    if (m.status !== 'playing' && !inMatch && $('#result-overlay').classList.contains('hidden')) show('screen-room');
  });

  Net.on('countdown', (m) => Lobby.setCountdown(m.n));

  Net.on('match_start', (m) => {
    inMatch = true;
    Lobby.setCountdown(0);
    $('#result-overlay').classList.add('hidden');
    show('screen-game');
    Game.start(m);
  });

  Net.on('snap', (m) => inMatch && Game.onSnap(m));
  Net.on('ev', (m) => inMatch && Game.onEvent(m));

  Net.on('match_end', (m) => {
    inMatch = false;
    Game.stop();
    const my = Game.team;
    const title = m.winner === 'draw' ? I18N.t('draw') : m.winner === my ? I18N.t('win') : I18N.t('lose');
    $('#result-title').textContent = title;
    $('#result-title').className = m.winner === 'draw' ? '' : m.winner === my ? 'win' : 'lose';
    $('#result-detail').textContent =
      I18N.t('reason_' + m.reason) + ' ' + I18N.t('result_towers', { b: m.blue.alive, r: m.red.alive });
    $('#result-overlay').classList.remove('hidden');
  });
  $('#btn-result-ok').onclick = () => { $('#result-overlay').classList.add('hidden'); show('screen-room'); Lobby.renderRoom(); };

  Net.on('error', (m) => toast(I18N.t(m.key)));

  // Enter khi đang chơi → focus ô chat
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && inMatch && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); Chat.focus(); }
  });

  // Có tên sẵn → vào thẳng (tiện khi reload trang giữa trận)
  if (localStorage.getItem('rc_name') && localStorage.getItem('rc_token')) play();
})();
