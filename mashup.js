/* Festive Faces mashup: morph two headshots into one new photo and put a
 * Santa hat on it. Runs in the host's browser.
 *
 * How: find 468 face landmarks in each photo (MediaPipe Face Landmarker),
 * average the two shapes, warp both photos onto that shape triangle by
 * triangle, then blend the two faces 50/50 inside a soft face outline. The
 * hair and ears come from the first photo, so the result reads as one
 * picture of one person. Each headshot's background is cut away first
 * (MediaPipe selfie segmenter) and replaced with a festive backdrop. */
(function () {
  'use strict';
  const W = 800; // working and output size (square)
  const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  const SEGMENT = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
  const DELAUNATOR = 'https://cdn.jsdelivr.net/npm/delaunator@5.0.1/delaunator.min.js';
  // MediaPipe's face outline, in order round the face
  const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const EDGE = [[0, 0], [W / 2, 0], [W, 0], [W, W / 2], [W, W], [W / 2, W], [0, W], [0, W / 2]];

  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c; };

  let toolsP;
  /** Load the landmark model and the triangulation library (once). */
  function ready() {
    if (!toolsP) {
      toolsP = (async () => {
        const script = new Promise((res, rej) => {
          if (window.Delaunator) return res();
          const s = document.createElement('script');
          s.src = DELAUNATOR;
          s.onload = res;
          s.onerror = () => rej(new Error('Could not load the face blender (offline?)'));
          document.head.appendChild(s);
        });
        const vision = await import(VISION + '/vision_bundle.mjs');
        const files = await vision.FilesetResolver.forVisionTasks(VISION + '/wasm');
        const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'IMAGE', numFaces: 1 });
        let marker;
        try { marker = await vision.FaceLandmarker.createFromOptions(files, opts('GPU')); }
        catch (e) { marker = await vision.FaceLandmarker.createFromOptions(files, opts('CPU')); }
        const segOpts = (delegate) => ({ baseOptions: { modelAssetPath: SEGMENT, delegate }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
        let cutter = null;
        try { cutter = await vision.ImageSegmenter.createFromOptions(files, segOpts('GPU')); }
        catch (e) {
          try { cutter = await vision.ImageSegmenter.createFromOptions(files, segOpts('CPU')); }
          catch (e2) { cutter = null; } // no cut-out: photos keep their own backgrounds
        }
        await script;
        await hatLoaded;
        await suitLoaded;
        return { marker, cutter };
      })();
      toolsP.catch(() => { toolsP = null; });
    }
    return toolsP;
  }

  /** Festive backdrop that goes behind every cut-out person. */
  function backdrop(ctx, size) {
    const g = ctx.createRadialGradient(size * 0.5, size * 0.4, size * 0.1, size * 0.5, size * 0.5, size * 0.75);
    g.addColorStop(0, '#c1121f');
    g.addColorStop(1, '#5c0a12');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
      ctx.beginPath();
      ctx.arc(r() * size, r() * size, (2 + r() * 7) * (size / 800), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
      ctx.fill();
    }
  }

  /** Erase everything in `c` that is not the person. `at` is a point on the face. */
  /* The oval the guest lined the face up in (see the editor in app.js), as
   * fractions of the headshot: centre, and half-width / half-height. */
  const FRAME = { cx: 0.5, cy: 0.57, rx: 0.24, ry: 0.24 / 0.77 };
  /** Keeps only what is inside that oval, with a soft edge. */
  function frame(c) {
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.translate(FRAME.cx * W, FRAME.cy * W);
    ctx.scale(FRAME.rx * W, FRAME.ry * W);
    const g = ctx.createRadialGradient(0, 0, 0.93, 0, 0, 1);
    g.addColorStop(0, '#000');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }
  function cutOut(cutter, c, at) {
    const res = cutter.segment(c);
    const masks = res.confidenceMasks || [];
    if (!masks.length) return;
    const mw = masks[0].width, mh = masks[0].height;
    const probe = Math.min(mh - 1, Math.max(0, Math.round((at[1] / W) * mh))) * mw + Math.min(mw - 1, Math.max(0, Math.round((at[0] / W) * mw)));
    // which mask means "person" is not fixed across models: take the one that is high on the face
    const arrays = masks.map((m) => m.getAsFloat32Array());
    let person = arrays[0], invert = false;
    arrays.forEach((arr) => { if (arr[probe] > person[probe]) person = arr; });
    if (person[probe] < 0.5) invert = true;
    const mc = document.createElement('canvas');
    mc.width = mw; mc.height = mh;
    const mctx = mc.getContext('2d');
    const img = mctx.createImageData(mw, mh);
    for (let i = 0; i < person.length; i++) {
      let v = invert ? 1 - person[i] : person[i];
      v = Math.min(1, Math.max(0, (v - 0.35) / 0.3)); // firm up the edge
      img.data[i * 4 + 3] = v * 255;
    }
    mctx.putImageData(img, 0, 0);
    masks.forEach((m) => m.close());
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mc, 0, 0, W, W);
    ctx.restore();
  }

  /** Read a headshot: returns { canvas, pts, thumb } or null when no face is
   *  found. `canvas` is the person on a transparent background; `thumb` is a
   *  small picture of them on the backdrop, for the reveal. */
  async function read(img) {
    const { marker, cutter } = await ready();
    const c = canvas();
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, W, W);
    const found = marker.detect(c).faceLandmarks;
    if (!found || !found.length) return null;
    const pts = found[0].slice(0, 468).map((p) => [p.x * W, p.y * W]);
    if (cutter) { try { cutOut(cutter, c, pts[4]); } catch (e) { /* keep the original background */ } }
    const t = document.createElement('canvas');
    t.width = t.height = 400;
    const tctx = t.getContext('2d');
    backdrop(tctx, 400);
    tctx.drawImage(c, 0, 0, 400, 400);
    const thumb = t.toDataURL('image/jpeg', 0.85); // the reveal shows the whole headshot
    frame(c);
    return { canvas: c, pts, thumb };
  }

  /** Redraw `src` so each point in `from` lands on the matching point in `to`. */
  function warp(src, from, to, tris) {
    const out = canvas();
    const ctx = out.getContext('2d', { willReadFrequently: true });
    for (let t = 0; t < tris.length; t += 3) {
      const i = tris[t], j = tris[t + 1], k = tris[t + 2];
      const [x0, y0] = from[i], [x1, y1] = from[j], [x2, y2] = from[k];
      const [u0, v0] = to[i], [u1, v1] = to[j], [u2, v2] = to[k];
      const den = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);
      if (Math.abs(den) < 1e-6) continue;
      const a = (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / den;
      const c = (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / den;
      const e = (u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) / den;
      const b = (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / den;
      const d = (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / den;
      const f = (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / den;
      // grow the clip triangle a touch so neighbours overlap instead of leaving seams
      const gx = (u0 + u1 + u2) / 3, gy = (v0 + v1 + v2) / 3;
      const grow = (u, v) => { const dx = u - gx, dy = v - gy, l = Math.hypot(dx, dy) || 1; return [u + (dx / l) * 1.2, v + (dy / l) * 1.2]; };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(...grow(u0, v0));
      ctx.lineTo(...grow(u1, v1));
      ctx.lineTo(...grow(u2, v2));
      ctx.closePath();
      ctx.clip();
      ctx.setTransform(a, b, c, d, e, f);
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    }
    return out;
  }

  /** Soft-edged mask of the face outline (alpha 0..255 per pixel). */
  function faceMask(pts) {
    const k = 16, small = document.createElement('canvas');
    small.width = small.height = W / k;
    const s = small.getContext('2d');
    // pull the outline in a little so the blend stays on skin, not hair
    const cx = OVAL.reduce((n, i) => n + pts[i][0], 0) / OVAL.length;
    const cy = OVAL.reduce((n, i) => n + pts[i][1], 0) / OVAL.length;
    s.beginPath();
    OVAL.forEach((i, n) => {
      const x = (cx + (pts[i][0] - cx) * 0.93) / k, y = (cy + (pts[i][1] - cy) * 0.93) / k;
      n ? s.lineTo(x, y) : s.moveTo(x, y);
    });
    s.closePath();
    s.fillStyle = '#fff';
    s.fill();
    const big = canvas(), b = big.getContext('2d', { willReadFrequently: true });
    b.imageSmoothingQuality = 'high';
    b.drawImage(small, 0, 0, W, W); // scaling up is what feathers the edge
    return b.getImageData(0, 0, W, W).data;
  }

  /* The Santa hat is a cut-out photo (hat.png). These say where its fur brim
   * is in the picture, and how it sits on a head:
   *   fit   brim width as a multiple of the head's width (ear to ear)
   *   drop  how far below the top of the forehead the brim's lower edge comes,
   *         as a fraction of the head's width */
  const HAT = { src: 'hat.png?v=1', brimLeft: 95, brimRight: 568, brimBottom: 515, fit: 1.3, drop: 0.15 };
  const hatImg = new Image();
  const hatLoaded = new Promise((res) => { hatImg.onload = res; hatImg.onerror = res; }); // no picture: no hat, the show still runs
  hatImg.src = HAT.src;
  function hat(ctx, pts) {
    if (!hatImg.naturalWidth) return;
    const top = pts[10], l = pts[234], r = pts[454];
    const width = Math.hypot(r[0] - l[0], r[1] - l[1]);
    const k = (width * HAT.fit) / (HAT.brimRight - HAT.brimLeft); // canvas pixels per picture pixel
    ctx.save();
    ctx.translate(top[0], top[1]);
    ctx.rotate(Math.atan2(r[1] - l[1], r[0] - l[0]));
    // the shadow the brim casts on the forehead
    const reach = width * 0.62;
    const shade = ctx.createRadialGradient(0, 0, reach * 0.05, 0, 0, reach);
    shade.addColorStop(0, 'rgba(0,0,0,.34)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(0, width * (HAT.drop - 0.02));
    ctx.scale(1, 0.24);
    ctx.fillStyle = shade;
    ctx.fillRect(-reach, -reach, reach * 2, reach * 2);
    ctx.restore();
    ctx.shadowColor = 'rgba(0,0,0,.3)';
    ctx.shadowBlur = width * 0.04;
    ctx.shadowOffsetY = width * 0.01;
    ctx.drawImage(hatImg, -((HAT.brimLeft + HAT.brimRight) / 2) * k, width * HAT.drop - HAT.brimBottom * k, hatImg.naturalWidth * k, hatImg.naturalHeight * k);
    ctx.restore();
  }

  /* The Santa suit is a cut-out photo too (suit.png): a fur collar and red
   * coat with a bare neck. It is drawn over the bottom of the photo, and then
   * the face is drawn again on top of it, so the neck tucks under the chin.
   * To blend it in, the neck is tinted to the face's skin tone.
   *   chinX, chinY  where the chin sits in the picture
   *   headWidth     how wide (ear to ear) a head that fits the collar is, in picture pixels
   *   shoulder      how far down the coat's top edge is at the sides of the picture */
  const SUIT = { src: 'suit.png?v=2', chinX: 169, chinY: 64, headWidth: 158, shoulder: 110, neck: [114, 226, 128], fade: 10 };
  const suitImg = new Image();
  const suitLoaded = new Promise((res) => { suitImg.onload = res; suitImg.onerror = res; }); // no picture: no suit
  suitImg.src = SUIT.src;
  let suitBase = null; // { canvas, data, skin }: the picture with the neck's top edge faded, and how skin-like each pixel is
  function prepareSuit() {
    const c = document.createElement('canvas');
    c.width = suitImg.naturalWidth;
    c.height = suitImg.naturalHeight;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(suitImg, 0, 0);
    const img = x.getImageData(0, 0, c.width, c.height), d = img.data;
    const skin = new Float32Array(c.width * c.height), sum = [0, 0, 0];
    let total = 0;
    const [x0, x1, y1] = SUIT.neck;
    for (let px = x0; px < x1; px++) {
      let edge = -1; // the first solid pixel down this column is the neck's top edge
      for (let py = 0; py < y1; py++) {
        const i = (py * c.width + px) * 4;
        if (d[i + 3] < 12) continue;
        if (edge < 0) edge = py;
        // skin is warm (much more red than blue) but not the coat's pure red; the fur is nearly grey
        const s = d[i + 1] < 70 ? 0 : Math.max(0, Math.min(1, (d[i] - d[i + 2] - 28) / 25));
        skin[py * c.width + px] = s;
        if (s > 0.9) { total++; for (let k = 0; k < 3; k++) sum[k] += d[i + k]; }
        // near the top edge everything fades (the edge pixels are a dark outline), further down only skin does
        const t = Math.min(1, (py - edge) / SUIT.fade), near = py - edge < 4 ? 1 : s;
        if (near > 0) d[i + 3] *= 1 - near + near * t * t * (3 - 2 * t);
      }
    }
    const tone = sum.map((v) => v / (total || 1));
    return { canvas: c, ctx: x, img, skin, light: (tone[0] * 0.3 + tone[1] * 0.59 + tone[2] * 0.11) || 1 };
  }
  /** `faceCtx` is the canvas context holding the blended face, for reading its skin tone. */
  function suit(ctx, pts, faceCtx) {
    if (!suitImg.naturalWidth) return;
    suitBase = suitBase || prepareSuit();
    const S = suitBase, w = S.canvas.width, h = S.canvas.height;
    const chin = pts[152], l = pts[234], r = pts[454];
    const width = Math.hypot(r[0] - l[0], r[1] - l[1]);
    const k = width / SUIT.headWidth; // sized to the head, so the neck is a little narrower than the jaw
    // the face's skin tone: small patches on the chin and both cheeks
    const face = [0, 0, 0];
    let n = 0;
    [199, 205, 425].forEach((i) => {
      const q = faceCtx.getImageData(Math.round(pts[i][0]) - 4, Math.round(pts[i][1]) - 4, 9, 9).data;
      for (let j = 0; j < q.length; j += 4) { if (q[j + 3] < 200) continue; n++; face[0] += q[j]; face[1] += q[j + 1]; face[2] += q[j + 2]; }
    });
    const tinted = new ImageData(new Uint8ClampedArray(S.img.data), w, h), d = tinted.data;
    if (n) {
      // the neck keeps its own light and shade but takes the face's colour (grey for a black-and-white photo)
      for (let i = 0; i < S.skin.length; i++) {
        const s = S.skin[i];
        if (!s) continue;
        const j = i * 4, shade = (d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11) / S.light;
        for (let c = 0; c < 3; c++) d[j + c] = d[j + c] * (1 - s) + (face[c] / n) * shade * 0.94 * s;
      }
    }
    S.ctx.putImageData(tinted, 0, 0);
    const x0 = chin[0] - SUIT.chinX * k, y0 = chin[1] - SUIT.chinY * k, bottom = y0 + h * k;
    // The suit on its own layer: the picture, its coat carried out sideways to
    // both edges of the photo (wide shoulders), then its last row carried down.
    const layer = canvas(), L = layer.getContext('2d');
    L.imageSmoothingQuality = 'high';
    L.drawImage(S.canvas, x0, y0, w * k, h * k);
    if (x0 > 0) L.drawImage(S.canvas, 3, 0, 1, h, 0, y0, x0 + 3 * k + 1, h * k);
    if (x0 + w * k < W) L.drawImage(S.canvas, w - 4, 0, 1, h, x0 + (w - 4) * k - 1, y0, W - (x0 + (w - 4) * k) + 1, h * k);
    const row = Math.floor(bottom) - 3;
    if (row < W - 1 && row > 0) L.drawImage(layer, 0, row, W, 1, 0, row, W, W - row);
    // round the carried-out coat off into shoulders that drop away to the sides
    const xl = x0 + 4 * k, xr = x0 + (w - 4) * k, ys = y0 + SUIT.shoulder * k, reach = width * 0.42;
    L.globalCompositeOperation = 'destination-in';
    L.beginPath();
    L.moveTo(xl, 0);
    L.lineTo(xr, 0);
    L.lineTo(xr, ys);
    L.quadraticCurveTo(xr + reach, ys + reach * 0.15, xr + reach * 1.15, W + 2);
    L.lineTo(xl - reach * 1.15, W + 2);
    L.quadraticCurveTo(xl - reach, ys + reach * 0.15, xl, ys);
    L.closePath();
    L.fill();
    L.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer, 0, 0);
  }

  /** Santa's white hair: fluffy, curly puffs down both sides of the face, from
   *  under the hat to the jaw. Drawn behind the face, so only what sticks out shows. */
  function hair(ctx, pts) {
    const l = pts[234], r = pts[454];
    const width = Math.hypot(r[0] - l[0], r[1] - l[1]);
    const cx = OVAL.reduce((n, i) => n + pts[i][0], 0) / OVAL.length, cy = OVAL.reduce((n, i) => n + pts[i][1], 0) / OVAL.length;
    let seed = 1225; // the same locks every time a picture is redrawn
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // the face outline from the top of the forehead down to the corner of the jaw, on each side
    const sides = [OVAL.slice(0, 12), [OVAL[0]].concat(OVAL.slice(25).reverse())];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    sides.forEach((ids, side) => {
      const out = side ? -1 : 1; // which way is away from the face
      // points pushed out from the face by `far` (a fraction of the head's width)
      const path = (far) => ids.map((i) => { const dx = pts[i][0] - cx, dy = pts[i][1] - cy, d = Math.hypot(dx, dy) || 1; return [pts[i][0] + (dx / d) * far * width, pts[i][1] + (dy / d) * far * width]; });
      // fluffy puffs down the side of the face, getting bigger towards the jaw
      const line = path(0.07), puffs = [];
      for (let n = 0; n < 16; n++) {
        const t = (n / 15) * (ids.length - 1), i = Math.min(ids.length - 2, Math.floor(t)), f = t - i;
        const low = n / 15; // 0 under the hat, 1 at the jaw
        puffs.push({
          x: line[i][0] + (line[i + 1][0] - line[i][0]) * f + (rnd() - 0.5) * width * 0.04 + out * width * 0.05 * low,
          y: line[i][1] + (line[i + 1][1] - line[i][1]) * f + (rnd() - 0.5) * width * 0.03,
          r: width * (0.085 + 0.065 * low + rnd() * 0.03),
        });
        // extra puffs further out on the lower half, for a lumpy, cloud-like outline
        if (n > 4 && n % 2) puffs.push({ x: puffs[puffs.length - 1].x + out * width * (0.07 + rnd() * 0.06), y: puffs[puffs.length - 1].y + (rnd() - 0.3) * width * 0.06, r: width * (0.06 + rnd() * 0.05) });
      }
      puffs.forEach((p) => {
        const g = ctx.createRadialGradient(p.x - p.r * 0.25, p.y - p.r * 0.3, p.r * 0.1, p.x, p.y, p.r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.7, '#ececf0');
        g.addColorStop(1, '#cfcfd8'); // a shaded rim gives each puff some roundness
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      // curls: little arcs all over the puffs and just past their edges, so the outline is fuzzy
      for (let n = 0; n < 3000; n++) {
        const p = puffs[Math.floor(rnd() * puffs.length)];
        const d = p.r * 1.08 * Math.sqrt(rnd()), at = rnd() * Math.PI * 2;
        const x = p.x + Math.cos(at) * d, y = p.y + Math.sin(at) * d;
        const edge = d / p.r, g = Math.round(250 - edge * 30 - (rnd() < 0.3 ? 28 : 0) + (rnd() - 0.5) * 14);
        const start = rnd() * Math.PI * 2;
        ctx.strokeStyle = `rgba(${g},${g},${Math.min(255, g + 6)},${0.5 + rnd() * 0.45})`;
        ctx.lineWidth = width * (0.004 + rnd() * 0.006);
        ctx.beginPath();
        ctx.arc(x, y, width * (0.012 + rnd() * 0.028), start, start + 1.6 + rnd() * 3);
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  /** Draws just the face (inside its outline, soft-edged) from `photo` over whatever is on `ctx`. */
  function faceOver(ctx, photo, pts) {
    const k = 8, small = document.createElement('canvas');
    small.width = small.height = W / k;
    const s = small.getContext('2d');
    s.beginPath();
    OVAL.forEach((i, n) => (n ? s.lineTo(pts[i][0] / k, pts[i][1] / k) : s.moveTo(pts[i][0] / k, pts[i][1] / k)));
    s.closePath();
    s.fill();
    const top = canvas(), t = top.getContext('2d');
    t.imageSmoothingQuality = 'high';
    t.drawImage(small, 0, 0, W, W); // scaling up feathers the edge
    t.globalCompositeOperation = 'source-in';
    t.drawImage(photo, 0, 0);
    ctx.drawImage(top, 0, 0);
  }

  /** Draw the morph of headshots `a` and `b` (from read()) onto `out`.
   *  Only what was inside each headshot's oval is shown (from `a`, with the blended face). */
  function render(out, a, b) {
    const shape = a.pts.map((p, i) => [(p[0] + b.pts[i][0]) / 2, (p[1] + b.pts[i][1]) / 2]);
    const to = shape.concat(EDGE);
    const tris = window.Delaunator.from(to).triangles;
    const wa = warp(a.canvas, a.pts.concat(EDGE), to, tris);
    const wb = warp(b.canvas, b.pts.concat(EDGE), to, tris);
    const actx = wa.getContext('2d');
    const A = actx.getImageData(0, 0, W, W), B = wb.getContext('2d').getImageData(0, 0, W, W).data;
    const m = faceMask(shape), p = A.data;
    // match B's skin tone and contrast to A's inside the face, per channel
    const sum = [0, 0, 0, 0, 0, 0], sq = [0, 0, 0, 0, 0, 0];
    let n = 0;
    for (let i = 0; i < p.length; i += 4) {
      if (m[i + 3] < 200) continue;
      n++;
      for (let c = 0; c < 3; c++) {
        sum[c] += p[i + c]; sq[c] += p[i + c] * p[i + c];
        sum[c + 3] += B[i + c]; sq[c + 3] += B[i + c] * B[i + c];
      }
    }
    const mean = sum.map((s) => s / (n || 1));
    const dev = sq.map((s, c) => Math.sqrt(Math.max(1, s / (n || 1) - mean[c] * mean[c])));
    for (let i = 0; i < p.length; i += 4) {
      const w = (m[i + 3] / 255) * 0.5;
      if (!w) continue;
      for (let c = 0; c < 3; c++) {
        const gain = Math.min(1.6, Math.max(0.6, dev[c] / dev[c + 3]));
        const matched = (B[i + c] - mean[c + 3]) * gain + mean[c];
        p[i + c] = p[i + c] * (1 - w) + matched * w;
      }
    }
    actx.putImageData(A, 0, 0);
    const final = canvas(), fctx = final.getContext('2d');
    // From the photos only what was inside the guest's oval is kept (the head).
    // Backdrop, the head, the suit over its lower part, the face again over
    // the suit's neck, and the hat.
    backdrop(fctx, W);
    fctx.drawImage(wa, 0, 0);
    hair(fctx, shape);
    suit(fctx, shape, actx);
    faceOver(fctx, wa, shape);
    hat(fctx, shape);
    const ctx = out.getContext('2d');
    ctx.drawImage(final, 0, 0, out.width, out.height);
  }

  window.FestiveMashup = { ready, read, render, size: W };
})();
