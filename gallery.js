/* Festive Faces host wall. Start a party (or open one by code), show the
 * invite link + QR code while headshots come in, then run the show:
 * "Start the show" puts up two random faces morphed into one photo with a Santa hat,
 * "Reveal" shows whose faces they were, "Next" moves on. Guests guess on
 * their phones each round and this page keeps the score. */
(function () {
  'use strict';
  const store = window.FestiveStore, M = window.FestiveMashup;
  const $ = (id) => document.getElementById(id);
  const QR_URL = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
  const POLL_MS = 4000;
  const params = new URLSearchParams(location.search);
  const say = (text) => { $('msg').textContent = text; $('msg').className = 'bad'; };
  const page = (name, code) => {
    const u = new URL(name, location.href);
    u.search = '';
    if (code) u.searchParams.set('code', code);
    if (store.demo) u.searchParams.set('demo', '1');
    return u.href;
  };

  const code = store.cleanCode(params.get('code'));
  if (code) openWall(code); else $('setup').hidden = false;
  $('other').href = page('gallery.html');

  $('startForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('start').disabled = true;
    try {
      const c = store.newCode();
      await store.createParty(c, $('group').value.trim());
      location.href = page('gallery.html', c);
    } catch (err) {
      say('Could not start a party: ' + err.message);
      $('start').disabled = false;
    }
  });

  function openWall(c) {
    $('wall').hidden = false;
    $('bigCode').textContent = c;
    store.partyInfo(c).then((info) => {
      document.title = store.title(info);
      document.querySelectorAll('.partyTitle').forEach((el) => (el.textContent = store.title(info)));
    });
    const join = page('index.html', c).replace(/index\.html/, '');
    $('joinLink').href = join;
    $('joinLink').textContent = join.replace(/^https?:\/\//, '');
    const s = document.createElement('script');
    s.src = QR_URL;
    s.onload = () => {
      const qr = window.qrcode(0, 'M');
      qr.addData(join);
      qr.make();
      $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    };
    document.head.appendChild(s);

    // ---- shared photos: a few on screen at a time, one swapping for the next every few seconds ----
    const TILES = 6, SWAP_MS = 3000;
    let photos = [], queue = [], turn = 0;
    const tiles = [];
    $('photosLink').href = page('photos.html', c);
    function setPhotos(list) {
      const known = new Set(photos.map((p) => p.file));
      const fresh = list.filter((p) => !known.has(p.file));
      if (!fresh.length && list.length === photos.length) return;
      photos = list;
      queue = fresh.concat(queue); // new arrivals go up next
      $('photoWall').hidden = !photos.length;
      $('wall').classList.toggle('hasPhotos', photos.length > 0);
      $('photoCount').textContent = photos.length === 1 ? '1 photo shared' : `${photos.length} photos shared`;
      while (tiles.length < Math.min(TILES, photos.length)) {
        const el = document.createElement('figure'), img = document.createElement('img'), cap = document.createElement('figcaption');
        img.alt = '';
        el.className = 'out';
        el.append(img, cap);
        $('tiles').appendChild(el);
        const tile = { el, img, cap, file: '' };
        tiles.push(tile);
        const p = nextPhoto();
        if (p) fill(tile, p);
      }
    }
    function nextPhoto() {
      const showing = new Set(tiles.map((t) => t.file));
      if (!queue.length) queue = photos.filter((p) => !showing.has(p.file)).sort(() => Math.random() - 0.5);
      while (queue.length) { const p = queue.shift(); if (!showing.has(p.file)) return p; }
      return null;
    }
    function fill(tile, p) {
      tile.file = p.file;
      const pre = new Image(); // load it first, then fade the old one out and this one in
      pre.onload = () => {
        tile.el.classList.add('out');
        setTimeout(() => { tile.img.src = p.url; tile.cap.textContent = '📷 ' + p.name; tile.el.classList.remove('out'); }, 450);
      };
      pre.src = p.url;
    }
    setInterval(() => {
      if ($('wall').hidden || !tiles.length) return;
      const p = nextPhoto();
      if (p) fill(tiles[turn++ % tiles.length], p);
    }, SWAP_MS);

    // ---- headshots coming in ----
    let faces = [];
    let roundsPicked = false;
    $('rounds').addEventListener('input', () => { roundsPicked = true; });
    const totalRounds = () => Math.max(1, Math.floor(+$('rounds').value) || 1);
    async function refresh() {
      try {
        const all = await store.all(c);
        faces = all.faces;
        setPhotos(all.photos);
        $('count').textContent = faces.length;
        $('countLabel').textContent = faces.length === 1 ? 'face in the mix' : 'faces in the mix';
        // rounds default to half the photos (each face shown once) until the host picks a number
        if (!roundsPicked) $('rounds').value = Math.max(1, Math.floor(faces.length / 2));
        $('startShow').disabled = faces.length < 2;
        $('wallMsg').textContent = faces.length < 2 ? 'The show needs at least two faces.' : '';
      } catch (e) {
        $('wallMsg').textContent = 'Could not load headshots: ' + e.message;
      }
      setTimeout(refresh, POLL_MS);
    }
    refresh();

    // ---- the show ----
    const used = new Set();   // pairs already shown, as "fileA|fileB"
    const seen = new Map();   // file -> how many times that face has been used
    const read = new Map();   // file -> promise of the headshot with its landmarks
    const unreadable = new Set(); // files where no face could be found
    let n = 0, current = null, busy = false;
    M.ready().catch(() => {}); // start loading the face blender while guests join

    function loadFace(f) {
      if (!read.has(f.file)) {
        read.set(f.file, new Promise((res, rej) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('Could not load a headshot'));
          im.src = f.url;
        }).then(M.read));
        read.get(f.file).catch(() => read.delete(f.file));
      }
      return read.get(f.file);
    }
    const key = (a, b) => [a.file, b.file].sort().join('|');
    /** A pair not shown yet, favouring faces that have appeared least. */
    function pickPair() {
      const pool = faces.filter((f) => !unreadable.has(f.file));
      if (pool.length < 2) return null;
      let best = [], bestScore = Infinity;
      for (let i = 0; i < pool.length; i++) {
        for (let j = i + 1; j < pool.length; j++) {
          if (used.has(key(pool[i], pool[j])) || pool[i].name.toLowerCase() === pool[j].name.toLowerCase()) continue;
          const score = (seen.get(pool[i].file) || 0) + (seen.get(pool[j].file) || 0);
          if (score < bestScore) { best = []; bestScore = score; }
          if (score === bestScore) best.push([pool[i], pool[j]]);
        }
      }
      if (!best.length) return null; // every pair has been shown
      const pair = best[Math.floor(Math.random() * best.length)];
      return Math.random() < 0.5 ? pair : [pair[1], pair[0]];
    }

    // ---- live game: phones send guesses, this page keeps score ----
    const players = new Map(); // player id -> { name, score, last }
    const savedKey = 'festive-faces:scores:' + c;
    try { JSON.parse(localStorage.getItem(savedKey) || '[]').forEach(([id, p]) => players.set(id, p)); } catch (e) { /* start fresh */ }
    const save = () => localStorage.setItem(savedKey, JSON.stringify([...players]));
    let phase = 'lobby', guesses = new Map(), link = null;
    let deadline = 0, ticker = null; // the round's countdown; 0 = no timer
    let shot = null, shotSent = 0; // small copy of the current mashup, for the phones
    const names = () => [...new Set(faces.filter((f) => !unreadable.has(f.file)).map((f) => f.name))].sort((x, y) => x.localeCompare(y));
    const state = () => ({
      t: 'state', phase, n, total: totalRounds(), names: names(),
      answer: phase === 'reveal' && current ? [current.a.name, current.b.name] : null,
      blend: phase === 'reveal' && current ? blendNames(current.a.name, current.b.name) : null,
      got: [...guesses.keys()],
      left: phase === 'guess' && deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null,
      scores: Object.fromEntries([...players].map(([id, p]) => [id, p.score])),
      board: phase === 'final' ? ranked().map((p) => ({ name: p.name, score: p.score, place: p.place })) : null,
    });
    /** Players best first, each with a place; equal scores share a place. */
    function ranked() {
      const list = [...players.values()].sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
      list.forEach((p, i) => (p.place = i && list[i - 1].score === p.score ? list[i - 1].place : i + 1));
      return list;
    }
    function drawBoard() {
      const list = ranked();
      document.querySelectorAll('.board').forEach((ol) => {
        ol.textContent = '';
        list.forEach((p) => {
          const li = document.createElement('li');
          li.textContent = `${p.name} ${p.score}`;
          if (phase === 'reveal' && p.last) { const b = document.createElement('b'); b.textContent = ` +${p.last}`; li.appendChild(b); }
          ol.appendChild(li);
        });
      });
      $('playerCount').textContent = players.size === 1 ? '1 player joined' : `${players.size} players joined`;
      $('tally').textContent = phase === 'guess' ? `${guesses.size} of ${players.size} guesses in` : '';
      $('resetScores').hidden = !players.size;
    }
    function push() { if (link) link.send(state()); drawBoard(); }
    const SECS_KEY = 'festive-faces:secs';
    if (localStorage.getItem(SECS_KEY)) $('secs').value = localStorage.getItem(SECS_KEY);
    $('secs').addEventListener('change', () => localStorage.setItem(SECS_KEY, $('secs').value));
    // ---- sound effects (see sound.js) ----
    const sounds = window.FestiveSound, wakeAudio = sounds.wake;
    // the lobby checkbox and the show's mute button are the same switch
    function drawSound() {
      $('sound').checked = sounds.on();
      $('mute').textContent = sounds.on() ? '🔊 Sound on' : '🔇 Muted';
      $('mute').setAttribute('aria-pressed', !sounds.on());
    }
    $('sound').addEventListener('change', () => { sounds.set($('sound').checked); drawSound(); });
    $('mute').addEventListener('click', () => { sounds.set(!sounds.on()); sounds.wake(); drawSound(); $('mute').blur(); });
    drawSound();

    function stopTimer() { clearInterval(ticker); ticker = null; deadline = 0; $('timer').textContent = ''; $('timer').className = ''; }
    /** Count down the guessing time; at zero the answer is revealed. */
    function startTimer() {
      stopTimer();
      const secs = +$('secs').value;
      if (!secs) return;
      deadline = Date.now() + secs * 1000;
      let last = null;
      const draw = () => {
        const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        if (left !== last && left > 0 && left <= 10) sounds.tick(left); // tick through the last ten seconds
        last = left;
        $('timer').textContent = left;
        $('timer').className = left <= 5 ? 'low' : '';
        if (left <= 0 && phase === 'guess') reveal();
      };
      draw();
      ticker = setInterval(draw, 250);
    }
    function sendShot() {
      if (!link || !shot || Date.now() - shotSent < 1000) return;
      shotSent = Date.now();
      link.send({ t: 'img', n, data: shot });
    }
    function onMessage(m) {
      if (m && m.t === 'need' && m.n === n) return sendShot(); // a phone is missing the picture
      if (!m || !m.id || (m.t !== 'hello' && m.t !== 'guess')) return;
      const p = players.get(m.id) || { name: '', score: 0, last: 0 };
      p.name = String(m.name || 'Player').slice(0, 20);
      players.set(m.id, p);
      if (m.t === 'guess' && phase === 'guess' && m.n === n && !guesses.has(m.id) && Array.isArray(m.picks)) {
        guesses.set(m.id, m.picks.slice(0, 2).map(String));
      }
      save();
      push();
    }
    /** One point per person named correctly, three for getting both. */
    function scoreRound() {
      const answer = new Set([current.a.name, current.b.name]);
      players.forEach((p) => (p.last = 0));
      guesses.forEach((picks, id) => {
        const right = new Set(picks.filter((x) => answer.has(x))).size;
        const p = players.get(id);
        p.last = right === 2 ? 3 : right;
        p.score += p.last;
      });
      save();
    }
    store.channel(c, onMessage).then((l) => { link = l; push(); setInterval(push, 3000); })
      .catch((e) => { $('wallMsg').textContent = e.message + '. Phones cannot send guesses.'; });
    drawBoard();
    $('resetScores').addEventListener('click', () => {
      if (!confirm('Clear all players and scores?')) return;
      players.clear(); save(); push();
    });

    async function next() {
      if (busy) return;
      if (n >= totalRounds()) return finale(); // that was the last round
      busy = true;
      $('advance').disabled = true;
      $('answer').textContent = 'Mixing faces…';
      try {
        for (;;) {
          const pair = pickPair();
          if (!pair) {
            if (used.size) { finale(); break; } // ran out of new pairs: that is the end of the show
            throw new Error('Not enough usable headshots. The show needs two clear faces of different people.');
          }
          const [a, b] = pair;
          const [ra, rb] = await Promise.all([loadFace(a), loadFace(b)]);
          if (!ra) unreadable.add(a.file);
          if (!rb) unreadable.add(b.file);
          if (!ra || !rb) continue; // no face found in one of them: try another pair
          M.render($('mash'), ra, rb);
          n += 1;
          used.add(key(a, b));
          [a, b].forEach((f) => seen.set(f.file, (seen.get(f.file) || 0) + 1));
          current = { a, b };
          $('faceA').src = ra.thumb; $('nameA').textContent = a.name;
          $('faceB').src = rb.thumb; $('nameB').textContent = b.name;
          $('show').classList.remove('revealed');
          $('title').textContent = `Mystery Santa #${n} of ${totalRounds()}`;
          $('answer').textContent = 'Which two people is this?';
          $('advance').textContent = 'Reveal';
          phase = 'guess';
          guesses = new Map();
          const small = document.createElement('canvas');
          small.width = small.height = 480;
          small.getContext('2d').drawImage($('mash'), 0, 0, 480, 480);
          shot = small.toDataURL('image/jpeg', 0.7);
          shotSent = 0;
          startTimer();
          push();
          sendShot();
          break;
        }
      } catch (e) {
        $('answer').textContent = e.message;
      }
      $('advance').disabled = false;
      busy = false;
    }
    /** One silly name from two: the start of the first and the end of the second ("Erik" + "Sarah" = "Erah"). */
    function blendNames(a, b) {
      const first = (s) => (String(s).trim().split(/\s+/)[0] || '').replace(/[^\p{L}'-]/gu, '');
      const x = first(a), y = first(b);
      if (!x || !y) return (x || y);
      const V = /[aeiouyÀ-ɏ]/i;
      // Where each vowel group starts and ends; a leading y counts as a consonant.
      const groups = (s) => { const out = []; for (let i = 0; i < s.length; i++) { if (V.test(s[i]) && !(i === 0 && /y/i.test(s[i]))) { let j = i; while (j < s.length && V.test(s[j])) j++; out.push([i, j]); i = j; } } return out; };
      const gx = groups(x), gy = groups(y);
      let head = gx.length ? x.slice(0, gx[0][1]) : x;
      let tail;
      if (gy.length > 1) {
        // From the consonants in front of the second name's last vowel group.
        tail = y.slice(gy[gy.length - 2][1]);
        if (tail.length > 1 && /^(.)\1/i.test(tail)) tail = tail.slice(1);
      } else {
        // A one-beat second name gives its vowel onwards; the first name keeps one more consonant.
        tail = gy.length ? y.slice(gy[0][0]) : y;
        if (gx.length && gx[0][1] < x.length) head = x.slice(0, gx[0][1] + 1);
        if (gx.length) head = head.replace(/[aeiouy]+$/i, '') || head;
      }
      let out = head + tail.toLowerCase();
      const same = (s) => s.toLowerCase() === out.toLowerCase();
      // If that only spelled one of the two names again, swap the starts instead ("Dave" + "Steve" = "Stave").
      if ((same(x) || same(y)) && gx.length && gy.length) out = y.slice(0, gy[0][0]) + x.slice(gx[0][0]).toLowerCase();
      if (out.length < 3 || same(x) || same(y)) out = x.slice(0, Math.ceil(x.length / 2)) + y.slice(Math.floor(y.length / 2)).toLowerCase();
      return out.charAt(0).toUpperCase() + out.slice(1);
    }

    function reveal() {
      if (phase !== 'guess') return;
      stopTimer();
      sounds.reveal();
      scoreRound();
      phase = 'reveal';
      $('show').classList.add('revealed');
      $('answer').textContent = `${current.a.name} + ${current.b.name}`;
      const meet = document.createElement('span');
      meet.className = 'meet';
      meet.textContent = `Meet ${blendNames(current.a.name, current.b.name)}!`;
      $('answer').prepend(meet);
      $('advance').textContent = n >= totalRounds() ? 'Final scores' : 'Next';
      push();
    }
    /** End of the show: the final leaderboard, here and on the phones. */
    function finale() {
      stopTimer();
      sounds.final();
      phase = 'final';
      current = null;
      const list = ranked();
      const top = list.filter((p) => p.place === 1 && p.score > 0).map((p) => p.name);
      $('winner').textContent = !list.length ? 'Nobody played this time.' : !top.length ? 'No points scored!' : (top.length > 1 ? 'It\'s a tie: ' : '🏆 ') + top.join(' & ');
      const ol = $('finalBoard');
      ol.textContent = '';
      list.forEach((p) => {
        const li = document.createElement('li');
        const medal = ['🥇', '🥈', '🥉'][p.place - 1] || `${p.place}.`;
        li.innerHTML = '<span></span><b></b><i></i>';
        li.children[0].textContent = medal;
        li.children[1].textContent = p.name;
        li.children[2].textContent = p.score;
        if (p.place === 1 && p.score > 0) li.className = 'first';
        ol.appendChild(li);
      });
      $('show').hidden = true;
      $('wall').hidden = true;
      $('final').hidden = false;
      push();
    }
    function toLobby() {
      stopTimer();
      $('show').hidden = true; $('final').hidden = true; $('wall').hidden = false;
      phase = 'lobby'; current = null;
      push();
    }
    const advance = () => { if (!busy) (phase === 'guess' ? reveal() : next()); };

    $('startShow').addEventListener('click', () => {
      // starting again after a finished show begins a new set of rounds (scores carry on)
      wakeAudio();
      if (n >= totalRounds()) { n = 0; used.clear(); seen.clear(); }
      $('wall').hidden = true; $('show').hidden = false;
      next();
    });
    $('advance').addEventListener('click', advance);
    $('endShow').addEventListener('click', finale);
    $('finalLobby').addEventListener('click', toLobby);
    $('playAgain').addEventListener('click', () => {
      wakeAudio();
      if (!confirm('Start a new game with the same photos? Scores go back to zero.')) return;
      players.forEach((p) => { p.score = 0; p.last = 0; });
      // same photos, new pairings: only reuse a pairing once every one has been shown
      save(); seen.clear(); n = 0;
      if (!pickPair()) used.clear();
      $('final').hidden = true; $('show').hidden = false;
      next();
    });
    document.addEventListener('keydown', (e) => {
      if ($('show').hidden || !['ArrowRight', ' ', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      advance();
    });
  }
})();
