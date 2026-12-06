// ============================================================
// js/i18n.js — Song ngữ EN / VI
// HTML: data-i18n="key" (text), data-i18n-ph="key" (placeholder), data-i18n-title="key"
// JS:   I18N.t('key', { name: 'A' })  →  thay {name}
// Thêm chữ mới: thêm key vào CẢ HAI bảng vi và en.
// ============================================================
const I18N = (() => {
  const dict = {
    vi: {
      conn_on: 'Đã kết nối', conn_off: 'Mất kết nối', conn_wait: 'Đang kết nối...',
      settings: 'Cài đặt', language: 'Ngôn ngữ', close: 'Đóng',
      tagline: 'PvP thời gian thực • 2–4 người • Trận 5 phút • Thả quân, điều khiển tướng, phá nhà đối thủ!',
      your_name: 'Tên của bạn', play: 'Chơi', hello: 'Xin chào,',
      lobby: 'Sảnh chờ', create_room: '+ Tạo phòng', join: 'Vào', refresh: 'Làm mới',
      room_code: 'MÃ', open_rooms: 'Phòng đang mở', no_rooms: 'Chưa có phòng nào. Tạo một phòng đi!',
      players_count: '{n}/{max} người', host: 'Chủ phòng: {name}',
      status_lobby: 'Đang chờ', status_countdown: 'Sắp bắt đầu', status_playing: 'Đang chơi',
      room: 'Phòng', leave: 'Rời phòng',
      room_hint: 'Cần ít nhất 2 người thả quân (Xanh & Đỏ). Ô Hero không có người sẽ do AI điều khiển với tướng ngẫu nhiên.',
      team_blue: 'Đội Xanh', team_red: 'Đội Đỏ',
      role_cmd: 'Thả quân', role_hero: 'Hero',
      slot_empty: '— Trống —', slot_ai: 'AI điều khiển', slot_take: 'Chọn',
      ready: 'Sẵn sàng', unready: 'Huỷ sẵn sàng', is_ready: 'Sẵn sàng', not_ready: 'Chưa sẵn sàng',
      offline: 'mất kết nối', you_tag: '(bạn)',
      need_cmds: 'Cần đủ người thả quân cho cả 2 đội.',
      wait_ready: 'Chờ mọi người sẵn sàng...',
      starting_in: 'Bắt đầu sau {n}...',
      enemy: 'Địch', you: 'Ta',
      role_banner_cmd: 'Bạn THẢ QUÂN • {team}', role_banner_hero: 'Bạn điều khiển HERO • {team} • Click để di chuyển',
      pick_hero: 'Chọn tướng', hero_random: 'Ngẫu nhiên', hero_ai_random: 'AI • tướng ngẫu nhiên',
      attack: 'Đánh', next_target: 'Đổi mục tiêu', upgrade: 'Nâng cấp',
      ult_unlock: 'Mở ở level {lv}', skill_points: 'Điểm kỹ năng: {n}', locked: 'Chưa học',
      aim_point: 'Chọn vị trí trên bản đồ • bấm skill lần nữa hoặc Esc để huỷ',
      aim_card: 'Bấm lên bản đồ để thả {name} • Esc để huỷ',
      deny_elixir: 'Không đủ elixir', deny_zone: 'Không thả được ở đây',
      fast_pace: '⚡ TĂNG TỐC! Elixir x2', next_card: 'Tiếp',
      stat_hp: 'Máu', stat_atk: 'Công', stat_def: 'Thủ', stat_as: 'Tốc đánh',
      keys_hero: 'Bấm địch = đánh • bấm đất = đi • A gần nhất • Z tướng • X nhà/lính • Q W R skill • B shop • Space bám hero',
      keys_cmd: 'Phím 1–4 chọn thẻ rồi bấm bản đồ (hoặc kéo thả) • lăn chuột zoom, kéo để xem map',
      respawn_in: 'Hồi sinh sau {n}s', your_hero: 'Tướng của đội',
      arena_name: 'Đấu trường Hoàng Hôn', your_deck: 'Bộ bài của bạn', battle: 'CHƠI',
      deck_title: 'Bộ bài (8 thẻ)', collection: 'Tất cả thẻ', heroes_title: 'Tướng',
      deck_help: 'Bấm 1 thẻ trong bộ bài rồi bấm thẻ khác bên dưới để đổi. Nút i để xem chỉ số.',
      coming_soon: 'Sắp ra mắt!', avg_elixir: 'Elixir TB: {n}',
      tab_shop: 'Cửa hàng', tab_cards: 'Thẻ bài', tab_battle: 'Chiến đấu', tab_clan: 'Bang hội', tab_events: 'Sự kiện',
      type_unit: 'Lính', type_building: 'Công trình', type_spell: 'Phép',
      st_radius: 'Bán kính', st_slow: 'Làm chậm', st_splash: 'lan', st_range: 'Tầm', st_speed: 'Tốc chạy',
      st_targets: 'Mục tiêu', st_air: 'Bay', st_life: 'Tồn tại',
      tgt_ground: 'Mặt đất', tgt_all: 'Đất + bay', tgt_buildings: 'Chỉ nhà/công trình',
      air_high: 'Bay cao', air_low: 'Bay thấp', hits_air: 'đánh được quân bay', no_air: 'không đánh được quân bay cao',
      volume: 'Âm lượng', leave_match: 'Rời trận', leave_match_confirm: 'Rời trận? Nếu cả đội rời thì đội bạn thua.',
      reason_forfeit: 'Đội kia đã bỏ trận.',
      st_towers_destroyed: 'Nhà phá được', st_tower_dmg: 'Sát thương lên nhà', st_elixir_used: 'Elixir đã dùng',
      st_deployed: 'Số lần thả', st_unit_kills: 'Lính hạ gục', st_hero_kills: 'Hạ tướng địch',
      st_hero_deaths: 'Tướng bị hạ', st_hero_dmg: 'Sát thương của tướng',
      zoom_hint: 'Lăn chuột / chụm 2 ngón để zoom • kéo để di chuyển map',
      dock_pos: 'Bảng thẻ bài / skill (máy tính)', dock_auto: 'Tự động (màn ngang → bên phải)', dock_side: 'Bên phải map', dock_bottom: 'Bên dưới map (như điện thoại)', role_banner_hero_touch: 'HERO • {team} • Kéo joystick để đi • chạm địch để đánh', shop: 'Cửa hàng', buy: 'Mua', slots_full: 'Hết ô', stat_speed: 'Tốc chạy', shop_hint: 'Mua ở đâu cũng được • tối đa {n} món • nâng cấp không tốn thêm ô • phím B', map_host_only: 'Chủ phòng chọn map', map_label: 'Map', tower_king: 'Nhà chính', tower_princess: 'Nhà phụ',
      target_hero: 'Ưu tiên tướng', target_struct: 'Ưu tiên nhà / lính', chat_toggle: 'Chat',
      tap_enemy_hint: 'Chạm vào kẻ địch để đánh nó', skin_xmas: 'Trang phục Giáng sinh',
      level_up: 'Hero đạt level {lv}!', hero_down_me: 'Hero của bạn đã ngã! Hồi sinh sau {n}s',
      tower_down_mine: 'Mất 1 nhà!', tower_down_enemy: 'Phá được 1 nhà địch!',
      hero_ai_now: 'Người điều khiển hero đã rời — hero chuyển sang AI',
      win: 'CHIẾN THẮNG!', lose: 'THẤT BẠI', draw: 'HOÀ',
      reason_king: 'Nhà chính đã bị phá.', reason_time: 'Hết 5 phút — so % máu nhà.', reason_towers: 'Phút 4:00 — đội còn nhiều nhà hơn thắng.', reason_chaos: 'Chaos — phá được nhà trước!',
      phase_double: '⚡ ELIXIR x2!', phase_chaos: '🔥 CHAOS! Elixir luôn đầy — thả thoải mái!', deny_cooldown: 'Chờ hồi thả quân',
      result_towers: 'Nhà còn lại — Xanh: {b} • Đỏ: {r}',
      back_to_room: 'Về phòng',
      chat: 'Chat', chat_all: 'Tất cả', chat_team: 'Đội', chat_ph: 'Nhập tin nhắn... (Enter)',
      chat_tab_hint: 'Tab: đổi kênh',
      sys_joined: '{name} đã vào phòng', sys_left: '{name} đã rời phòng',
      err_room_not_found: 'Không tìm thấy phòng', err_room_full: 'Phòng đã đủ 4 người',
      err_room_playing: 'Phòng đang trong trận', err_slot_taken: 'Vị trí đã có người',
      err_pick_slot: 'Hãy chọn vị trí trước', err_chat_fast: 'Chat chậm lại chút nhé',
    },
    en: {
      conn_on: 'Connected', conn_off: 'Disconnected', conn_wait: 'Connecting...',
      settings: 'Settings', language: 'Language', close: 'Close',
      tagline: 'Real-time PvP • 2–4 players • Deploy troops, control heroes, crush the towers!',
      your_name: 'Your name', play: 'Play', hello: 'Hello,',
      lobby: 'Lobby', create_room: '+ Create room', join: 'Join', refresh: 'Refresh',
      room_code: 'CODE', open_rooms: 'Open rooms', no_rooms: 'No rooms yet. Create one!',
      players_count: '{n}/{max} players', host: 'Host: {name}',
      status_lobby: 'Waiting', status_countdown: 'Starting', status_playing: 'In game',
      room: 'Room', leave: 'Leave',
      room_hint: 'Needs at least 2 commanders (Blue & Red). Empty hero slots are played by AI with a random hero.',
      team_blue: 'Blue Team', team_red: 'Red Team',
      role_cmd: 'Commander', role_hero: 'Hero',
      slot_empty: '— Empty —', slot_ai: 'AI controlled', slot_take: 'Take',
      ready: 'Ready', unready: 'Unready', is_ready: 'Ready', not_ready: 'Not ready',
      offline: 'offline', you_tag: '(you)',
      need_cmds: 'Both teams need a commander.',
      wait_ready: 'Waiting for everyone to be ready...',
      starting_in: 'Starting in {n}...',
      enemy: 'Enemy', you: 'You',
      role_banner_cmd: 'You are the COMMANDER • {team}', role_banner_hero: 'You control the HERO • {team} • Click to move',
      pick_hero: 'Pick hero', hero_random: 'Random', hero_ai_random: 'AI • random hero',
      attack: 'Attack', next_target: 'Next target', upgrade: 'Upgrade',
      ult_unlock: 'Unlocks at level {lv}', skill_points: 'Skill points: {n}', locked: 'Not learned',
      aim_point: 'Pick a spot on the map • press the skill again or Esc to cancel',
      aim_card: 'Tap the map to deploy {name} • Esc to cancel',
      deny_elixir: 'Not enough elixir', deny_zone: "Can't deploy there",
      fast_pace: '⚡ FAST PACE! Elixir x2', next_card: 'Next',
      stat_hp: 'HP', stat_atk: 'ATK', stat_def: 'DEF', stat_as: 'Atk speed',
      keys_hero: 'Click enemy = attack • click ground = move • A nearest • Z heroes • X towers/troops • Q W R skills • B shop • Space follow',
      keys_cmd: 'Keys 1–4 pick a card, then tap the map (or drag) • scroll to zoom, drag to pan',
      respawn_in: 'Respawn in {n}s', your_hero: 'Team hero',
      arena_name: 'Twilight Arena', your_deck: 'Your deck', battle: 'BATTLE',
      deck_title: 'Deck (8 cards)', collection: 'All cards', heroes_title: 'Heroes',
      deck_help: 'Tap a card in your deck, then a card below to swap. Tap i for stats.',
      coming_soon: 'Coming soon!', avg_elixir: 'Avg elixir: {n}',
      tab_shop: 'Shop', tab_cards: 'Cards', tab_battle: 'Battle', tab_clan: 'Clan', tab_events: 'Events',
      type_unit: 'Troop', type_building: 'Building', type_spell: 'Spell',
      st_radius: 'Radius', st_slow: 'Slow', st_splash: 'splash', st_range: 'Range', st_speed: 'Speed',
      st_targets: 'Targets', st_air: 'Flying', st_life: 'Lifetime',
      tgt_ground: 'Ground', tgt_all: 'Ground + air', tgt_buildings: 'Buildings only',
      air_high: 'High air', air_low: 'Low air', hits_air: 'hits air', no_air: "can't hit high air",
      volume: 'Volume', leave_match: 'Leave match', leave_match_confirm: 'Leave the match? If your whole team leaves, you lose.',
      reason_forfeit: 'The other team left the match.',
      st_towers_destroyed: 'Towers destroyed', st_tower_dmg: 'Tower damage', st_elixir_used: 'Elixir used',
      st_deployed: 'Deploys', st_unit_kills: 'Troops killed', st_hero_kills: 'Hero kills',
      st_hero_deaths: 'Hero deaths', st_hero_dmg: 'Hero damage',
      zoom_hint: 'Scroll / pinch to zoom • drag to pan',
      dock_pos: 'Card / skill panel (PC)', dock_auto: 'Auto (landscape → right side)', dock_side: 'Right of the map', dock_bottom: 'Below the map (like mobile)', role_banner_hero_touch: 'HERO • {team} • Drag the joystick to move • tap an enemy to attack', shop: 'Shop', buy: 'Buy', slots_full: 'Slots full', stat_speed: 'Move speed', shop_hint: 'Buy anywhere • max {n} items • upgrading uses no extra slot • key B', map_host_only: 'The host picks the map', map_label: 'Map', tower_king: 'King tower', tower_princess: 'Princess tower',
      target_hero: 'Target heroes', target_struct: 'Target towers / troops', chat_toggle: 'Chat',
      tap_enemy_hint: 'Tap an enemy to attack it', skin_xmas: 'Christmas outfit',
      level_up: 'Hero reached level {lv}!', hero_down_me: 'Your hero fell! Respawn in {n}s',
      tower_down_mine: 'We lost a tower!', tower_down_enemy: 'Enemy tower destroyed!',
      hero_ai_now: 'Hero player left — hero is now AI',
      win: 'VICTORY!', lose: 'DEFEAT', draw: 'DRAW',
      reason_king: 'A king tower was destroyed.', reason_time: '5:00 — tower HP compared.', reason_towers: 'At 4:00 — more towers wins.', reason_chaos: 'Chaos — first tower down!',
      phase_double: '⚡ DOUBLE ELIXIR!', phase_chaos: '🔥 CHAOS! Elixir always full — deploy freely!', deny_cooldown: 'Deploy on cooldown',
      result_towers: 'Towers left — Blue: {b} • Red: {r}',
      back_to_room: 'Back to room',
      chat: 'Chat', chat_all: 'All', chat_team: 'Team', chat_ph: 'Type a message... (Enter)',
      chat_tab_hint: 'Tab: switch channel',
      sys_joined: '{name} joined the room', sys_left: '{name} left the room',
      err_room_not_found: 'Room not found', err_room_full: 'Room is full (4 players)',
      err_room_playing: 'Room is in a match', err_slot_taken: 'Slot already taken',
      err_pick_slot: 'Pick a slot first', err_chat_fast: 'Slow down a bit',
    },
  };

  let lang = localStorage.getItem('rc_lang') || ((navigator.language || '').startsWith('vi') ? 'vi' : 'en');
  const listeners = [];

  function t(key, params) {
    let s = (dict[lang] && dict[lang][key]) ?? dict.en[key] ?? key;
    if (params) for (const k in params) s = s.replaceAll('{' + k + '}', params[k]);
    return s;
  }

  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    root.querySelectorAll('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    root.querySelectorAll('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle)));
    document.documentElement.lang = lang;
  }

  function setLang(l) {
    if (!dict[l]) return;
    lang = l;
    localStorage.setItem('rc_lang', l);
    apply();
    listeners.forEach((fn) => fn(l));
  }

  // Lấy chữ từ object { vi, en } trong file dữ liệu (heroes.js, cards.js)
  const pick = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] || o.en || '');

  return { t, pick, apply, setLang, get lang() { return lang; }, onChange: (fn) => listeners.push(fn), dict };
})();
