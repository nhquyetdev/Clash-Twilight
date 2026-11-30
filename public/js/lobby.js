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
      } else {
        nameEl.textContent = role === 'hero' ? '🤖 ' + I18N.t('slot_ai') : I18N.t('slot_empty');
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

  function setCountdown(n) { countdown = n; renderRoom(); }

  I18N.onChange(() => { renderRoomList(); renderRoom(); });

  return { renderRoomList, renderRoom, setCountdown, get room() { return lastRoom; } };
})();
