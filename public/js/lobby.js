// ============================================================
// js/lobby.js — Vẽ danh sách phòng và phòng chờ (4 vị trí)
// ============================================================
const Lobby = (() => {
  const $ = (s) => document.querySelector(s);
  let lastRooms = [];
  let lastRoom = null;
  let myId = null;
  let countdown = 0;

  function renderRoomList(rooms = lastRooms) {
    lastRooms = rooms;
    const ul = $('#room-list');
    ul.innerHTML = '';
    if (!rooms.length) {
      ul.innerHTML = `<li class="empty">${I18N.t('no_rooms')}</li>`;
      return;
    }
    for (const r of rooms) {
      const li = document.createElement('li');
      const canJoin = r.status === 'lobby' && r.count < 4;
      li.innerHTML = `
        <span class="room-code">${r.code}</span>
        <span class="muted host"></span>
        <span>${I18N.t('players_count', { n: r.count })}</span>
        <span class="pill ${r.status}">${I18N.t('status_' + r.status)}</span>
        <button class="btn small" ${canJoin ? '' : 'disabled'}>${I18N.t('join')}</button>`;
      li.querySelector('.host').textContent = I18N.t('host', { name: r.host });
      li.querySelector('button').onclick = () => Net.send('room_join', { code: r.code });
      ul.appendChild(li);
    }
  }

  function renderRoom(state = lastRoom, me = myId) {
    if (!state) return;
    lastRoom = state; myId = me;
    $('#lbl-room-code').textContent = state.code;
    const mine = state.members.find((m) => m.id === myId);

    document.querySelectorAll('.slot').forEach((el) => {
      const slot = el.dataset.slot;
      const role = GAME_CONFIG.roleOfSlot(slot);
      const who = state.members.find((m) => m.slot === slot);
      el.className = 'slot ' + (who ? 'filled' : 'empty') + (who && who.id === myId ? ' me' : '') + (who && who.ready ? ' ready' : '');
      el.innerHTML = `
        <div class="slot-role">${role === 'cmd' ? '🃏' : '🦸'} ${I18N.t('role_' + role)}</div>
        <div class="slot-name"></div>
        <div class="slot-state"></div>`;
      const nameEl = el.querySelector('.slot-name');
      const stEl = el.querySelector('.slot-state');
      if (who) {
        nameEl.textContent = who.name + (who.id === myId ? ' ' + I18N.t('you_tag') : '') + (who.connected ? '' : ` (${I18N.t('offline')})`);
        stEl.textContent = who.ready ? '✔ ' + I18N.t('is_ready') : I18N.t('not_ready');
        if (role === 'hero') el.appendChild(heroPicker(who, who.id === myId && state.status === 'lobby'));
      } else {
        nameEl.textContent = role === 'hero' ? '🤖 ' + I18N.t('hero_ai_random') : I18N.t('slot_empty');
        if (state.status === 'lobby') {
          const b = document.createElement('button');
          b.className = 'btn small';
          b.textContent = I18N.t('slot_take');
          b.onclick = () => Net.send('slot_pick', { slot });
          stEl.appendChild(b);
        }
      }
    });

    const btn = $('#btn-ready');
    btn.textContent = mine && mine.ready ? I18N.t('unready') : I18N.t('ready');
    btn.classList.toggle('primary', !(mine && mine.ready));
    btn.onclick = () => Net.send('ready', { value: !(mine && mine.ready) });

    const hasCmds = ['blue_cmd', 'red_cmd'].every((s) => state.members.some((m) => m.slot === s));
    $('#start-status').textContent =
      countdown > 0 ? I18N.t('starting_in', { n: countdown }) : !hasCmds ? I18N.t('need_cmds') : I18N.t('wait_ready');
  }

  // Chọn tướng (chỉ người ở ô Hero). null = ngẫu nhiên
  function heroPicker(who, editable) {
    const wrap = document.createElement('div');
    wrap.className = 'hero-pick';
    const opts = [null, ...HEROES.list];
    for (const id of opts) {
      if (!editable && id !== who.hero) continue;
      const b = document.createElement(editable ? 'button' : 'div');
      b.className = 'hero-opt' + (who.hero === id ? ' sel' : '');
      const d = id && HEROES[id];
      b.innerHTML = `<span class="hi">${d ? Art.icon('hero_' + id, d.icon) : '🎲'}</span><span class="hn"></span>`;
      b.querySelector('.hn').textContent = d ? d.name : I18N.t('hero_random');
      if (d) b.title = I18N.pick(d.role) + ' — ' + I18N.pick(d.desc);
      if (editable) b.onclick = () => Net.send('hero_pick', { hero: id });
      wrap.appendChild(b);
    }
    if (editable && who.hero) {
      const d = HEROES[who.hero], s = HEROES.statsAt(who.hero, 1);
      const info = document.createElement('div');
      info.className = 'hero-info';
      info.textContent = `${I18N.pick(d.role)} • ❤ ${s.maxHp} ⚔ ${s.atk} 🛡 ${s.def} ⚡ ${s.as} — ${I18N.pick(d.desc)}`;
      wrap.appendChild(info);
    }
    return wrap;
  }

  function setCountdown(n) { countdown = n; renderRoom(); }

  I18N.onChange(() => { renderRoomList(); renderRoom(); });
  Art.onReady(() => renderRoom());

  return { renderRoomList, renderRoom, setCountdown, get room() { return lastRoom; } };
})();
