/* Festive Faces guest page: join with the invite code, take a headshot,
 * line the face up in the oval, pick a scene, send it to the party wall. */
(function () {
  'use strict';
  const store = window.FestiveStore, T = window.FestiveTemplates;
  const $ = (id) => document.getElementById(id);
  const sections = ['join', 'capture', 'adjust', 'pick', 'sent'];
  const show = (id) => { sections.forEach((s) => ($(s).hidden = s !== id)); say(''); window.scrollTo(0, 0); };
  const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };

  let code = '';
  let template = T.list[0].id;
  let face = null;

  // ---- join ----
  async function join(raw) {
    const c = store.cleanCode(raw);
    if (!c) return say('Type the invite code first.', true);
    say('Checking…');
    try {
      if (!(await store.partyExists(c))) return say(`No party with the code ${c}. Check it and try again.`, true);
    } catch (e) {
      return say(e.message, true);
    }
    code = c;
    document.querySelectorAll('.partyCode').forEach((el) => (el.textContent = code));
    show('capture');
  }
  $('joinForm').addEventListener('submit', (e) => { e.preventDefault(); join($('code').value); });
  const fromLink = new URLSearchParams(location.search).get('code');
  if (fromLink) { $('code').value = store.cleanCode(fromLink); join(fromLink); }

  // ---- photo + oval editor ----
  const ed = $('editor'), ectx = ed.getContext('2d');
  const V = ed.width, CX = V / 2, CY = V / 2, RX = V * 0.3, RY = RX / 0.77;
  let img = null, base = 1, s = 1, ox = 0, oy = 0;

  function loadPhoto(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      img = im;
      base = Math.max(V / im.naturalWidth, V / im.naturalHeight);
      s = base;
      ox = (V - im.naturalWidth * s) / 2;
      oy = (V - im.naturalHeight * s) / 2;
      $('zoom').value = 1;
      drawEditor();
      show('adjust');
    };
    im.onerror = () => say('Could not read that photo. Try another.', true);
    im.src = url;
  }
  ['camera', 'library'].forEach((id) => $(id).addEventListener('change', (e) => { loadPhoto(e.target.files[0]); e.target.value = ''; }));

  function drawEditor() {
    ectx.fillStyle = '#222';
    ectx.fillRect(0, 0, V, V);
    if (img) ectx.drawImage(img, ox, oy, img.naturalWidth * s, img.naturalHeight * s);
    ectx.beginPath();
    ectx.rect(0, 0, V, V);
    ectx.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2);
    ectx.fillStyle = 'rgba(0,0,0,.6)';
    ectx.fill('evenodd');
    ectx.beginPath();
    ectx.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2);
    ectx.setLineDash([14, 10]);
    ectx.strokeStyle = '#fff';
    ectx.lineWidth = 4;
    ectx.stroke();
    ectx.setLineDash([]);
  }
  function zoomTo(next, px, py) {
    next = Math.min(base * 4, Math.max(base, next));
    ox = px - ((px - ox) * next) / s;
    oy = py - ((py - oy) * next) / s;
    s = next;
    $('zoom').value = s / base;
    drawEditor();
  }
  $('zoom').addEventListener('input', (e) => zoomTo(base * +e.target.value, CX, CY));

  const pointers = new Map();
  const pos = (e) => { const r = ed.getBoundingClientRect(), k = V / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
  ed.addEventListener('pointerdown', (e) => { ed.setPointerCapture(e.pointerId); pointers.set(e.pointerId, pos(e)); });
  ed.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !img) return;
    const before = [...pointers.values()];
    const p = pos(e);
    if (before.length === 1) {
      ox += p.x - before[0].x;
      oy += p.y - before[0].y;
      pointers.set(e.pointerId, p);
      drawEditor();
    } else if (before.length === 2) {
      const d0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
      pointers.set(e.pointerId, p);
      const now = [...pointers.values()];
      const d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y);
      if (d0 > 0) zoomTo((s * d1) / d0, (now[0].x + now[1].x) / 2, (now[0].y + now[1].y) / 2);
    }
  });
  ['pointerup', 'pointercancel'].forEach((t) => ed.addEventListener(t, (e) => pointers.delete(e.pointerId)));

  function cutFace() {
    const c = document.createElement('canvas');
    c.width = 462;
    c.height = 600;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#888';
    x.fillRect(0, 0, c.width, c.height);
    x.scale(c.width / (2 * RX), c.height / (2 * RY));
    x.translate(-(CX - RX), -(CY - RY));
    x.drawImage(img, ox, oy, img.naturalWidth * s, img.naturalHeight * s);
    return c;
  }

  $('retake').addEventListener('click', () => show('capture'));
  $('toPick').addEventListener('click', () => {
    if (!$('who').value.trim()) { $('who').focus(); return say('Add a name so everyone knows who it is.', true); }
    face = cutFace();
    buildThumbs();
    drawPreview();
    show('pick');
  });

  // ---- pick a scene ----
  function drawPreview() { T.render($('preview'), template, face, $('who').value); }
  function buildThumbs() {
    const holder = $('thumbs');
    holder.textContent = '';
    T.list.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'thumb' + (t.id === template ? ' on' : '');
      b.setAttribute('aria-label', t.label);
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      T.render(c, t.id, face, $('who').value);
      const cap = document.createElement('span');
      cap.textContent = t.label;
      b.append(c, cap);
      b.addEventListener('click', () => {
        template = t.id;
        holder.querySelectorAll('.thumb').forEach((el) => el.classList.toggle('on', el === b));
        drawPreview();
      });
      holder.appendChild(b);
    });
  }
  $('backToAdjust').addEventListener('click', () => show('adjust'));

  $('send').addEventListener('click', async () => {
    const btn = $('send');
    btn.disabled = true;
    say('Sending…');
    try {
      const blob = await new Promise((res) => $('preview').toBlob(res, 'image/jpeg', 0.88));
      await store.add(code, blob, $('who').value, template);
      $('sentImg').src = URL.createObjectURL(blob);
      show('sent');
    } catch (e) {
      say('Could not send: ' + e.message, true);
    }
    btn.disabled = false;
  });
  $('again').addEventListener('click', () => { $('who').value = ''; show('capture'); });
})();
