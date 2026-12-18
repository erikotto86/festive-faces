/* Festive Faces snow: gentle flakes falling behind everything on the page.
 * Drawn on one fixed canvas that sits behind the content and ignores taps.
 * Off for people who ask their device for reduced motion. */
(function () {
  'use strict';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;border-radius:0';
  document.body.appendChild(c);
  const x = c.getContext('2d');
  let w = 0, h = 0, flakes = [];
  const flake = (anywhere) => {
    const depth = Math.random(); // far flakes are small, faint and slow
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : -10, r: 1 + depth * 3, v: 18 + depth * 45, sway: Math.random() * Math.PI * 2, a: 0.25 + depth * 0.55 };
  };
  function size() {
    const k = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    c.width = w * k;
    c.height = h * k;
    x.setTransform(k, 0, 0, k, 0, 0);
    const want = Math.round(Math.min(220, (w * h) / 9000)); // about 40 on a phone, 150 on a laptop
    while (flakes.length < want) flakes.push(flake(true));
    flakes.length = want;
  }
  window.addEventListener('resize', size);
  size();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); // a long pause (hidden tab) does not make the snow jump
    last = now;
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#fff';
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.v * dt;
      f.sway += dt * 0.8;
      f.x += Math.sin(f.sway) * f.r * 6 * dt;
      if (f.y > h + 10) flakes[i] = flake(false);
      x.globalAlpha = f.a;
      x.beginPath();
      x.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      x.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
