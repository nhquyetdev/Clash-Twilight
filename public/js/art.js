// ============================================================
// js/art.js — Ảnh cho giao diện: thẻ bài, chân dung tướng, icon
//   img/cards/<thẻ>.png        vd. golem.png, fire_rain.png
//   img/cards/hero_<loại>.png  vd. hero_alpha.png, hero_winter_xmas.png (skin theo map)
//   img/icons/<tên>.png        vd. skill_winter_s1.png, attack.png, chat.png
// Ảnh có trong img/pixel.json → hiển thị sắc nét (pixel); ảnh khác → mượt.
// Chưa có ảnh thì dùng emoji như cũ.
// ============================================================
const Art = (() => {
  let have = null, pixel = new Set();
  const waiters = [];
  Promise.all([
    fetch('/api/images').then((r) => r.json()).catch(() => []),
    fetch('img/pixel.json').then((r) => r.json()).catch(() => []),
  ]).then(([list, px]) => {
    have = new Set(list); pixel = new Set(px);
    // tải sẵn icon để vẽ lên canvas (trạng thái, AI, đánh dấu…)
    for (const p of list) if (p.startsWith('img/icons/')) { const im = new Image(); im.src = p; imgs[p.slice(10, -4)] = im; }
    applyDom();
    waiters.splice(0).forEach((fn) => fn());
  });
  const imgs = {};

  // Phần tử HTML có data-ico="tên" → thay emoji bằng icon pixel (giữ emoji nếu chưa có ảnh)
  function applyDom(root = document) {
    root.querySelectorAll('[data-ico]').forEach((el) => {
      const p = src(el.dataset.ico, 'icons');
      if (p && !el.querySelector('img.ico')) el.innerHTML = tag(p, 'ico');
    });
  }
  // Ảnh icon cho canvas (null nếu chưa tải xong)
  function image(name) { const im = imgs[name]; return im && im.complete && im.naturalWidth ? im : null; }

  const pathOf = (name, folder) => `img/${folder}/${name}.png`;
  function src(name, folder = 'cards') {
    const p = pathOf(name, folder);
    return have && have.has(p) ? p : null;
  }
  function tag(p, cls) {
    return `<img class="art ${pixel.has(p) ? 'pixel' : 'smooth'} ${cls}" src="${p}" alt="" draggable="false">`;
  }
  // Ảnh thẻ / chân dung (hoặc emoji)
  function icon(name, emoji, cls = '') { const p = src(name); return p ? tag(p, cls) : emoji; }
  // Icon giao diện (hoặc emoji)
  function ico(name, emoji, cls = '') { const p = src(name, 'icons'); return p ? tag(p, 'ico ' + cls) : emoji; }
  function onReady(fn) { if (have) fn(); else waiters.push(fn); }

  return { src, icon, ico, image, applyDom, onReady };
})();
