// ============================================================
// shared/config.js — dùng chung cho SERVER (require) và CLIENT (<script>)
// Mọi con số cân bằng game nằm ở đây để các lệnh sau dễ chỉnh.
// Toạ độ tính theo "ô" (tile). Map dọc 18 x 40 ô (fountain nằm xa phía sau nhà chính).
// Đội BLUE ở dưới (y lớn), đội RED ở trên (y nhỏ).
// ============================================================
(function (root) {
  const MAP_W = 18;
  const MAP_H = 40;

  const C = {
    GAME_NAME: 'Clash: Twilight',
    VERSION: '0.3.1',
    PIXEL_ART: true,        // ảnh nhân vật là pixel art → vẽ sắc nét (không làm mờ)

    // ---------- Mạng ----------
    TICK_RATE: 20,          // server mô phỏng 20 lần/giây
    SNAPSHOT_RATE: 10,      // gửi trạng thái 10 lần/giây
    RECONNECT_GRACE_MS: 90 * 1000, // giữ chỗ người rớt mạng 90s

    // ---------- Phòng ----------
    MAX_PLAYERS: 4,
    SLOTS: ['blue_cmd', 'blue_hero', 'red_cmd', 'red_hero'],
    START_COUNTDOWN: 3,

    // ---------- Trận ----------
    MATCH_TIME: 15 * 60,    // 15 phút
    OVERTIME_NOTE: 'Hết giờ: đội còn nhiều nhà hơn thắng; hoà nhà thì so % máu nhà',

    // ---------- Map ----------
    MAP_W, MAP_H,
    RIVER_Y0: 19,           // sông từ y=19 đến y=21 (2 ô) — giữa map
    RIVER_Y1: 21,
    BRIDGES: [
      { x: 3.5, w: 2.2 },   // cầu trái (tâm x, bề rộng)
      { x: 14.5, w: 2.2 },  // cầu phải
    ],

    // ---------- Nhà (của đội BLUE, RED tự lật đối xứng) ----------
    TOWERS: [
      { id: 'king',  kind: 'king',     x: 9,    y: 32.5 },
      { id: 'left',  kind: 'princess', x: 3.5,  y: 29.5 },
      { id: 'right', kind: 'princess', x: 14.5, y: 29.5 },
    ],
    TOWER_STATS: {
      king:     { hp: 4500, dmg: 85, range: 7.0, cd: 1.0, radius: 1.6 },
      princess: { hp: 3000, dmg: 65, range: 7.5, cd: 0.8, radius: 1.1 },
    },

    // ---------- Elixir (người thả quân) ----------
    ELIXIR_MAX: 20,
    ELIXIR_START: 7,
    ELIXIR_PER_SEC: 1 / 2.8,
    HAND_SIZE: 4,
    DECK_SIZE: 8,
    DEPLOY_DELAY: 0.8,      // lính xuất hiện sau 0.8s mới hoạt động

    // ---------- Tăng tốc sau 6 phút ----------
    FAST_PACE_AT: 6 * 60,
    FAST_ELIXIR_MULT: 2,    // elixir hồi x2

    // ---------- Hero (chỉ số chi tiết ở shared/heroes.js) ----------
    HERO_MAX_LEVEL: 20,
    HERO_LEVEL_EVERY: 30,   // +1 level mỗi 30s → level 20 ở ~9.5 phút
    // Thời gian hồi sinh = BASE + PER_LV × (level-1) + PER_MIN × số phút đã chơi  (tối đa MAX)
    // vd: đầu trận 4s • level 10 phút 5 ≈ 13s • level 20 phút 10 ≈ 25s
    HERO_RESPAWN_BASE: 4,
    HERO_RESPAWN_PER_LV: 0.6,
    HERO_RESPAWN_PER_MIN: 0.9,
    HERO_RESPAWN_MAX: 30,
    HERO_AI_PUSH_LEVEL: 5,  // AI bắt đầu đánh nhà từ level này

    // ---------- Fountain (sau nhà chính — hero hồi sinh ở đây) ----------
    // Đặt xa nhà chính: lùi về hồi máu được nhưng KHÔNG thủ nhà từ fountain được.
    // Hero đứng trong fountain không đánh thường được.
    FOUNTAIN: { x: 9, y: 38, radius: 1.7 },  // toạ độ đội Xanh, đội Đỏ tự lật
    FOUNTAIN_HEAL: 0.25,    // hồi 25% máu tối đa / giây
    FOUNTAIN_IDLE: 2,       // phải ngừng giao tranh (không đánh, không bị đánh) 2s mới được hồi
    HERO_ACQUIRE: 7,        // bán kính tự tìm mục tiêu khi bấm nút đánh
    HERO_RADIUS: 0.5,

    // ---------- Lính ----------
    UNIT_SIGHT: 5.5,        // lính thấy địch trong bán kính này thì lao vào

    // ---------- Chat ----------
    CHAT_MAX_LEN: 160,
    CHAT_RATE_MS: 600,
  };

  // ---------- Hàm tiện ích dùng chung ----------
  C.teamOfSlot = (slot) => (slot ? slot.split('_')[0] : null);
  C.roleOfSlot = (slot) => (slot ? slot.split('_')[1] : null);
  C.enemyOf = (team) => (team === 'blue' ? 'red' : 'blue');

  // Lật toạ độ cho đội RED (xoay 180°)
  C.mirror = (x, y) => ({ x: MAP_W - x, y: MAP_H - y });

  C.towerLayout = (team) =>
    C.TOWERS.map((t) => {
      const p = team === 'blue' ? { x: t.x, y: t.y } : C.mirror(t.x, t.y);
      return { ...t, team, uid: team + '_' + t.id, x: p.x, y: p.y };
    });

  C.fountainOf = (team) => (team === 'blue' ? { x: C.FOUNTAIN.x, y: C.FOUNTAIN.y } : C.mirror(C.FOUNTAIN.x, C.FOUNTAIN.y));
  C.respawnTime = (lv, time) => Math.min(C.HERO_RESPAWN_MAX,
    C.HERO_RESPAWN_BASE + C.HERO_RESPAWN_PER_LV * (lv - 1) + C.HERO_RESPAWN_PER_MIN * (time / 60));

  C.inFountain = (team, e, pad = 0.3) => {
    const f = C.fountainOf(team);
    return Math.hypot(e.x - f.x, e.y - f.y) <= C.FOUNTAIN.radius + pad;
  };

  C.inRiver = (y) => y > C.RIVER_Y0 && y < C.RIVER_Y1;
  C.onBridge = (x) => C.BRIDGES.some((b) => Math.abs(x - b.x) <= b.w / 2);
  C.sideOf = (y) => (y >= C.RIVER_Y1 ? 'blue' : y <= C.RIVER_Y0 ? 'red' : 'river');


  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.GAME_CONFIG = C;
})(typeof window !== 'undefined' ? window : globalThis);
