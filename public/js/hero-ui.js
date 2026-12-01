// ============================================================
// js/hero-ui.js — Thanh skill của người điều khiển hero
// Nút: ⚔ Đánh (A) • S1 (Q) • S2 (W) • Ult (R) • 🎯 đổi mục tiêu (T, chỉ tướng đánh xa)
// Skill kiểu 'point' (chọn vị trí): bấm lần 1 → ngắm, bấm lần 2 / Esc → huỷ.
// ============================================================
const HeroUI = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#hud-hero');
  let type = null, last = null;
  const KEYS = { s1: 'Q', s2: 'W', ult: 'R' };

  function build(heroType) {
    type = heroType;
    const d = HEROES[type];
    root.innerHTML = `
      <div class="hero-stats"></div>
      <div class="skill-row">
        <button class="hbtn atk" data-act="attack"><span class="ic">⚔️</span><span class="k">A</span><span class="lb"></span></button>
        ${['s1', 's2', 'ult'].map((s) => `
          <div class="skill-wrap" data-slot="${s}">
            <button class="hbtn up" data-up="${s}">+</button>
            <button class="hbtn skill ${s}" data-skill="${s}">
              <span class="ic">${d.skills[s].icon}</span><span class="k">${KEYS[s]}</span>
              <span class="cd"></span><span class="lvl"></span>
            </button>
          </div>`).join('')}
        ${d.ranged ? '<button class="hbtn small-btn" data-act="next"><span class="ic">🎯</span><span class="k">T</span></button>' : ''}
      </div>`;
    root.querySelector('[data-act=attack]').onclick = () => Game.heroAttack();
    const nx = root.querySelector('[data-act=next]');
    if (nx) nx.onclick = () => Net.send('input', { kind: 'hero_next_target' });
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
    root.querySelector('[data-act=attack] .lb').textContent = I18N.t('attack');
    root.querySelector('[data-act=attack]').title = I18N.t('attack') + ' (A)';
    const nx = root.querySelector('[data-act=next]');
    if (nx) nx.title = I18N.t('next_target') + ' (T)';
    root.querySelectorAll('[data-skill]').forEach((b) => {
      const sk = d.skills[b.dataset.skill];
      b.title = `${I18N.pick(sk.name)} (${KEYS[b.dataset.skill]}) — ${I18N.pick(sk.desc)}`;
    });
    root.querySelectorAll('[data-up]').forEach((b) => (b.title = I18N.t('upgrade')));
  }

  function update(h, aim) {
    if (!type || !h) return;
    last = h;
    const d = HEROES[type];
    root.querySelector('.hero-stats').innerHTML =
      `<b>${Art.icon('hero_' + type, d.icon, 'tiny')} ${d.name}</b> <span class="lv">Lv ${h.lv}</span>` +
      ` <span title="${I18N.t('stat_hp')}">❤ ${h.hp}/${h.maxHp}</span>` +
      ` <span title="${I18N.t('stat_atk')}">⚔ ${h.atk}</span>` +
      ` <span title="${I18N.t('stat_def')}">🛡 ${h.def}</span>` +
      ` <span title="${I18N.t('stat_as')}">⚡ ${h.as}</span>` +
      (h.pts > 0 ? ` <span class="pts">${I18N.t('skill_points', { n: h.pts })}</span>` : '') +
      (!h.alive ? ` <span class="dead">${I18N.t('respawn_in', { n: h.rs })}</span>` : '');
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

  function reset() { type = null; root.innerHTML = ''; }
  I18N.onChange(applyText);
  return { build, update, reset, get hero() { return last; } };
})();
