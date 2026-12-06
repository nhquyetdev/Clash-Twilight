// ============================================================
// shared/items.js — ITEM CỦA HERO (tên, giá, chỉ số) — dùng chung server + client
//
// - Hero có SLOTS ô item. Mua món mới tốn 1 ô; nâng cấp món đã có KHÔNG tốn thêm ô.
// - Mua ở đâu cũng được (không cần về fountain).
// - tiers[i] = cấp i+1: cost = giá để mua / nâng lên cấp đó, val = TỔNG chỉ số ở cấp đó (không cộng dồn).
// - stat: 'hp' (+máu), 'atk' (+công), 'def' (+thủ), 'as' (+% tốc đánh), 'speed' (+% tốc chạy)
//
// Cân bằng (đo bằng tests/match5.js): trận 5 phút không phá nhà nào → ~1000–1100 vàng
//   = Giày (150) + 1 món nâng đủ 3 cấp (900). Phá được nhà → thêm 1–2 cấp nữa.
// ============================================================
(function (root) {
  const I = {
    SLOTS: 3,
    list: ['hp', 'atk', 'def', 'as', 'boots'],

    hp: {
      name: { vi: 'Tim Sinh Lực', en: 'Vital Heart' }, icon: '❤️', stat: 'hp',
      tiers: [{ cost: 200, val: 250 }, { cost: 300, val: 550 }, { cost: 400, val: 900 }],
    },
    atk: {
      name: { vi: 'Kiếm Hoàng Hôn', en: 'Twilight Blade' }, icon: '🗡️', stat: 'atk',
      tiers: [{ cost: 200, val: 18 }, { cost: 300, val: 38 }, { cost: 400, val: 62 }],
    },
    def: {
      name: { vi: 'Giáp Băng', en: 'Frost Plate' }, icon: '🛡️', stat: 'def',
      tiers: [{ cost: 200, val: 15 }, { cost: 300, val: 32 }, { cost: 400, val: 52 }],
    },
    as: {
      name: { vi: 'Găng Sấm', en: 'Thunder Gloves' }, icon: '⚡', stat: 'as',
      tiers: [{ cost: 200, val: 0.12 }, { cost: 300, val: 0.25 }, { cost: 400, val: 0.4 }],
    },
    boots: {
      name: { vi: 'Giày Gió', en: 'Wind Boots' }, icon: '👢', stat: 'speed',
      tiers: [{ cost: 150, val: 0.2 }],
    },
  };

  // Giá để lên cấp kế (null nếu đã tối đa). tier hiện tại: 0 = chưa có
  I.nextCost = (id, tier) => (I[id] && I[id].tiers[tier] ? I[id].tiers[tier].cost : null);

  // Mua / nâng được không? items = [[id, tier], ...]
  I.canBuy = (items, gold, id) => {
    const cur = items.find((x) => x[0] === id);
    const tier = cur ? cur[1] : 0;
    const cost = I.nextCost(id, tier);
    if (cost == null || gold < cost) return false;
    return !!cur || items.length < I.SLOTS;
  };
  I.anyAffordable = (items, gold) => I.list.some((id) => I.canBuy(items, gold, id));

  // Tổng chỉ số từ item: { hp, atk, def, as, speed }
  I.bonus = (items) => {
    const b = { hp: 0, atk: 0, def: 0, as: 0, speed: 0 };
    for (const [id, tier] of items) if (I[id] && tier > 0) b[I[id].stat] += I[id].tiers[tier - 1].val;
    return b;
  };

  // Hiển thị chỉ số (vd. +250 HP, +12% tốc đánh)
  I.label = (id, val) => {
    const s = I[id].stat;
    return s === 'as' || s === 'speed' ? `+${Math.round(val * 100)}%` : `+${val}`;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = I;
  else root.ITEMS = I;
})(typeof window !== 'undefined' ? window : globalThis);
