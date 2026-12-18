/* Festive Faces sound effects, made with the Web Audio API (no sound files).
 * Used by the host page and the phones. Browsers only allow sound after a
 * tap or click, so call wake() from one. */
(function () {
  'use strict';
  const KEY = 'festive-faces:sound';
  let audio = null;
  const on = () => localStorage.getItem(KEY) !== 'off';
  function wake() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) { audio = null; }
  }
  function note(freq, start, length, type, volume) {
    if (!audio || audio.state !== 'running' || !on()) return;
    const t = audio.currentTime + start, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume || 0.2, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }
  window.FestiveSound = {
    wake, on,
    set: (yes) => localStorage.setItem(KEY, yes ? 'on' : 'off'),
    /** One countdown tick; sharper for the last three seconds. */
    tick: (left) => (left <= 3 ? note(1320, 0, 0.18, 'square', 0.12) : note(880, 0, 0.09, 'sine', 0.15)),
    reveal: () => { [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.09, 0.5, 'triangle', 0.22)); note(1568, 0.36, 0.9, 'sine', 0.1); },
    /** For a player who got nothing right. */
    miss: () => { [392, 349, 311, 262].forEach((f, i) => note(f, i * 0.16, i === 3 ? 0.7 : 0.22, 'sawtooth', 0.1)); },
    lock: () => { note(660, 0, 0.08, 'sine', 0.18); note(990, 0.07, 0.12, 'sine', 0.18); },
    final: () => { [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => note(f, [0, 0.15, 0.3, 0.45, 0.75, 0.9, 1.05, 1.2][i], i === 7 ? 1.4 : 0.28, 'triangle', 0.22)); },
  };
})();
