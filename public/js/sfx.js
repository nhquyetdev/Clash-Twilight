// ============================================================
// js/sfx.js — Âm thanh tổng hợp bằng WebAudio (không cần file âm thanh)
// Sfx.play('hit') ... Âm lượng lưu ở localStorage 'rc_vol' (0–100).
// Muốn dùng file thật sau này: đặt vào sounds/<tên>.mp3 rồi đổi hàm play() để phát file.
// ============================================================
const Sfx = (() => {
  let ac = null, master = null;
  let vol = +(localStorage.getItem('rc_vol') ?? 60);
  const last = {};
  const GAP = { hit: 0.06, arrow: 0.05, magic: 0.08, fire: 0.08, frost: 0.08 };

  function ensure() {
    if (ac) return ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = vol / 100;
    master.connect(ac.destination);
    return ac;
  }
  // Trình duyệt chỉ cho phát âm thanh sau khi người dùng tương tác
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { ensure(); if (ac && ac.state === 'suspended') ac.resume(); }, { passive: true }));

  function setVolume(v) {
    vol = Math.max(0, Math.min(100, +v));
    localStorage.setItem('rc_vol', vol);
    if (master) master.gain.value = vol / 100;
  }

  // ---- khối dựng âm ----
  function tone(type, f0, f1, dur, gain, delay = 0) {
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(dur, gain, filterType, f0, f1, delay = 0) {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ac.currentTime + delay;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = filterType; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }

  const SOUNDS = {
    hit: () => noise(0.06, 0.25, 'bandpass', 1400, 700),
    arrow: () => tone('triangle', 1100, 500, 0.07, 0.12),
    magic: () => tone('sine', 500, 1300, 0.14, 0.12),
    frost: () => tone('sine', 1400, 900, 0.12, 0.1),
    fire: () => noise(0.16, 0.18, 'lowpass', 1800, 500),
    deploy: () => tone('sine', 320, 140, 0.1, 0.25),
    deny: () => tone('square', 180, 150, 0.12, 0.08),
    skill: () => noise(0.3, 0.25, 'bandpass', 400, 2200),
    ult: () => { tone('sawtooth', 220, 440, 0.5, 0.12); tone('sawtooth', 277, 554, 0.5, 0.08, 0.05); tone('sawtooth', 330, 660, 0.55, 0.08, 0.1); },
    heal: () => tone('sine', 700, 1050, 0.25, 0.1),
    boom: () => { noise(0.6, 0.5, 'lowpass', 900, 80); tone('sine', 90, 40, 0.5, 0.4); },
    tower: () => { noise(1.1, 0.6, 'lowpass', 700, 60); tone('sine', 70, 30, 0.9, 0.5); noise(0.5, 0.2, 'highpass', 2000, 800, 0.15); },
    level: () => { tone('triangle', 523, 523, 0.12, 0.15); tone('triangle', 659, 659, 0.12, 0.15, 0.1); tone('triangle', 784, 784, 0.2, 0.15, 0.2); },
    fast: () => { for (let i = 0; i < 4; i++) tone('square', 440 + i * 110, 440 + i * 110, 0.1, 0.06, i * 0.09); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.3, 0.18, i * 0.14)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f, 0.35, 0.16, i * 0.18)),
    click: () => tone('sine', 900, 700, 0.04, 0.08),
    respawn: () => tone('sine', 400, 800, 0.3, 0.12),
  };

  function play(name) {
    if (vol <= 0 || !SOUNDS[name] || !ensure() || ac.state !== 'running') return;
    const now = ac.currentTime;
    if (now - (last[name] || 0) < (GAP[name] || 0.03)) return;
    last[name] = now;
    try { SOUNDS[name](); } catch (e) {}
  }

  return { play, setVolume, get volume() { return vol; } };
})();
