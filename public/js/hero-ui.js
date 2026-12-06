// ============================================================
// js/hero-ui.js — Thanh skill của người điều khiển hero
// Nút: ⚔ Đánh gần nhất (A) • 👑 ưu tiên tướng (Z) • 🏰 ưu tiên nhà/lính (X) • ⟳ đổi mục tiêu (T)
//      S1 (Q) • S2 (W) • Ult (R). Ngoài ra bấm thẳng vào kẻ địch trên map để đánh nó (kiểu MOBA).
// Skill kiểu 'point' (chọn vị trí): bấm lần 1 → ngắm, bấm lần 2 / Esc → huỷ.
// ============================================================
const HeroUI = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#hud-hero');
  let type = null, last = null;
  const KEYS = { s1: 'Q', s2: 'W', ult: 'R' };

  // Bố cục kiểu game MOBA trên điện thoại:
  //   - Dải thông tin: chân dung + level, thanh máu, thanh XP, chỉ số, vàng + 3 ô item + 🛒
  //   - Cụm nút góc phải: nút ĐÁNH to ở góc, 3 skill xếp vòng quanh, 3 nút chọn mục tiêu nhỏ
  //   - Joystick ảo góc trái (chỉ hiện trên màn cảm ứng) — xem #joystick trong index.html
  function build(heroType) {
    type = heroType;
    const d = HEROES[type];
    root.innerHTML = `
      <div class="hh-info">
        <div class="hh-portrait"><span class="hh-img"></span><b class="hh-lv">1</b></div>
        <div class="hh-bars">
          <div class="hh-name"><b>${d.name}</b> <span class="pts"></span><span class="dead"></span></div>
          <div class="hh-hp"><i></i><span></span></div>
          <div class="xp-bar"><i></i><span></span></div>
          <div class="hh-stats"></div>
        </div>
        <div class="hh-shop">
          <span class="gold-box">${Art.ico('gold', '🪙', 'ico-inline')} <b class="gold-val">0</b></span>
          <span class="item-slots">${Array.from({ length: ITEMS.SLOTS }, (_, i) => `<span class="islot" data-i="${i}"></span>`).join('')}</span>
          <button class="shop-btn" data-act="shop" title="Shop (B)">${Art.ico('shop', '🛒')}<i class="shop-dot"></i></button>
        </div>
      </div>
      <div class="cluster">
        <button class="hbtn tgt t1" data-act="t-hero"><span class="ic">${Art.ico('target_hero', '👑')}</span><span class="k">Z</span></button>
        <button class="hbtn tgt t2" data-act="t-struct"><span class="ic">${Art.ico('target_struct', '🏰')}</span><span class="k">X</span></button>
        <button class="hbtn tgt t3" data-act="next"><span class="ic">${Art.ico('next_target', '⟳')}</span><span class="k">T</span></button>
        <button class="hbtn atk" data-act="attack"><span class="ic">${Art.ico('attack', '⚔️')}</span><span class="k">A</span></button>
        ${['s1', 's2', 'ult'].map((s) => `
          <div class="skill-wrap sw-${s}" data-slot="${s}">
            <button class="hbtn skill ${s}" data-skill="${s}">
              <span class="ic">${Art.ico(`skill_${type}_${s}`, d.skills[s].icon)}</span><span class="k">${KEYS[s]}</span>
              <span class="cd"></span><span class="lvl"></span>
            </button>
            <button class="hbtn up" data-up="${s}">+</button>
          </div>`).join('')}
      </div>`;
    root.querySelector('.hh-img').innerHTML = Art.icon('hero_' + MAPS.heroSkin(Game.map.id, type), Art.icon('hero_' + type, d.icon, 'tiny'), 'tiny');
    root.querySelector('[data-act=shop]').onclick = () => toggleShop();
    root.querySelector('[data-act=attack]').onclick = () => Game.heroAttack();
    root.querySelector('[data-act=t-hero]').onclick = () => Game.heroAttack('hero');
    root.querySelector('[data-act=t-struct]').onclick = () => Game.heroAttack('struct');
    root.querySelector('[data-act=next]').onclick = () => Net.send('input', { kind: 'hero_next_target' });
    root.querySelectorAll('[data-skill]').forEach((b) => (b.onclick = () => Game.heroSkill(b.dataset.skill)));
    root.querySelectorAll('[data-up]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      Net.send('input', { kind: 'hero_upgrade', slot: b.dataset.up });
    }));
    applyText();
  }

  function applyText() {
    if (!type) return;
    const d = HEROES[type];
    root.querySelector('[data-act=attack]').title = I18N.t('attack') + ' (A)';
    const nx = root.querySelector('[data-act=next]');
    if (nx) nx.title = I18N.t('next_target') + ' (T)';
    root.querySelector('[data-act=t-hero]').title = I18N.t('target_hero') + ' (Z)';
    root.querySelector('[data-act=t-struct]').title = I18N.t('target_struct') + ' (X)';
    root.querySelectorAll('[data-skill]').forEach((b) => {
      const sk = d.skills[b.dataset.skill];
      b.title = `${I18N.pick(sk.name)} (${KEYS[b.dataset.skill]}) — ${I18N.pick(sk.desc)}`;
    });
    root.querySelectorAll('[data-up]').forEach((b) => (b.title = I18N.t('upgrade')));
  }

  // ---------- Cửa hàng ----------
  const shop = $('#shop-panel');
  function toggleShop(open = !shop.classList.contains('open')) {
    shop.classList.toggle('open', open);
    if (open) renderShop();
  }
  function renderShop() {
    const h = last;
    if (!h) return;
    const items = h.items || [];
    const full = items.length >= ITEMS.SLOTS;
    shop.innerHTML = `<div class="shop-head"><b>${Art.ico('shop', '🛒', 'ico-inline')} ${I18N.t('shop')}</b>
      <span>${Art.ico('gold', '🪙', 'ico-inline')} <b>${h.gold}</b></span><button class="btn small ghost shop-x">✕</button></div>
      <small class="muted">${I18N.t('shop_hint', { n: ITEMS.SLOTS })}</small>`;
    for (const id of ITEMS.list) {
      const d = ITEMS[id];
      const cur = items.find((x) => x[0] === id);
      const tier = cur ? cur[1] : 0, max = d.tiers.length;
      const cost = ITEMS.nextCost(id, tier);
      const ok = ITEMS.canBuy(items, h.gold, id);
      const nowV = tier ? ITEMS.label(id, d.tiers[tier - 1].val) : '—';
      const nextV = cost != null ? ITEMS.label(id, d.tiers[tier].val) : '';
      const row = document.createElement('div');
      row.className = 'shop-item' + (ok ? ' can' : '') + (cost == null ? ' maxed' : '');
      row.innerHTML = `<span class="si-ic">${Art.ico('item_' + id, d.icon)}</span>
        <div class="si-info"><b></b> <span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('')}</span><br>
        <small>${I18N.t('stat_' + (d.stat === 'speed' ? 'speed' : d.stat))}: ${nowV}${nextV ? ' → <b>' + nextV + '</b>' : ''}</small></div>
        <button class="btn small ${ok ? 'primary' : ''}" ${ok ? '' : 'disabled'}>${cost == null ? 'MAX' :
          `${Art.ico('gold', '🪙', 'ico-inline')} ${cost}<br><small>${I18N.t(tier ? 'upgrade' : (full ? 'slots_full' : 'buy'))}</small>`}</button>`;
      row.querySelector('.si-info b').textContent = I18N.pick(d.name);
      row.querySelector('button').onclick = () => { Net.send('input', { kind: 'hero_buy', item: id }); Sfx.play('click'); };
      shop.appendChild(row);
    }
    shop.querySelector('.shop-x').onclick = () => toggleShop(false);
  }
  document.addEventListener('keydown', (e) => {
    if (!type || document.activeElement.tagName === 'INPUT' || !Game.running) return;
    if (e.key.toLowerCase() === 'b') toggleShop();
  });

  function update(h, aim) {
    if (!type || !h) return;
    const prevGold = last && last.gold, prevItems = last && JSON.stringify(last.items);
    last = h;
    // vàng + ô item + chấm đỏ trên nút shop khi mua / nâng được
    root.querySelector('.gold-val').textContent = h.gold;
    root.querySelectorAll('.islot').forEach((el, i) => {
      const it = (h.items || [])[i];
      el.innerHTML = it ? `${Art.ico('item_' + it[0], ITEMS[it[0]].icon)}<i class="lv">${ITEMS[it[0]].tiers.length > 1 ? it[1] : ''}</i>` : '';
      el.classList.toggle('filled', !!it);
      el.title = it ? `${I18N.pick(ITEMS[it[0]].name)} (${it[1]})` : '';
    });
    root.querySelector('.shop-dot').classList.toggle('show', ITEMS.anyAffordable(h.items || [], h.gold));
    if (shop.classList.contains('open') && (prevGold !== h.gold || prevItems !== JSON.stringify(h.items))) renderShop();
    const d = HEROES[type];
    root.querySelector('.hh-lv').textContent = h.lv;
    const hp = root.querySelector('.hh-hp');
    hp.querySelector('i').style.width = Math.max(0, (h.hp / h.maxHp) * 100) + '%';
    hp.querySelector('span').textContent = `${h.hp} / ${h.maxHp}`;
    const xp = root.querySelector('.xp-bar');
    xp.querySelector('i').style.width = (h.xpNeed ? Math.min(100, (h.xp / h.xpNeed) * 100) : 100) + '%';
    xp.querySelector('span').textContent = h.xpNeed ? `XP ${h.xp} / ${h.xpNeed}` : 'MAX';
    root.querySelector('.hh-stats').innerHTML =
      `<span title="${I18N.t('stat_atk')}">⚔ ${h.atk}</span> <span title="${I18N.t('stat_def')}">🛡 ${h.def}</span> <span title="${I18N.t('stat_as')}">⚡ ${h.as}</span>`;
    root.querySelector('.hh-name .pts').textContent = h.pts > 0 ? '+' + h.pts : '';
    root.querySelector('.hh-name .pts').title = I18N.t('skill_points', { n: h.pts });
    root.querySelector('.hh-name .dead').textContent = h.alive ? '' : I18N.t('respawn_in', { n: h.rs });
    root.classList.toggle('is-dead', !h.alive);
    for (const s of ['s1', 's2', 'ult']) {
      const wrap = root.querySelector(`[data-slot=${s}]`);
      const btn = wrap.querySelector('[data-skill]');
      const lv = h.sk[s];
      const cd = h.cd[s];
      const godkRecast = type === 'godk' && s === 's2' && h.mark;
      const ready = lv > 0 && (cd <= 0 || godkRecast) && h.alive;
      btn.classList.toggle('locked', lv <= 0);
      btn.classList.toggle('ready', ready);
      btn.classList.toggle('aiming', !!(aim && aim.kind === 'skill' && aim.slot === s) || h.cast === s);
      btn.classList.toggle('recast', !!godkRecast);
      btn.querySelector('.cd').textContent = lv > 0 && cd > 0 && !godkRecast ? Math.ceil(cd) : '';
      const maxLv = s === 'ult' ? 3 : HEROES.SKILL_MAX_LV;
      btn.querySelector('.lvl').innerHTML = Array.from({ length: maxLv }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      if (s === 'ult' && lv <= 0) btn.title = I18N.pick(d.skills.ult.name) + ' — ' + I18N.t('ult_unlock', { lv: HEROES.ULT_LEVELS[0] });
      const up = wrap.querySelector('[data-up]');
      up.style.visibility = s !== 'ult' && h.pts > 0 && lv < HEROES.SKILL_MAX_LV ? 'visible' : 'hidden';
    }
  }

  function reset() { type = null; root.innerHTML = ''; shop.classList.remove('open'); shop.innerHTML = ''; last = null; }
  I18N.onChange(applyText);
  Art.onReady(() => { if (type) build(type); });
  return { build, update, reset, get hero() { return last; } };
})();
