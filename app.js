/* Festive Faces guest page: join with the invite code, take a headshot,
 * line the face up in the oval, send it. During the show the phone becomes
 * the guessing pad: pick the two people in each mashup. */
(function () {
  'use strict';
  const store = window.FestiveStore;
  const $ = (id) => document.getElementById(id);
  const sections = ['join', 'capture', 'adjust', 'sent', 'play'];
  let screen = 'join';
  const show = (id) => { screen = id; sections.forEach((s) => ($(s).hidden = s !== id)); say(''); window.scrollTo(0, 0); };
  const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };

  let code = '';

  // ---- join ----
  const ME_KEY = 'festive-faces:me', ID_KEY = 'festive-faces:id';
  let me = localStorage.getItem(ME_KEY) || '';
  let myId = localStorage.getItem(ID_KEY);
  if (!myId) { myId = Math.random().toString(36).slice(2, 12); localStorage.setItem(ID_KEY, myId); }
  $('me').value = me;

  async function join(raw) {
    const c = store.cleanCode(raw);
    me = $('me').value.trim();
    if (!me) { $('me').focus(); return say('Type your name first.', true); }
    if (!c) return say('Type the invite code first.', true);
    say('Checking…');
    try {
      if (!(await store.partyExists(c))) return say(`No party with the code ${c}. Check it and try again.`, true);
    } catch (e) {
      return say(e.message, true);
    }
    localStorage.setItem(ME_KEY, me);
    code = c;
    store.partyInfo(c).then((info) => {
      document.title = store.title(info);
      document.querySelectorAll('.partyTitle').forEach((el) => (el.textContent = store.title(info)));
    });
    document.querySelectorAll('.partyCode').forEach((el) => (el.textContent = code));
    $('photosLink').href = 'photos.html?code=' + code + (store.demo ? '&demo=1' : '');
    show('capture');
    connect();
  }
  $('joinForm').addEventListener('submit', (e) => { e.preventDefault(); join($('code').value); });
  const fromLink = new URLSearchParams(location.search).get('code');
  if (fromLink) { $('code').value = store.cleanCode(fromLink); if (me) join(fromLink); }

  // ---- the guessing game (the host's page is in charge; see gallery.js) ----
  let link = null, game = null, picks = [], sent = null, lastKey = '', shotN = 0;
  let deadline = 0; // when this round's guessing time runs out, by this phone's clock (0 = no timer)
  const timeLeft = () => (deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null);
  // sounds: any tap wakes the audio (phones stay silent until the first one)
  const sounds = window.FestiveSound;
  document.addEventListener('pointerdown', sounds.wake);
  $('sound').checked = sounds.on();
  $('sound').addEventListener('change', () => sounds.set($('sound').checked));
  let lastTick = null;
  setInterval(() => {
    if (!deadline || !game || game.phase !== 'guess') { lastTick = null; return; }
    const left = timeLeft();
    if (left !== lastTick && left > 0 && left <= 10) sounds.tick(left); // tick through the last ten seconds
    lastTick = left;
    if (screen === 'play') drawPlay();
  }, 250);
  const hello = () => link && link.send({ t: 'hello', id: myId, name: me });
  const sendGuess = () => link && sent && link.send({ t: 'guess', id: myId, name: me, n: sent.n, picks: sent.picks });
  async function connect() {
    try {
      link = await store.channel(code, onState);
      hello();
    } catch (e) {
      say(e.message + '. You can still send headshots.', true);
    }
  }
  function onState(m) {
    if (m && m.t === 'img') { // the mashup picture for round m.n
      shotN = m.n;
      $('mashImg').src = m.data;
      return drawPlay();
    }
    if (!m || m.t !== 'state') return;
    if ((m.phase === 'guess' || m.phase === 'reveal') && shotN !== m.n && link) link.send({ t: 'need', id: myId, n: m.n });
    game = m;
    // the host says how many seconds are left; count down from there on our own clock
    if (m.left == null) deadline = 0;
    else if (!deadline || Math.abs(timeLeft() - m.left) > 1) deadline = Date.now() + m.left * 1000;
    if (!(myId in m.scores)) hello();
    if (sent && sent.n !== m.n) sent = null;
    if (sent && m.phase === 'guess' && !m.got.includes(myId)) sendGuess(); // the host missed it: send again
    const key = m.phase + m.n;
    if (key !== lastKey) {
      lastKey = key;
      if (m.phase === 'guess') picks = [];
      if (m.phase === 'reveal' && m.answer) {
        const hit = sent && sent.n === m.n && sent.picks.some((x) => m.answer.includes(x));
        hit ? sounds.reveal() : sounds.miss();
      }
      if (m.phase === 'final') sounds.final();
      // follow the show, but never yank someone out of lining up a photo
      if (screen !== 'adjust') {
        if (m.phase !== 'lobby') show('play');
        else if (screen === 'play') show('capture');
      }
    }
    drawPlay();
  }
  function drawPlay() {
    const g = game;
    if (!g) return;
    const locked = g.phase === 'guess' && (sent || g.got.includes(myId));
    const left = g.phase === 'guess' ? timeLeft() : null;
    const timeUp = left === 0;
    const choosing = g.phase === 'guess' && !locked && !timeUp;
    $('timer').textContent = left == null ? '' : left;
    $('timer').className = left != null && left <= 5 ? 'low' : '';
    const over = g.phase === 'final';
    $('roundTitle').textContent = over ? 'Final scores' : g.phase === 'lobby' ? '' : `Mystery Santa #${g.n}` + (g.total ? ` of ${g.total}` : '');
    $('mashImg').hidden = over || g.phase === 'lobby' || shotN !== g.n;
    const fin = $('finalList');
    fin.textContent = '';
    fin.hidden = !over;
    if (over && g.board) {
      g.board.slice(0, 10).forEach((p) => {
        const li = document.createElement('li');
        li.textContent = `${['🥇', '🥈', '🥉'][p.place - 1] || p.place + '.'} ${p.name}: ${p.score}`;
        fin.appendChild(li);
      });
    }
    let text = '', meet = '';
    if (choosing) text = 'Pick the two people.';
    else if (timeUp && !locked) text = 'Time is up! Waiting for the reveal…';
    else if (locked) text = (sent ? `Locked in: ${sent.picks.join(' + ')}. ` : 'Locked in. ') + 'Waiting for the reveal…';
    else if (g.phase === 'reveal' && g.answer) {
      const right = sent ? new Set(sent.picks.filter((x) => g.answer.includes(x))).size : 0;
      meet = g.blend ? `Meet ${g.blend}!` : '';
      text = `It was ${g.answer.join(' + ')}. ` + (sent ? `You got ${right} right: +${right === 2 ? 3 : right}.` : 'You did not guess this one.');
    }
    if (over) {
      const mine = (g.board || []).find((p) => p.name === me && p.score === (g.scores[myId] || 0));
      const nth = (k) => k + (k % 100 >= 11 && k % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] || 'th');
      text = mine ? `You came ${nth(mine.place)} of ${g.board.length}.` : 'Thanks for playing!';
    }
    $('playMsg').textContent = text;
    if (meet && !over) { const b = document.createElement('span'); b.className = 'meet'; b.textContent = meet; $('playMsg').prepend(b); }
    // The name buttons are only rebuilt when the list of names changes. This runs
    // several times a second for the countdown, and a button that is replaced
    // while a finger is on it never gets its tap.
    const box = $('choices');
    const want = choosing ? JSON.stringify(g.names) : '';
    if (box.dataset.names !== want) {
      box.dataset.names = want;
      box.textContent = '';
      (choosing ? g.names : []).forEach((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.addEventListener('click', () => {
          if (picks.includes(name)) picks = picks.filter((x) => x !== name);
          else picks = picks.concat(name).slice(-2);
          drawPlay();
        });
        box.appendChild(b);
      });
    }
    [...box.children].forEach((b) => {
      const on = picks.includes(b.textContent);
      if (b.classList.contains('on') !== on) b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    $('lock').hidden = !choosing;
    $('lock').disabled = picks.length !== 2;
    $('score').textContent = `Your score: ${g.scores[myId] || 0}`;
  }
  $('lock').addEventListener('click', () => {
    if (!game || picks.length !== 2) return;
    sent = { n: game.n, picks: picks.slice() };
    sounds.lock();
    sendGuess();
    drawPlay();
  });
  $('addMore').addEventListener('click', () => show('capture'));

  // ---- photo + oval editor ----
  const ed = $('editor'), ectx = ed.getContext('2d');
  // the oval sits low and small so there is room above the head for the hat
  const V = ed.width, CX = V / 2, CY = V * 0.57, RX = V * 0.24, RY = RX / 0.77;
  let img = null, base = 1, s = 1, ox = 0, oy = 0;
  // zoom is relative to the photo just filling the square: below 1 shrinks it for a face that is too close
  const MIN_ZOOM = 0.3, MAX_ZOOM = 4;

  // Several headshots picked at once are lined up one after another.
  let queue = [], queueTotal = 0;
  function startQueue(files) {
    queue = files.slice();
    queueTotal = queue.length;
    nextInQueue();
  }
  /** Opens the next picked photo in the editor; false when there are none left. */
  function nextInQueue() {
    if (!queue.length) { queueTotal = 0; return false; }
    const n = queueTotal - queue.length + 1;
    $('queueNote').hidden = queueTotal < 2;
    $('queueNote').textContent = `Headshot ${n} of ${queueTotal}`;
    $('retake').textContent = queueTotal > 1 ? 'Skip' : 'Retake';
    $('who').value = '';
    loadPhoto(queue.shift());
    return true;
  }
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
    im.onerror = () => { if (!nextInQueue()) { show('capture'); say('Could not read that photo. Try another.', true); } };
    im.src = url;
  }
  ['camera', 'library'].forEach((id) => $(id).addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) startQueue(files); }));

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
    next = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, next));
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

  /** The whole square view (head, hair, shoulders), without the guide. */
  function snapshot() {
    const c = document.createElement('canvas');
    c.width = c.height = 800;
    const x = c.getContext('2d');
    x.fillStyle = '#888';
    x.fillRect(0, 0, c.width, c.height);
    x.scale(c.width / V, c.height / V);
    x.drawImage(img, ox, oy, img.naturalWidth * s, img.naturalHeight * s);
    return c;
  }

  $('retake').addEventListener('click', () => { if (!nextInQueue()) show('capture'); }); // "Skip" while there are more picked photos
  $('send').addEventListener('click', async () => {
    const who = $('who').value.trim();
    if (!who) { $('who').focus(); return say('Add a name so the reveal works.', true); }
    const btn = $('send');
    btn.disabled = true;
    say('Sending…');
    try {
      // One photo per person: a name the party already has is turned away.
      if (await store.hasFace(code, who)) {
        btn.disabled = false;
        $('who').focus();
        return say(`Sorry. We already have a photo of ${who}`, true);
      }
      const blob = await new Promise((res) => snapshot().toBlob(res, 'image/jpeg', 0.88));
      await store.addFace(code, blob, who);
      $('who').value = '';
      if (!nextInQueue()) show(game && game.phase !== 'lobby' ? 'play' : 'sent');
    } catch (e) {
      say('Could not send: ' + e.message, true);
    }
    btn.disabled = false;
  });
  $('again').addEventListener('click', () => { $('who').value = ''; show('capture'); });

  // ---- share a photo: goes up on the host's screen, and is kept full size for downloading ----
  const readImage = (file) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('could not read that photo'));
    im.src = URL.createObjectURL(file);
  });
  /** The photo as a JPEG no longer than `longest` pixels on its long side. */
  function jpeg(im, longest, quality) {
    const k = Math.min(1, longest / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k);
    c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('could not prepare that photo'))), 'image/jpeg', quality));
  }
  async function sharePhoto(file) {
    const im = await readImage(file);
    const small = await jpeg(im, 1200, 0.8);
    // the original goes up untouched when it is already a JPEG; other kinds (HEIC, PNG) are saved as a JPEG of the same size
    let original = store.demo ? small : file.type === 'image/jpeg' ? file : await jpeg(im, 5000, 0.92);
    try {
      await store.addPhoto(code, small, original, me);
      return true;
    } catch (e) {
      if (!/size|large|exceed/i.test(e.message)) throw e;
      // the storage would not take a file that big: send a smaller copy instead
      await store.addPhoto(code, small, await jpeg(im, 2400, 0.82), me);
      return false;
    }
  }
  $('share').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    let done = 0, reduced = 0, failed = '';
    for (const f of files) {
      say(files.length > 1 ? `Sharing ${done + 1} of ${files.length}…` : 'Sharing…');
      try { if (!(await sharePhoto(f))) reduced++; done++; } catch (err) { failed = err.message; }
    }
    if (!done) return say('Could not share: ' + failed, true);
    say(`Shared ${done === 1 ? 'your photo' : done + ' photos'}! 🎉` + (reduced ? ' (Saved smaller than the original: too big for the party storage.)' : '') + (failed ? ` ${files.length - done} did not go: ${failed}.` : ''), !!failed);
  });
})();
