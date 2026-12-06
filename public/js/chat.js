// ============================================================
// js/chat.js — Khung chat (kênh Tất cả / Đội). Một khung duy nhất,
// được "dời" giữa phòng chờ và màn chơi bằng Chat.mount(hostEl).
// ============================================================
const Chat = (() => {
  let scope = 'all';
  const el = document.createElement('div');
  el.className = 'chat';
  el.innerHTML = `
    <div class="chat-head">
      <b data-i18n="chat"></b>
      <div class="chat-tabs">
        <button class="chat-tab active" data-scope="all" data-i18n="chat_all"></button>
        <button class="chat-tab" data-scope="team" data-i18n="chat_team"></button>
      </div>
    </div>
    <ul class="chat-log"></ul>
    <form class="chat-form">
      <input class="chat-input" maxlength="${GAME_CONFIG.CHAT_MAX_LEN}" autocomplete="off">
    </form>
    <small class="muted chat-hint" data-i18n="chat_tab_hint"></small>`;
  const log = el.querySelector('.chat-log');
  const input = el.querySelector('.chat-input');

  function setScope(s) {
    scope = s;
    el.querySelectorAll('.chat-tab').forEach((b) => b.classList.toggle('active', b.dataset.scope === s));
    el.classList.toggle('team-mode', s === 'team');
    input.placeholder = `[${I18N.t(s === 'team' ? 'chat_team' : 'chat_all')}] ${I18N.t('chat_ph')}`;
  }

  el.querySelectorAll('.chat-tab').forEach((b) => (b.onclick = () => setScope(b.dataset.scope)));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); setScope(scope === 'all' ? 'team' : 'all'); }
    if (e.key === 'Escape') { input.blur(); closeFns.forEach((fn) => fn()); }
    e.stopPropagation(); // không để phím chat ảnh hưởng game
  });
  el.querySelector('.chat-form').onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    Net.send('chat', { scope, text });
    input.value = '';
  };

  function add(m) {
    const li = document.createElement('li');
    if (m.scope === 'sys') {
      li.className = 'sys';
      li.textContent = '• ' + I18N.t(m.key, m.params);
    } else {
      li.className = (m.team || '') + (m.scope === 'team' ? ' team-msg' : '');
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = m.scope === 'team' ? `[${I18N.t('chat_team')}]` : `[${I18N.t('chat_all')}]`;
      const nm = document.createElement('b');
      nm.textContent = m.name + ': ';
      const tx = document.createElement('span');
      tx.textContent = m.text; // textContent → chống chèn HTML
      li.append(tag, ' ', nm, tx);
    }
    log.appendChild(li);
    addFns.forEach((fn) => fn(m));
    while (log.children.length > 120) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  const addFns = [], closeFns = [];
  Net.on('chat', add);
  I18N.onChange(() => { I18N.apply(el); setScope(scope); });

  function mount(host) { host.appendChild(el); I18N.apply(el); setScope(scope); log.scrollTop = log.scrollHeight; }
  function focus() { input.focus(); }
  function clear() { log.innerHTML = ''; }

  return { mount, focus, clear, add, onAdd: (fn) => addFns.push(fn), onClose: (fn) => closeFns.push(fn) };
})();
