// ============================================================
// shared/maps.js — DANH SÁCH MAP (dùng chung server + client)
//
// Mỗi map kế thừa toàn bộ shared/config.js rồi ghi đè phần riêng:
//   - Hình học: MAP_W, MAP_H, RIVER_Y0/1, BRIDGES, TOWERS, FOUNTAIN   (toạ độ của đội Xanh, đội Đỏ tự lật 180°)
//   - Luật:     MATCH_TIME, PHASE_..., ELIXIR_..., XP_..., HERO_... … (bất kỳ khoá nào trong config.js)
//   - Chế độ:   SLOTS (vị trí trong phòng), MAX_PLAYERS
//   - Giao diện: theme (cách vẽ map trong public/js/map.js), heroSkins (đổi trang phục tướng theo map)
//
// THÊM MAP MỚI: thêm 1 mục vào MAPS + id vào LIST. Muốn theme mới thì thêm vào THEMES trong public/js/map.js.
// Ví dụ map 3v3 sau này: SLOTS: ['blue_cmd','blue_hero','blue_hero2','red_cmd','red_hero','red_hero2'], MAX_PLAYERS: 6
//   (cần thêm hỗ trợ nhiều hero/đội ở server/game.js — xem GHI-CHU-TIEP-THEO)
// ============================================================
(function (root) {
  const C = typeof module !== 'undefined' && module.exports ? require('./config') : root.GAME_CONFIG;

  const MAPS = {
    // ---- Map 1: đồng cỏ (kích thước gốc, fountain xa phía sau nhà chính) ----
    twilight: {
      name: { vi: 'Đấu trường Hoàng Hôn', en: 'Twilight Arena' },
      theme: 'twilight',
      heroSkins: {},
    },

    // ---- Map 2: Giáng sinh — vừa khung điện thoại (18 × 32, giống tỉ lệ Clash Royale) ----
    padoru: {
      name: { vi: 'Twilight: Padoru', en: 'Twilight: Padoru' },
      theme: 'padoru',
      MAP_W: 18,
      MAP_H: 32,
      RIVER_Y0: 15,
      RIVER_Y1: 17,
      BRIDGES: [{ x: 3.5, w: 2.2 }, { x: 14.5, w: 2.2 }],
      TOWERS: [
        { id: 'king', kind: 'king', x: 9, y: 28.3 },
        { id: 'left', kind: 'princess', x: 3.5, y: 25.3 },
        { id: 'right', kind: 'princess', x: 14.5, y: 25.3 },
      ],
      // Fountain ở góc sau (Xanh: góc dưới-trái, Đỏ: góc trên-phải) — xa nhà chính, không thủ được từ đây
      FOUNTAIN: { x: 1.9, y: 30.3, radius: 1.5 },
      heroSkins: { winter: 'winter_xmas' }, // Winter mặc đồ Noel ở map này
    },
  };

  const LIST = ['twilight', 'padoru'];
  const DEFAULT = 'twilight';
  const cache = {};

  // Trả về object map: kế thừa C (Object.create) nên mọi hàm hình học (mirror, towerLayout, fountainOf,
  // inRiver, onBridge, sideOf, walkable, inFountain, respawnTime …) tự dùng số của map này.
  function get(id) {
    if (!MAPS[id]) id = DEFAULT;
    if (cache[id]) return cache[id];
    const m = Object.create(C);
    Object.assign(m, MAPS[id], { id });
    return (cache[id] = m);
  }

  // Skin tướng theo map (vd. winter → winter_xmas). Không có thì giữ nguyên.
  function heroSkin(mapId, heroType) {
    const m = get(mapId);
    return (m.heroSkins && m.heroSkins[heroType]) || heroType;
  }

  const API = { MAPS, LIST, DEFAULT, get, heroSkin };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.MAPS = API;
})(typeof window !== 'undefined' ? window : globalThis);
