/* Festive Faces scenes. Each one draws a 1024 x 1024 picture around a face.
 * `face` is a canvas holding the cropped headshot (an upright oval's bounding
 * box); `name` is who is in the picture. Everything is drawn in code, so
 * there are no image files to load. */
(function () {
  'use strict';
  const S = 1024;
  const TAU = Math.PI * 2;

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function bg(ctx, top, bottom) {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  function circle(ctx, x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function oval(ctx, x, y, rx, ry, fill, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function box(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function poly(ctx, pts, fill) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function line(ctx, pts, color, width) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  function snow(ctx, n, seed, alpha) {
    const r = rng(seed);
    ctx.fillStyle = `rgba(255,255,255,${alpha || 0.9})`;
    for (let i = 0; i < n; i++) circle(ctx, r() * S, r() * S, 2 + r() * 7);
  }
  /** Draw the face as an oval `h` tall centred on (cx, cy); returns its width. */
  function putFace(ctx, face, cx, cy, h) {
    const w = (h * face.width) / face.height;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, TAU);
    ctx.clip();
    ctx.drawImage(face, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
    return w;
  }
  /** Average colour of the cheeks, for ears and the like. */
  function skin(face) {
    try {
      const w = Math.round(face.width * 0.3), h = Math.round(face.height * 0.12);
      const d = face.getContext('2d').getImageData(Math.round(face.width * 0.35), Math.round(face.height * 0.52), w, h).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
    } catch (e) {
      return '#e0b090';
    }
  }
  function caption(ctx, text) {
    box(ctx, 112, 878, 800, 104, 22, '#c1121f');
    ctx.strokeStyle = '#f4c95d';
    ctx.lineWidth = 7;
    ctx.stroke();
    let size = 60;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    do {
      ctx.font = `800 ${size}px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
      size -= 3;
    } while (ctx.measureText(text).width > 740 && size > 20);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, S / 2, 932);
  }

  function elf(ctx, face) {
    bg(ctx, '#157347', '#0a3622');
    snow(ctx, 70, 11, 0.55);
    // tunic
    ctx.beginPath();
    ctx.moveTo(210, S);
    ctx.lineTo(320, 730);
    ctx.quadraticCurveTo(512, 640, 704, 730);
    ctx.lineTo(814, S);
    ctx.closePath();
    ctx.fillStyle = '#25a244';
    ctx.fill();
    // ears
    const tone = skin(face);
    poly(ctx, [[372, 430], [240, 340], [366, 520]], tone);
    poly(ctx, [[652, 430], [784, 340], [658, 520]], tone);
    putFace(ctx, face, 512, 470, 420);
    // zigzag collar with bells
    for (let i = 0; i < 7; i++) {
      const x = 330 + i * 52;
      const dip = Math.sin((i / 6) * Math.PI) * 26;
      poly(ctx, [[x, 668 + dip], [x + 52, 668 + dip], [x + 26, 748 + dip]], '#d62839');
      circle(ctx, x + 26, 752 + dip, 11, '#f4c95d');
    }
    // floppy hat
    ctx.beginPath();
    ctx.moveTo(335, 335);
    ctx.quadraticCurveTo(430, 50, 730, 130);
    ctx.quadraticCurveTo(630, 220, 689, 335);
    ctx.closePath();
    ctx.fillStyle = '#25a244';
    ctx.fill();
    box(ctx, 312, 300, 400, 60, 30, '#d62839');
    circle(ctx, 736, 134, 30, '#f4c95d');
    circle(ctx, 728, 126, 9, '#fff3c4');
  }

  function santa(ctx, face) {
    bg(ctx, '#1d3557', '#0b1b33');
    snow(ctx, 90, 23);
    // coat
    ctx.beginPath();
    ctx.moveTo(170, S);
    ctx.quadraticCurveTo(200, 700, 512, 680);
    ctx.quadraticCurveTo(824, 700, 854, S);
    ctx.closePath();
    ctx.fillStyle = '#d62839';
    ctx.fill();
    box(ctx, 467, 690, 90, 340, 0, '#fff');
    // beard behind the face
    oval(ctx, 512, 610, 235, 225, '#fff');
    const w = putFace(ctx, face, 512, 460, 420);
    // fluffy beard edge over the jaw
    for (let a = 15; a <= 165; a += 15) {
      const t = (a * Math.PI) / 180;
      circle(ctx, 512 + Math.cos(t) * (w / 2 + 6), 460 + Math.sin(t) * 216, 46, '#fff');
    }
    // hat
    ctx.beginPath();
    ctx.moveTo(332, 330);
    ctx.quadraticCurveTo(470, 30, 770, 250);
    ctx.quadraticCurveTo(650, 190, 692, 330);
    ctx.closePath();
    ctx.fillStyle = '#d62839';
    ctx.fill();
    box(ctx, 300, 290, 424, 76, 38, '#fff');
    circle(ctx, 778, 258, 48, '#fff');
  }

  function snowman(ctx, face) {
    bg(ctx, '#16335c', '#3a6ea5');
    oval(ctx, 512, 1010, 720, 170, '#eef6ff');
    // stick arms
    line(ctx, [[300, 780], [120, 640]], '#6b4423', 16);
    line(ctx, [[180, 687], [130, 720]], '#6b4423', 12);
    line(ctx, [[170, 679], [170, 610]], '#6b4423', 12);
    line(ctx, [[724, 780], [904, 640]], '#6b4423', 16);
    line(ctx, [[844, 687], [894, 720]], '#6b4423', 12);
    line(ctx, [[854, 679], [854, 610]], '#6b4423', 12);
    circle(ctx, 512, 820, 260, '#fff');
    circle(ctx, 512, 430, 255, '#fff');
    putFace(ctx, face, 512, 445, 380);
    // carrot nose
    poly(ctx, [[500, 452], [640, 500], [500, 498]], '#f77f00');
    // scarf
    box(ctx, 322, 628, 380, 64, 32, '#d62839');
    box(ctx, 590, 660, 70, 170, 14, '#d62839');
    for (let y = 700; y < 820; y += 40) box(ctx, 590, y, 70, 16, 0, '#fff');
    // coal buttons
    circle(ctx, 512, 760, 20, '#222');
    circle(ctx, 512, 840, 20, '#222');
    // top hat
    box(ctx, 380, 40, 264, 180, 12, '#1b1b1b');
    box(ctx, 380, 165, 264, 40, 0, '#d62839');
    box(ctx, 300, 200, 424, 40, 20, '#1b1b1b');
    snow(ctx, 80, 37);
  }

  function reindeer(ctx, face) {
    bg(ctx, '#0e6073', '#05303a');
    snow(ctx, 70, 41, 0.6);
    // antlers
    const tan = '#d9b382';
    [[1, 0], [-1, S]].forEach(([k, o]) => {
      const X = (x) => (k === 1 ? x : o - x);
      line(ctx, [[X(410), 260], [X(330), 150], [X(300), 40]], tan, 30);
      line(ctx, [[X(345), 170], [X(230), 150]], tan, 24);
      line(ctx, [[X(312), 95], [X(380), 40]], tan, 22);
    });
    // neck and collar
    poly(ctx, [[360, S], [390, 700], [634, 700], [664, S]], '#8a5a2b');
    // ears
    oval(ctx, 275, 330, 100, 50, '#8a5a2b', -0.5);
    oval(ctx, 275, 330, 62, 26, '#e8b4a0', -0.5);
    oval(ctx, 749, 330, 100, 50, '#8a5a2b', 0.5);
    oval(ctx, 749, 330, 62, 26, '#e8b4a0', 0.5);
    // head
    oval(ctx, 512, 475, 240, 295, '#8a5a2b');
    putFace(ctx, face, 512, 470, 430);
    // glowing red nose
    ctx.save();
    ctx.shadowColor = '#ff2d2d';
    ctx.shadowBlur = 50;
    circle(ctx, 512, 520, 50, '#e01b24');
    ctx.restore();
    circle(ctx, 496, 503, 14, 'rgba(255,255,255,.75)');
    // collar with bells
    box(ctx, 372, 760, 280, 54, 27, '#d62839');
    [430, 512, 594].forEach((x) => { circle(ctx, x, 822, 22, '#f4c95d'); circle(ctx, x, 828, 5, '#7a5c00'); });
  }

  function ornament(ctx, face) {
    bg(ctx, '#0f5132', '#05261a');
    // soft tree lights
    const r = rng(53);
    const lights = ['#ffd166', '#ef476f', '#06d6a0', '#8ecae6', '#fff'];
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < 26; i++) {
      ctx.shadowColor = ctx.fillStyle = lights[i % lights.length];
      ctx.shadowBlur = 30;
      circle(ctx, r() * S, r() * S, 10 + r() * 22);
    }
    ctx.restore();
    // branch
    line(ctx, [[-20, 40], [1044, 90]], '#5b3a1e', 18);
    for (let x = 10; x < S; x += 26) {
      const y = 42 + x * 0.047;
      line(ctx, [[x, y], [x - 24, y + 70]], '#1f8a4c', 7);
      line(ctx, [[x, y], [x + 20, y - 46]], '#1f8a4c', 7);
    }
    // string, cap, ball
    line(ctx, [[512, 66], [512, 190]], '#f4c95d', 6);
    ctx.beginPath();
    ctx.arc(512, 192, 20, 0, TAU);
    ctx.strokeStyle = '#f4c95d';
    ctx.lineWidth = 8;
    ctx.stroke();
    box(ctx, 462, 206, 100, 54, 10, '#f4c95d');
    const g = ctx.createRadialGradient(400, 420, 40, 512, 550, 320);
    g.addColorStop(0, '#ff5d6c');
    g.addColorStop(1, '#a30f1d');
    circle(ctx, 512, 550, 312, g);
    const w = putFace(ctx, face, 512, 556, 440);
    ctx.beginPath();
    ctx.ellipse(512, 556, w / 2, 220, 0, 0, TAU);
    ctx.strokeStyle = '#f4c95d';
    ctx.lineWidth = 12;
    ctx.stroke();
    oval(ctx, 300, 400, 36, 90, 'rgba(255,255,255,.35)', 0.6);
  }

  function globe(ctx, face) {
    bg(ctx, '#1b1f4b', '#43307a');
    snow(ctx, 40, 67, 0.5);
    // base (the caption sits on it)
    poly(ctx, [[230, 850], [794, 850], [850, 1010], [174, 1010]], '#7a4a21');
    const g = ctx.createRadialGradient(400, 300, 60, 512, 470, 420);
    g.addColorStop(0, '#d9f1ff');
    g.addColorStop(1, '#5aa9e6');
    circle(ctx, 512, 470, 400, g);
    ctx.save();
    ctx.beginPath();
    ctx.arc(512, 470, 400, 0, TAU);
    ctx.clip();
    oval(ctx, 512, 900, 460, 170, '#fff');
    [[215, 760, 1], [810, 770, 0.85]].forEach(([x, y, k]) => {
      box(ctx, x - 9 * k, y - 10, 18 * k, 50 * k, 0, '#6b4423');
      for (let i = 0; i < 3; i++) poly(ctx, [[x - (80 - i * 16) * k, y - i * 60 * k], [x + (80 - i * 16) * k, y - i * 60 * k], [x, y - (110 + i * 60) * k]], '#1f8a4c');
    });
    putFace(ctx, face, 512, 450, 430);
    box(ctx, 360, 640, 304, 60, 30, '#d62839');
    box(ctx, 400, 670, 64, 130, 14, '#d62839');
    for (let y = 706; y < 800; y += 36) box(ctx, 400, y, 64, 14, 0, '#fff');
    snow(ctx, 110, 71);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(512, 470, 400, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(512, 470, 350, Math.PI * 1.08, Math.PI * 1.42);
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  const LIST = [
    { id: 'elf', label: 'Elf', draw: elf, title: (n) => `${n} the Elf` },
    { id: 'santa', label: 'Santa', draw: santa, title: (n) => `Santa ${n}` },
    { id: 'snowman', label: 'Snowman', draw: snowman, title: (n) => `Frosty ${n}` },
    { id: 'reindeer', label: 'Reindeer', draw: reindeer, title: (n) => `${n} the Red-Nosed` },
    { id: 'ornament', label: 'Ornament', draw: ornament, title: (n) => `Ornamental ${n}` },
    { id: 'globe', label: 'Snow globe', draw: globe, title: (n) => `Snow Globe ${n}` },
  ];

  /** Draw scene `id` onto `canvas` at whatever size the canvas is. */
  function render(canvas, id, face, name) {
    const t = LIST.find((x) => x.id === id) || LIST[0];
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(canvas.width / S, canvas.height / S);
    t.draw(ctx, face);
    caption(ctx, t.title((name || '').trim() || 'Guest'));
    ctx.restore();
  }

  window.FestiveTemplates = { list: LIST, render, size: S };
})();
