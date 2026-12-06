// ============================================================
// shared/cards.js — TÊN + CHỈ SỐ LÍNH / CÔNG TRÌNH / PHÉP
// Dùng chung server + client.
//
// UNITS: chỉ số từng con lính
//   hp, atk, as (đòn/giây), range (ô), speed (ô/giây), radius (to nhỏ)
//   targets: 'ground' = đánh mọi thứ trừ quân bay cao
//            'all'    = đánh cả quân bay
//            'buildings' = chỉ đánh tower / công trình
//   air: false (đi bộ) | 'low' (bay thấp — cận chiến vẫn đánh được) | 'high' (bay cao — chỉ quân 'all' đánh được)
//   splash: bán kính sát thương lan | projectile: hình đạn (chỉ để vẽ)
//
// CARDS: thẻ trong tay người thả quân (cost = elixir)
// ============================================================
(function (root) {
  const UNITS = {
    swordman: {
      name: 'Swordman', icon: '🗡️', hp: 330, atk: 75, as: 0.9, range: 0.7, speed: 1.2, radius: 0.38,
      targets: 'ground', air: false,
    },
    golem: {
      name: 'Golem', icon: '🗿', hp: 1250, atk: 95, as: 0.65, range: 0.8, speed: 0.8, radius: 0.62,
      targets: 'ground', air: false,
    },
    ranger: {
      name: 'Ranger', icon: '🏹', hp: 230, atk: 55, as: 1.0, range: 5, speed: 1.2, radius: 0.33,
      targets: 'all', air: false, projectile: 'arrow',
    },
    mage: {
      name: 'Mage', icon: '🔮', hp: 380, atk: 115, as: 0.65, range: 5, speed: 1.2, radius: 0.38,
      targets: 'all', air: false, splash: 1.2, projectile: 'bolt',
    },
    skeleton: {
      name: 'Leviis Brawler', icon: '💀', hp: 90, atk: 50, as: 1.0, range: 0.6, speed: 1.5, radius: 0.28,
      targets: 'ground', air: false,
    },
    skeleton_archer: {
      name: 'Leviis Shooter', icon: '☠️', hp: 75, atk: 40, as: 0.9, range: 4.5, speed: 1.4, radius: 0.28,
      targets: 'all', air: false, projectile: 'arrow',
    },
    dragon: {
      name: 'Dragon', icon: '🐉', hp: 1650, atk: 150, as: 0.6, range: 3.5, speed: 1.0, radius: 0.72,
      targets: 'all', air: 'low', splash: 1.0, projectile: 'fire',
    },
    crow: {
      name: 'Crow', icon: '🐦‍⬛', hp: 160, atk: 60, as: 1.1, range: 0.8, speed: 1.9, radius: 0.3,
      targets: 'all', air: 'high',
    },
    bomb: {
      name: 'Bomb', icon: '💣', hp: 750, atk: 0, as: 1, range: 0.7, speed: 1.1, radius: 0.5,
      targets: 'buildings', air: false, kamikaze: true,
      deathAoe: { radius: 2.2, dmg: 450, towerMult: 1.0 },
    },
    paper_dragon: {
      name: 'Paper Dragon', icon: '🪁', hp: 650, atk: 330, as: 0.55, range: 3, speed: 1.4, radius: 0.6,
      targets: 'all', air: 'high', projectile: 'fire',
    },
    assassin: {
      name: 'Assassin', icon: '🥷', hp: 780, atk: 210, as: 0.8, range: 0.8, speed: 1.6, radius: 0.42,
      targets: 'buildings', air: false, retaliate: true,
      stealth: { visible: 5, hidden: 5 }, // hiện 5s → tàng hình 5s → lặp lại
    },
    arrow_tower: {
      name: 'Arrow Tower', icon: '🏯', hp: 950, atk: 90, as: 1.1, range: 6, speed: 0, radius: 0.85,
      targets: 'all', air: false, building: true, lifetime: 35, projectile: 'arrow',
    },
    phoenix: { // do ult của Winter tạo ra (hp/atk lấy theo ult level)
      name: 'Phoenix', icon: '🐦‍🔥', hp: 700, atk: 110, as: 0.8, range: 2.5, speed: 1.5, radius: 0.55,
      targets: 'all', air: 'high', projectile: 'fire',
    },
  };

  const CARDS = {
    swordman:     { type: 'unit', cost: 1, spawn: [['swordman', 1]] },
    golem:        { type: 'unit', cost: 2, spawn: [['golem', 1]] },
    rangers:      { type: 'unit', cost: 2, spawn: [['ranger', 2]], name: 'Rangers', icon: '🏹' },
    mage:         { type: 'unit', cost: 3, spawn: [['mage', 1]] },
    leviis_gang:  { type: 'unit', cost: 4, spawn: [['skeleton', 5], ['skeleton_archer', 3]], name: 'Leviis Gang', icon: '💀' },
    dragon:       { type: 'unit', cost: 6, spawn: [['dragon', 1]] },
    crows:        { type: 'unit', cost: 3, spawn: [['crow', 3]], name: 'Crows', icon: '🐦‍⬛' },
    bomb:         { type: 'unit', cost: 4, spawn: [['bomb', 1]] },
    paper_dragon: { type: 'unit', cost: 6, spawn: [['paper_dragon', 1]] },
    assassin:     { type: 'unit', cost: 4, spawn: [['assassin', 1]] },
    arrow_tower:  { type: 'building', cost: 4, spawn: [['arrow_tower', 1]] },
    frost_field: {
      type: 'spell', cost: 3, name: 'Frost Field', icon: '🧊', ownSideOnly: true,
      radius: 3, dur: 6, slow: 0.45,
    },
    fire_rain: {
      type: 'spell', cost: 3, name: 'Fire Rain', icon: '☄️',
      radius: 2.5, pulses: 3, interval: 0.6, dmg: 120, towerMult: 0.35,
    },
  };

  // Mô tả thẻ (VI / EN)
  const DESC = {
    swordman:     { vi: 'Kiếm sĩ rẻ, cận chiến.', en: 'Cheap melee fighter.' },
    golem:        { vi: 'Rất trâu, chậm, cận chiến.', en: 'Very tanky, slow melee.' },
    rangers:      { vi: '2 cung thủ đánh xa, bắn được quân bay.', en: '2 archers, ranged, hit air.' },
    mage:         { vi: 'Phép lan, đánh xa, bắn được quân bay.', en: 'Ranged splash, hits air.' },
    leviis_gang:  { vi: 'Băng đông: 5 cận chiến + 3 đánh xa.', en: 'Swarm: 5 melee + 3 ranged.' },
    dragon:       { vi: 'Rồng bay thấp, trâu, phun lửa lan.', en: 'Low-flying, tanky, splash fire.' },
    crows:        { vi: '3 con quạ bay nhanh.', en: '3 fast flying crows.' },
    bomb:         { vi: 'Chỉ nhắm tower. Chết hoặc chạm tower là nổ lớn.', en: 'Targets towers only. Explodes on death or impact.' },
    paper_dragon: { vi: 'Bay cao, máu giấy nhưng đánh cực đau.', en: 'High-flying glass cannon, huge damage.' },
    assassin:     { vi: 'Nhắm tower, 5s lại tàng hình 5s, bị đánh thì đánh trả.', en: 'Targets towers, stealths 5s every 5s, retaliates when hit.' },
    arrow_tower:  { vi: 'Tháp bắn tên, tồn tại 35s.', en: 'Arrow tower, lasts 35s.' },
    frost_field:  { vi: 'Vùng làm chậm 45% trong 6s (chỉ thả bên mình).', en: '45% slow zone for 6s (own side only).' },
    fire_rain:    { vi: 'Mưa lửa gây sát thương vùng (tower nhận 35%).', en: 'Area damage (towers take 35%).' },
  };

  for (const id in CARDS) {
    const c = CARDS[id];
    c.id = id;
    c.desc = DESC[id];
    if (!c.name) c.name = UNITS[c.spawn[0][0]].name;
    if (!c.icon) c.icon = UNITS[c.spawn[0][0]].icon;
  }
  for (const id in UNITS) UNITS[id].id = id;
  // Giá trị elixir của 1 con lính (dùng để tính XP khi hạ nó): giá thẻ ÷ tổng số con của thẻ
  for (const id in CARDS) {
    const c = CARDS[id];
    if (!c.spawn) continue;
    const n = c.spawn.reduce((s, x) => s + x[1], 0);
    for (const [type] of c.spawn) UNITS[type].elixirValue = +(c.cost / n).toFixed(2);
  }
  UNITS.phoenix.elixirValue = 3;

  const ALL = Object.keys(CARDS);
  // Bộ bài mặc định (8 thẻ) khi người chơi chưa tự chọn
  const DEFAULT_DECK = ['swordman', 'golem', 'rangers', 'mage', 'crows', 'bomb', 'arrow_tower', 'fire_rain'];

  // Kiểm tra bộ bài hợp lệ: đúng 8 thẻ, không trùng, đều tồn tại
  function validDeck(d, size = 8) {
    return Array.isArray(d) && d.length === size && new Set(d).size === size && d.every((id) => CARDS[id]);
  }

  // Vùng được thả quân. Tính theo góc nhìn đội Xanh rồi lật cho đội Đỏ.
  // enemyPrincessDown = { left: bool, right: bool } (trái/phải theo góc nhìn đội đang thả)
  // blockers: [{x,y,r}] — nhà còn sống + fountain (không thả lính đè lên)
  function canDeployAt(C, team, card, x, y, enemyPrincessDown, blockers) {
    if (card.type !== 'spell' && blockers) {
      for (const b of blockers) if (Math.hypot(x - b.x, y - b.y) < b.r + 0.35) return false;
    }
    if (team === 'red') { const m = C.mirror(x, y); x = m.x; y = m.y; }
    if (x < 0.5 || x > C.MAP_W - 0.5 || y < 0.5 || y > C.MAP_H - 0.5) return false;
    if (card.type === 'spell') {
      if (card.ownSideOnly) return y >= C.RIVER_Y1;
      return true;
    }
    if (y >= C.RIVER_Y1 + 0.5) return true;
    // "Túi" bên địch khi đã phá nhà phụ cùng làn
    const pocketY = C.RIVER_Y0 - 4;
    if (y >= pocketY && y <= C.RIVER_Y0 - 0.5) {
      if (x < C.MAP_W / 2 && enemyPrincessDown.left) return true;
      if (x >= C.MAP_W / 2 && enemyPrincessDown.right) return true;
    }
    return false;
  }

    // Danh sách chỗ bị chặn khi thả lính: nhà còn sống + 2 fountain
  function deployBlockers(C, towers) {
    const out = towers.filter((t) => t.hp > 0).map((t) => ({ x: t.x, y: t.y, r: C.TOWER_STATS[t.tkind || t.kind].radius }));
    for (const team of ['blue', 'red']) { const f = C.fountainOf(team); out.push({ x: f.x, y: f.y, r: C.FOUNTAIN.radius }); }
    return out;
  }

  const API = { UNITS, CARDS, ALL, deployBlockers, DEFAULT_DECK, validDeck, canDeployAt, DECK: ALL };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CARDS_DATA = API;
})(typeof window !== 'undefined' ? window : globalThis);
