// ============================================================
// shared/heroes.js — TÊN + CHỈ SỐ HERO (sửa ở đây là đổi cả game)
// Dùng chung server + client.
//
// Chỉ số chính: hp (máu), atk (công), def (thủ), as (tốc đánh = số đòn / giây)
// Sát thương nhận = dmg * 100 / (100 + def)   (pen = % thủ bị bỏ qua, chỉ Winter có)
// Mỗi level cộng "grow". (POST15_MULT chỉ dùng nếu nâng level tối đa lên trên 15.) Item cộng thêm: shared/items.js
//
// Skill: mỗi level hero = 1 điểm kỹ năng để nâng S1/S2 (tối đa SKILL_MAX_LV).
//        Ult tự lên level ở level hero 5 → 10 → 15 (ult lv 1/2/3).
//
// Tương khắc:  Agent Alpha  >  Winter   (lướt + choáng bắt mage máu giấy)
//              Godk         >  Agent Alpha (thủ cao + hồi máu theo máu mất, x1.5 khi đánh tay đôi cận chiến)
//              Winter       >  Godk    (đánh xa thả diều + vùng đốt trừ % máu tối đa)
// ============================================================
(function (root) {
  const H = {
    POST15_MULT: 2.5,
    SKILL_MAX_LV: 6,          // level 15 có 12 điểm (15 − 3 cấp ult) → nâng đủ 2 skill
    ULT_LEVELS: [5, 10, 15],
    DEF_K: 100,

    list: ['alpha', 'godk', 'winter'],

    alpha: {
      name: 'Agent Alpha',
      icon: '🗡️',
      color: '#ffb02e',
      role: { vi: 'Cận chiến / Đột kích', en: 'Melee / Diver' },
      desc: { vi: 'Lao vào, làm choáng và hạ gục mục tiêu yếu. Khắc chế Winter.', en: 'Dives in, stuns and bursts squishy targets. Counters Winter.' },
      base: { hp: 800, atk: 62, def: 18, as: 1.2 },
      grow: { hp: 60, atk: 5.5, def: 1.8, as: 0.012 },
      range: 1.2, speed: 2.6, hitsAir: false, ranged: false,
      skills: {
        s1: {
          name: { vi: 'Lướt Chớp', en: 'Blitz Dash' }, icon: '💨', aim: 'direction',
          desc: { vi: 'Lướt về phía trước, gây sát thương vùng và choáng 1s.', en: 'Dash forward, deal area damage and stun 1s.' },
          cd: 10, cdLv: -0.5, dist: 4, radius: 1.6, dmg: 60, dmgLv: 18, atkRatio: 0.4, stun: 1.0,
        },
        s2: {
          name: { vi: 'Dậm Đất', en: 'Quake Stomp' }, icon: '💥', aim: 'none',
          desc: { vi: 'Dậm đất gây sát thương và làm chậm 40% kẻ địch xung quanh.', en: 'Stomp: damage and slow nearby enemies by 40%.' },
          cd: 8, cdLv: -0.3, radius: 2.4, dmg: 55, dmgLv: 18, atkRatio: 0.4, slow: 0.4, slowDur: 2.5,
        },
        ult: {
          name: { vi: 'Hoá Khổng Lồ', en: 'Titan Form' }, icon: '🦍', aim: 'none',
          desc: { vi: 'Hoá to 30s: x1.5 máu, x1.5 tầm đánh, x1.5 công.', en: 'Grow giant for 30s: x1.5 HP, range and ATK.' },
          cd: [90, 75, 60], dur: 30, mult: 1.5,
        },
      },
    },

    godk: {
      name: 'Godk',
      icon: '🛡️',
      color: '#8e7cff',
      role: { vi: 'Đỡ đòn / Khống chế', en: 'Tank / Control' },
      desc: { vi: 'Rất trâu, che chắn đồng đội, khắc chế tướng cận chiến.', en: 'Very sturdy, protects allies, counters melee heroes.' },
      base: { hp: 1050, atk: 40, def: 55, as: 0.9 },
      grow: { hp: 95, atk: 4.0, def: 5.5, as: 0.01 },
      range: 1.2, speed: 2.0, hitsAir: false, ranged: false,
      skills: {
        s1: {
          name: { vi: 'Thành Luỹ', en: 'Bulwark' }, icon: '🔰', aim: 'none',
          desc: { vi: 'Tạo khiên cho bản thân và đồng minh gần (theo % máu). Có khiên thì kháng khống chế.', en: 'Shield self and nearby allies (% max HP). Shielded units are immune to CC.' },
          cd: 30, cdLv: -1.5, cdMin: 16, radius: 4.5, pct: 0.12, pctLv: 0.02, dur: 5,
        },
        s2: {
          name: { vi: 'Dấu Báo Thù', en: 'Vendetta Mark' }, icon: '🎯', aim: 'none',
          desc: { vi: 'Lần 1: đánh dấu kẻ địch gần nhất 8s. Lần 2: hồi % máu đã mất (x1.6 nếu mục tiêu là cận chiến).', en: 'Cast 1: mark nearest enemy for 8s. Cast 2: heal % of missing HP (x1.6 if the target is melee).' },
          cd: 14, cdLv: -0.6, range: 4.5, dur: 8, healPct: 0.22, healPctLv: 0.03, meleeBonus: 1.6,
        },
        ult: {
          name: { vi: 'Bước Nhảy Diệt Vong', en: 'Doom Leap' }, icon: '☄️', aim: 'point',
          desc: { vi: 'Chọn vị trí, nhảy tới gây sát thương vùng: vô hiệu tower, lính hoảng sợ, tướng choáng 2s.', en: 'Pick a spot and leap: disables towers, fears troops, stuns heroes 2s.' },
          cd: [80, 68, 56], range: 6, radius: 2.6, dmg: [100, 170, 240], atkRatio: 0.5,
          stunHero: 2, fearUnit: 2, towerDisable: [2.5, 3.5, 4.5],
        },
      },
    },

    winter: {
      name: 'Winter',
      icon: '❄️',
      color: '#5fd0f5',
      role: { vi: 'Pháp sư / Đánh xa', en: 'Mage / Ranged' },
      desc: { vi: 'Đánh xa, đánh được quân bay, đốt tank theo % máu. Khắc chế Godk.', en: 'Ranged, hits air, burns tanks by % HP. Counters Godk.' },
      base: { hp: 560, atk: 58, def: 12, as: 1.0 },
      grow: { hp: 52, atk: 7.5, def: 1.2, as: 0.02 },
      range: 5, speed: 2.4, hitsAir: true, ranged: true, projectile: 'frost',
      pen: 0.8, // sát thương phép: bỏ qua 80% thủ của mục tiêu → khắc tank
      skills: {
        s1: {
          name: { vi: 'Vùng Hoả Ngục', en: 'Ember Field' }, icon: '🔥', aim: 'point',
          desc: { vi: 'Tạo vùng lửa 4s, đứng càng lâu càng mất nhiều máu (+% máu tối đa).', en: '4s fire zone; the longer enemies stay, the more they burn (+% max HP).' },
          cd: 12, cdLv: -0.4, range: 7, radius: 2.1, dur: 4, dps: 18, dpsLv: 7, atkRatio: 0.25, ramp: 0.6, maxHpPct: 0.035,
        },
        s2: {
          name: { vi: 'Bước Gió', en: 'Gale Step' }, icon: '🌪️', aim: 'none',
          desc: { vi: 'Tăng 35% tốc chạy và 45% tốc đánh.', en: '+35% move speed and +45% attack speed.' },
          cd: 14, cdLv: -0.5, dur: 4, durLv: 0.25, move: 0.35, as: 0.45,
        },
        ult: {
          name: { vi: 'Triệu Hồi Phượng Hoàng', en: 'Phoenix Call' }, icon: '🐦‍🔥', aim: 'none',
          desc: { vi: 'Gọi phượng hoàng bay về phía tower gần nhất như lính.', en: 'Summon a phoenix that flies to the nearest tower like a troop.' },
          cd: [75, 64, 52], hp: [700, 1000, 1400], atk: [110, 160, 220],
        },
      },
    },
  };

  // Chỉ số gốc theo level (chưa tính buff)
  H.statsAt = (type, lv) => {
    const d = H[type];
    const n1 = Math.min(lv, 15) - 1, n2 = Math.max(0, lv - 15);
    const k = n1 + n2 * H.POST15_MULT;
    return {
      maxHp: Math.round(d.base.hp + d.grow.hp * k),
      atk: Math.round(d.base.atk + d.grow.atk * k),
      def: Math.round(d.base.def + d.grow.def * k),
      as: +(d.base.as + d.grow.as * k).toFixed(3),
      range: d.range, speed: d.speed,
    };
  };
  H.ultLevelAt = (lv) => H.ULT_LEVELS.filter((x) => lv >= x).length;
  H.pointsAt = (lv) => lv - H.ultLevelAt(lv); // tổng điểm skill có được tới level này
  H.skillCd = (sk, lv) => {
    if (Array.isArray(sk.cd)) return sk.cd[Math.max(0, lv - 1)];
    return Math.max(sk.cdMin || 3, sk.cd + (sk.cdLv || 0) * (lv - 1));
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = H;
  else root.HEROES = H;
})(typeof window !== 'undefined' ? window : globalThis);
