// ============================================================
// js/art.js — Ảnh đại diện thẻ bài / tướng cho giao diện
//   img/cards/<thẻ>.png        vd. golem.png, fire_rain.png
//   img/cards/hero_<loại>.png  vd. hero_alpha.png
// Chưa có ảnh thì dùng biểu tượng emoji như cũ.
// (Ảnh pixel hiện tại được tạo bằng tools/pixel_art.py)
// ============================================================
const Art = (() => {
  let have = null;
  const waiters = [];
  fetch('/api/images').then((r) => r.json()).catch(() => []).then((list) => {
    have = new Set(list);
    waiters.forEach((fn) => fn());
  });

  function src(name) {
    const p = `img/cards/${name}.png`;
    return have && have.has(p) ? p : null;
  }
  // Trả về HTML: <img> nếu có ảnh, không thì emoji
  function icon(name, emoji, cls = '') {
    const s = src(name);
    return s ? `<img class="art ${cls}" src="${s}" alt="" draggable="false">` : emoji;
  }
  function onReady(fn) { if (have) fn(); else waiters.push(fn); }

  return { src, icon, onReady };
})();
