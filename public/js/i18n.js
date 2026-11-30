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
      tagline: 'PvP thời gian thực • 2–4 người • Thả quân, điều khiển tướng, phá nhà đối thủ!',
      your_name: 'Tên của bạn', play: 'Chơi', hello: 'Xin chào,',
      lobby: 'Sảnh chờ', create_room: '+ Tạo phòng', join: 'Vào', refresh: 'Làm mới',
      room_code: 'MÃ', open_rooms: 'Phòng đang mở', no_rooms: 'Chưa có phòng nào. Tạo một phòng đi!',
      players_count: '{n}/4 người', host: 'Chủ phòng: {name}',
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
      keys_hero: 'Phím: A đánh • Q / W / R skill • T đổi mục tiêu • Esc huỷ',
      keys_cmd: 'Phím 1–4 chọn thẻ, rồi bấm lên bản đồ (hoặc kéo thả thẻ)',
      respawn_in: 'Hồi sinh sau {n}s', your_hero: 'Tướng của đội',
      level_up: 'Hero đạt level {lv}!', hero_down_me: 'Hero của bạn đã ngã! Hồi sinh sau {n}s',
      tower_down_mine: 'Mất 1 nhà!', tower_down_enemy: 'Phá được 1 nhà địch!',
      hero_ai_now: 'Người điều khiển hero đã rời — hero chuyển sang AI',
      win: 'CHIẾN THẮNG!', lose: 'THẤT BẠI', draw: 'HOÀ',
      reason_king: 'Nhà chính đã bị phá.', reason_time: 'Hết 15 phút — so số nhà còn lại.',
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
      players_count: '{n}/4 players', host: 'Host: {name}',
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
      keys_hero: 'Keys: A attack • Q / W / R skills • T next target • Esc cancel',
      keys_cmd: 'Keys 1–4 select a card, then tap the map (or drag the card)',
      respawn_in: 'Respawn in {n}s', your_hero: 'Team hero',
      level_up: 'Hero reached level {lv}!', hero_down_me: 'Your hero fell! Respawn in {n}s',
      tower_down_mine: 'We lost a tower!', tower_down_enemy: 'Enemy tower destroyed!',
      hero_ai_now: 'Hero player left — hero is now AI',
      win: 'VICTORY!', lose: 'DEFEAT', draw: 'DRAW',
      reason_king: 'A king tower was destroyed.', reason_time: '15 minutes up — towers counted.',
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
