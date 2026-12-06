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
    VERSION: '0.6.2',

    // ---------- Mạng ----------
    TICK_RATE: 20,          // server mô phỏng 20 lần/giây
    SNAPSHOT_RATE: 10,      // gửi trạng thái 10 lần/giây
    RECONNECT_GRACE_MS: 90 * 1000, // giữ chỗ người rớt mạng 90s

    // ---------- Phòng ----------
    MAX_PLAYERS: 4,
    SLOTS: ['blue_cmd', 'blue_hero', 'red_cmd', 'red_hero'],
    START_COUNTDOWN: 3,

    // ---------- Trận ----------
    // Trận 5 phút:
    //   0:00–2:00  bình thường (elixir x1)
    //   2:00–4:00  elixir x2
    //   4:00       đội còn nhiều nhà hơn THẮNG. Hoà → vào CHAOS
    //   4:00–5:00  CHAOS: elixir luôn đầy, thả quân chỉ bị hồi 2.5s. Phá được 1 nhà là thắng ngay (sudden death)
    //   5:00       vẫn hoà → so % máu nhà, bằng nữa thì hoà
    //   Bất cứ lúc nào: nhà chính (king) vỡ = THUA
    PHASE_DOUBLE_AT: 2 * 60,
    PHASE_CHECK_AT: 4 * 60,
    MATCH_TIME: 5 * 60,
    CHAOS_DEPLOY_CD: 2.5,   // giây hồi giữa 2 lần thả ở chaos
    CHAOS_SUDDEN_DEATH: true,

    // ---------- Map mặc định (map 1). Các map khác: shared/maps.js ----------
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
    ELIXIR_MAX: 10,
    ELIXIR_START: 5,
    ELIXIR_PER_SEC: 1 / 2.8,  // giai đoạn x2: nhân ELIXIR_DOUBLE_MULT
    ELIXIR_DOUBLE_MULT: 2,
    HAND_SIZE: 4,
    DECK_SIZE: 8,
    DEPLOY_DELAY: 0.8,      // lính xuất hiện sau 0.8s mới hoạt động


    // ---------- Hero (chỉ số chi tiết ở shared/heroes.js) ----------
    HERO_MAX_LEVEL: 15,     // ult lên cấp ở level 5 / 10 / 15 (shared/heroes.js → ULT_LEVELS)
    // ---------- Kinh nghiệm (XP) hero ----------
    // XP cần để lên level kế = XP_BASE + XP_PER_LV × (level − 1)  → tổng ~1940 XP để lên level 15
    // Nguồn XP: thụ động (chậm) + hạ lính / tướng / nhà.
    //   Thả quân liên tục + phá nhà → level 15 khoảng phút 4. Không phá nhà nào → khoảng level 11–13.
    XP_BASE: 80,
    XP_PER_LV: 9,
    XP_PASSIVE: 3.5,        // XP / giây
    XP_PER_ELIXIR: 20,      // hạ lính: XP = giá trị elixir của con lính × số này
    XP_HERO_KILL: 100,      // hạ tướng địch: + XP_HERO_KILL_PER_LV × level của nó
    XP_HERO_KILL_PER_LV: 15,
    XP_TOWER: 350,          // đội phá được nhà phụ → hero của đội nhận (dù ở đâu)
    XP_SHARE_RADIUS: 7,     // địch chết gần hero (không phải hero hạ) → hero vẫn nhận XP_SHARE phần
    XP_SHARE: 0.7,
    // ---------- Vàng (mua item — shared/items.js) ----------
    // Nguồn giống XP: thụ động + hạ lính (theo giá elixir) / tướng / nhà, địch chết gần hero → nhận GOLD_SHARE phần
    GOLD_START: 0,
    GOLD_PASSIVE: 1.5,      // vàng / giây
    GOLD_PER_ELIXIR: 16,
    GOLD_HERO_KILL: 150,
    GOLD_TOWER: 350,        // đội phá được nhà phụ → hero của đội nhận
    GOLD_SHARE: 0.7,
    // Thời gian hồi sinh = BASE + PER_LV × (level-1) + PER_MIN × số phút đã chơi  (tối đa MAX)
    // vd: đầu trận 3s • level 10 phút 2 ≈ 10.5s • level 20 phút 4 ≈ 18.5s
    HERO_RESPAWN_BASE: 3,
    HERO_RESPAWN_PER_LV: 0.5,
    HERO_RESPAWN_PER_MIN: 1.5,
    HERO_RESPAWN_MAX: 20,
    HERO_AI_RETREAT: 0.25,  // AI về fountain khi máu dưới 25%, hồi đầy mới đi tiếp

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

  // ----- Hình học map -----
  // Viết bằng function + `this` để mỗi map (shared/maps.js) kế thừa C và tự đổi kích thước/vị trí.
  // Gọi qua map của trận: M.mirror(...), M.towerLayout(...). Gọi C.xxx = map mặc định.

  // Lật toạ độ cho đội RED (xoay 180°)
  C.mirror = function (x, y) { return { x: this.MAP_W - x, y: this.MAP_H - y }; };

  C.towerLayout = function (team) {
    return this.TOWERS.map((t) => {
      const p = team === 'blue' ? { x: t.x, y: t.y } : this.mirror(t.x, t.y);
      return { ...t, team, uid: team + '_' + t.id, x: p.x, y: p.y };
    });
  };

  C.fountainOf = function (team) {
    return team === 'blue' ? { x: this.FOUNTAIN.x, y: this.FOUNTAIN.y } : this.mirror(this.FOUNTAIN.x, this.FOUNTAIN.y);
  };
  C.respawnTime = (lv, time) => Math.min(C.HERO_RESPAWN_MAX,
    C.HERO_RESPAWN_BASE + C.HERO_RESPAWN_PER_LV * (lv - 1) + C.HERO_RESPAWN_PER_MIN * (time / 60));

  C.inFountain = function (team, e, pad = 0.3) {
    const f = this.fountainOf(team);
    return Math.hypot(e.x - f.x, e.y - f.y) <= this.FOUNTAIN.radius + pad;
  };

  C.xpNeed = function (lv) { return this.XP_BASE + this.XP_PER_LV * (lv - 1); };

  C.inRiver = function (y) { return y > this.RIVER_Y0 && y < this.RIVER_Y1; };
  C.onBridge = function (x) { return this.BRIDGES.some((b) => Math.abs(x - b.x) <= b.w / 2); };
  C.sideOf = function (y) { return y >= this.RIVER_Y1 ? 'blue' : y <= this.RIVER_Y0 ? 'red' : 'river'; };
  C.walkable = function (x, y) { return !(this.inRiver(y) && !this.onBridge(x)); };


  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.GAME_CONFIG = C;
})(typeof window !== 'undefined' ? window : globalThis);
