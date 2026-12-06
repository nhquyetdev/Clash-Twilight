// ============================================================
// js/cards-ui.js — Tay bài + thanh elixir của người thả quân
// Chọn thẻ: bấm thẻ (hoặc phím 1–4) rồi bấm bản đồ, hoặc kéo thẻ thả lên bản đồ.
// ============================================================
const CardsUI = (() => {
  const C = GAME_CONFIG;
  const { CARDS } = CARDS_DATA;
  const $ = (s) => document.querySelector(s);
  const handEl = $('#card-hand');
  let hand = [], next = null, elixir = 0;
  let selected = -1;
  let drag = null;
  let lastSig = '';
  let cd = 0, chaos = false;

  // vạch chia elixir
  const ticks = $('#elixir-ticks');
  ticks.innerHTML = '';
  for (let i = 1; i < C.ELIXIR_MAX; i++) {
    const d = document.createElement('i');
    d.style.left = (i / C.ELIXIR_MAX) * 100 + '%';
    if (i % 5 === 0) d.className = 'big';
    ticks.appendChild(d);
  }

  function render() {
    handEl.innerHTML = '';
    hand.forEach((id, i) => {
      const c = CARDS[id];
      const el = document.createElement('div');
      el.className = 'card-slot' + (i === selected ? ' sel' : '') + (elixir < c.cost ? ' poor' : '') + ' t-' + c.type;
      el.innerHTML = `<div class="c-icon">${Art.icon(id, c.icon)}</div><div class="c-name"></div><div class="c-cost">${c.cost}</div><div class="c-key">${i + 1}</div>`;
      el.querySelector('.c-name').textContent = c.name;
      el.title = `${c.name} (${c.cost}) — ${I18N.pick(c.desc)}`;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); select(i); drag = { i, moved: false }; });
      handEl.appendChild(el);
    });
    if (next) {
      const n = document.createElement('div');
      n.className = 'card-next';
      n.innerHTML = `<small>${I18N.t('next_card')}</small><div class="next-icon">${Art.icon(next, CARDS[next].icon)}</div>`;
      handEl.appendChild(n);
    }
  }

  function select(i) {
    selected = selected === i && !drag ? -1 : i;
    if (selected >= 0) Game.setAim({ kind: 'card', card: hand[selected], idx: selected });
    else Game.setAim(null);
    render();
  }

  // Kéo thẻ lên bản đồ
  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    const canvas = $('#game-canvas'), r = canvas.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      Game.pointerAt(e.clientX, e.clientY, true);
    }
  });

  function update(snap, me, team) {
    elixir = snap.elixir[team];
    $('#elixir-fill').style.width = (elixir / C.ELIXIR_MAX) * 100 + '%';
    chaos = snap.phase === 'chaos';
    $('#elixir-text').textContent = chaos ? '∞ CHAOS' : Math.floor(elixir) + ' / ' + C.ELIXIR_MAX;
    $('#elixir-bar').classList.toggle('fast', snap.phase === 'double');
    $('#elixir-bar').classList.toggle('chaos', chaos);
    // Chaos: hồi giữa 2 lần thả
    cd = me && me.cd ? me.cd : 0;
    handEl.classList.toggle('cooling', cd > 0);
    handEl.dataset.cd = cd > 0 ? cd.toFixed(1) : '';
    if (!me) return;
    const changed = me.hand.join() !== hand.join() || me.next !== next;
    const sig = me.hand.map((id) => (elixir >= CARDS[id].cost ? 1 : 0)).join('');
    const poorChanged = sig !== lastSig; lastSig = sig;
    if (changed) {
      const selId = hand[selected];
      hand = me.hand.slice(); next = me.next;
      if (selected >= 0 && hand[selected] !== selId) { selected = -1; Game.setAim(null); }
    }
    if (changed || poorChanged) render();
  }

  function deselect() { selected = -1; render(); }
  function key(n) { if (n >= 0 && n < hand.length) { drag = null; select(n); } }
  function reset() { hand = []; next = null; selected = -1; handEl.innerHTML = ''; }
  I18N.onChange(render);
  Art.onReady(render);

  return { update, deselect, key, reset, get elixir() { return elixir; }, get cooldown() { return cd; } };
})();
