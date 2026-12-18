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
    return { canvas: c, pts, thumb: t.toDataURL('image/jpeg', 0.85) };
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

  /* The Santa hat is painted once, in "hat units" (the head is 400 wide, the
   * origin is the top of the forehead), then stamped onto each mashup. It is
   * built from soft layered strokes (velvet folds) and thousands of short
   * strands (fur), so it reads as fabric rather than a flat cartoon shape. */
  const HAT = { left: 340, top: 420, w: 780, h: 530, k: 2 };
  let hatArt = null;
  function paintHat() {
    const c = document.createElement('canvas');
    c.width = HAT.w * HAT.k;
    c.height = HAT.h * HAT.k;
    const x = c.getContext('2d');
    x.scale(HAT.k, HAT.k);
    x.translate(HAT.left, HAT.top);
    x.lineCap = 'round';
    x.lineJoin = 'round';
    let seed = 20261225; // the same hat every time
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    /** A soft-edged stroke: many faint passes from wide to narrow (works in every browser, unlike canvas blur). */
    const soft = (path, color, wide, narrow, passes) => {
      x.strokeStyle = color;
      for (let i = 0; i < passes; i++) { x.lineWidth = wide + ((narrow - wide) * i) / (passes - 1); path(); x.stroke(); }
    };

    // ---- the red velvet body: a cone whose tip flops over to the right ----
    const body = () => {
      x.beginPath();
      x.moveTo(-236, -6);
      x.bezierCurveTo(-222, -190, -100, -352, 62, -358);
      x.bezierCurveTo(186, -362, 296, -280, 326, -146);
      x.bezierCurveTo(286, -206, 232, -238, 190, -226);
      x.bezierCurveTo(222, -160, 238, -80, 236, -6);
      x.closePath();
    };
    body();
    const red = x.createLinearGradient(-230, -260, 260, -40);
    red.addColorStop(0, '#cf1f2c');
    red.addColorStop(0.45, '#b3111d');
    red.addColorStop(1, '#6f0710');
    x.fillStyle = red;
    x.fill();
    x.save();
    body();
    x.clip();
    // light falling on the upper left of the cone
    soft(() => { x.beginPath(); x.moveTo(-150, -60); x.bezierCurveTo(-140, -190, -70, -280, 30, -310); }, 'rgba(255,120,110,.045)', 150, 20, 12);
    soft(() => { x.beginPath(); x.moveTo(60, -335); x.bezierCurveTo(160, -330, 240, -280, 285, -215); }, 'rgba(255,130,120,.04)', 60, 8, 10);
    // the crease where the tip folds over, and the shadow the tip casts on the cone
    soft(() => { x.beginPath(); x.moveTo(196, -222); x.bezierCurveTo(150, -250, 110, -262, 78, -300); }, 'rgba(40,0,4,.07)', 70, 6, 12);
    soft(() => { x.beginPath(); x.moveTo(200, -205); x.bezierCurveTo(232, -150, 240, -90, 236, -20); }, 'rgba(40,0,4,.06)', 90, 14, 10);
    // drape folds running up from the brim
    // a couple of loose drape folds (kept faint and uneven: regular ones look like ribs)
    [[-95, -30, -60, -170, 40, -265, 0.028, 70], [95, -30, 80, -120, 150, -205, 0.022, 54]].forEach(([x0, y0, x1, y1, x2, y2, al, wide]) => {
      soft(() => { x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x1, y1, x2, y2); }, `rgba(40,0,4,${al})`, wide, 10, 9);
    });
    // rounded edges: darker towards the outline, and under the brim line
    soft(body, 'rgba(30,0,3,.05)', 54, 4, 10);
    soft(() => { x.beginPath(); x.moveTo(-240, -38); x.quadraticCurveTo(0, -84, 240, -38); }, 'rgba(20,0,2,.08)', 60, 8, 10);
    // velvet grain
    for (let i = 0; i < 16000; i++) {
      x.fillStyle = rnd() < 0.5 ? 'rgba(255,170,160,.05)' : 'rgba(20,0,2,.06)';
      x.fillRect(-250 + rnd() * 600, -370 + rnd() * 380, 1.2, 1.2);
    }
    x.restore();

    // ---- fur: a base shape, then strands, darker on the side away from the light ----
    const strands = (n, place) => {
      for (let i = 0; i < n; i++) {
        const s = place();
        const len = 10 + rnd() * 18, g = Math.round(Math.max(150, Math.min(255, s.shade + (rnd() - 0.5) * 26)));
        x.strokeStyle = `rgba(${g},${g},${Math.min(255, g + 4)},${0.35 + rnd() * 0.4})`;
        x.lineWidth = 0.9 + rnd() * 1.5;
        x.beginPath();
        x.moveTo(s.x, s.y);
        // a slight curl so the strands are not ruler-straight
        x.quadraticCurveTo(s.x + Math.cos(s.a + 0.5) * len * 0.5, s.y + Math.sin(s.a + 0.5) * len * 0.5, s.x + Math.cos(s.a) * len, s.y + Math.sin(s.a) * len);
        x.stroke();
      }
    };
    // brim: a band that bows up in the middle
    const mid = (px) => 4 - 26 * (1 - (px / 265) * (px / 265));
    x.strokeStyle = '#dedee4';
    x.lineWidth = 78;
    x.beginPath();
    x.moveTo(-262, mid(-262));
    x.quadraticCurveTo(0, mid(0) * 2 - mid(-262), 262, mid(262));
    x.stroke();
    strands(15000, () => {
      const px = (rnd() * 2 - 1) * 278, v = (rnd() + rnd()) - 1; // v: -1 top edge .. 1 bottom edge, mostly middle
      const half = 46 * Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.abs(px) / 300, 6)));
      return {
        x: px, y: mid(px) + v * half,
        a: Math.atan2(0.45 + v * 0.9, (px / 278) * 0.7) + (rnd() - 0.5) * 1.5,
        shade: 246 - 46 * Math.max(0, v) - 26 * Math.pow(Math.abs(px) / 278, 3) + 6 * Math.min(0, v),
      };
    });
    // pom on the tip
    const PX = 330, PY = -128, PR = 52;
    x.fillStyle = '#dcdce2';
    x.beginPath();
    x.arc(PX, PY, PR, 0, Math.PI * 2);
    x.fill();
    strands(6000, () => {
      const r = PR * Math.sqrt(rnd()), t = rnd() * Math.PI * 2, ux = Math.cos(t), uy = Math.sin(t);
      return { x: PX + ux * r, y: PY + uy * r, a: t + (rnd() - 0.5) * 1.6, shade: 232 - 44 * (r / PR) * (ux * 0.55 + uy * 0.75) };
    });
    return c;
  }
  function hat(ctx, pts) {
    const top = pts[10], l = pts[234], r = pts[454];
    const width = Math.hypot(r[0] - l[0], r[1] - l[1]);
    hatArt = hatArt || paintHat();
    ctx.save();
    ctx.translate(top[0], top[1]);
    ctx.rotate(Math.atan2(r[1] - l[1], r[0] - l[0]));
    ctx.scale(width / 400, width / 400);
    // the shadow the brim casts on the forehead
    const shade = ctx.createRadialGradient(0, 30, 10, 0, 30, 260);
    shade.addColorStop(0, 'rgba(0,0,0,.34)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(0, 34);
    ctx.scale(1, 0.26);
    ctx.fillStyle = shade;
    ctx.fillRect(-270, -230, 540, 520);
    ctx.restore();
    ctx.shadowColor = 'rgba(0,0,0,.3)';
    ctx.shadowBlur = 16 * (width / 400);
    ctx.shadowOffsetY = 4 * (width / 400);
    ctx.drawImage(hatArt, -HAT.left, -HAT.top, HAT.w, HAT.h);
    ctx.restore();
  }

  /** Draw the morph of headshots `a` and `b` (from read()) onto `out`.
   *  Hair and background come from `a`. */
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
    backdrop(fctx, W);
    fctx.drawImage(wa, 0, 0);
    hat(fctx, shape);
    const ctx = out.getContext('2d');
    ctx.drawImage(final, 0, 0, out.width, out.height);
  }

  window.FestiveMashup = { ready, read, render, size: W };
})();
