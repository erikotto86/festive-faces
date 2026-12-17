/* Festive Faces party wall: start a party (or open one by code), show the
 * invite link + QR code, and keep the picture grid up to date. */
(function () {
  'use strict';
  const store = window.FestiveStore;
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

  $('start').addEventListener('click', async () => {
    $('start').disabled = true;
    try {
      const c = store.newCode();
      await store.createParty(c);
      location.href = page('gallery.html', c);
    } catch (e) {
      say('Could not start a party: ' + e.message);
      $('start').disabled = false;
    }
  });
  $('openForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const c = store.cleanCode($('code').value);
    if (!c) return say('Type the invite code first.');
    try {
      if (!(await store.partyExists(c))) return say(`No party with the code ${c}.`);
      location.href = page('gallery.html', c);
    } catch (err) {
      say(err.message);
    }
  });

  function openWall(c) {
    $('wall').hidden = false;
    $('bigCode').textContent = c;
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

    const seen = new Set();
    let first = true;
    async function refresh() {
      try {
        const items = await store.list(c);
        const fresh = items.filter((i) => !seen.has(i.file)).sort((a, b) => a.time - b.time);
        fresh.forEach((i) => {
          seen.add(i.file);
          const fig = document.createElement('figure');
          if (!first) fig.className = 'new';
          const im = document.createElement('img');
          im.src = i.url;
          im.alt = `${i.name} (${i.template})`;
          im.loading = 'lazy';
          fig.appendChild(im);
          fig.addEventListener('click', () => { $('lightbox').firstElementChild.src = i.url; $('lightbox').hidden = false; });
          $('grid').prepend(fig);
        });
        $('count').textContent = seen.size === 1 ? '1 picture' : seen.size + ' pictures';
        $('empty').hidden = seen.size > 0;
        $('wallMsg').textContent = '';
        first = false;
      } catch (e) {
        $('wallMsg').textContent = 'Could not load pictures: ' + e.message;
      }
      setTimeout(refresh, POLL_MS);
    }
    refresh();
  }

  $('lightbox').addEventListener('click', () => ($('lightbox').hidden = true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('lightbox').hidden = true; });
})();
