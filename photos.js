/* Festive Faces photos page: every photo shared at the party, each with a
 * link that downloads the original. Open it with ?code=<invite code>. */
(function () {
  'use strict';
  const store = window.FestiveStore;
  const $ = (id) => document.getElementById(id);
  const code = store.cleanCode(new URLSearchParams(location.search).get('code'));
  if (!code) {
    $('status').textContent = 'Enter the invite code to see the party photos.';
    $('codeForm').hidden = false;
    $('codeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const c = store.cleanCode($('code').value);
      if (c) location.search = '?code=' + c + (store.demo ? '&demo=1' : '');
    });
    return;
  }
  store.partyInfo(code).then((info) => {
    document.title = store.title(info) + ': photos';
    document.querySelector('.partyTitle').textContent = store.title(info);
  });
  // On a phone a plain download lands in Files, not Photos. The share sheet has
  // "Save Image" (iPhone) or the gallery apps (Android), so use that instead.
  const probe = () => { try { return navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch (e) { return false; } };
  const phone = navigator.maxTouchPoints > 0 && !!navigator.canShare && probe();
  function saveButton(get, p) {
    let file = null;
    get.textContent = 'Save';
    get.removeAttribute('download');
    get.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        if (!file) {
          get.textContent = 'Getting…';
          const blob = await (await fetch(p.full)).blob();
          file = new File([blob], p.saveAs, { type: 'image/jpeg' });
        }
        await navigator.share({ files: [file] });
        get.textContent = 'Save';
      } catch (err) {
        // a big photo can take longer to fetch than the phone allows between tap and share sheet: ask for one more tap
        get.textContent = err.name === 'NotAllowedError' && file ? 'Tap to save' : 'Save';
        if (!file) $('status').textContent = 'Could not get that photo: ' + err.message;
      }
    });
  }
  if (phone) $('hint').textContent = 'Tap Save, then "Save Image" to put a photo in your Photos.';
  const shown = new Set();
  async function load() {
    try {
      const { photos } = await store.all(code);
      $('status').textContent = photos.length ? `${photos.length === 1 ? '1 photo' : photos.length + ' photos'} from party ${code}. Tap a photo to see it full size.` : `No photos shared yet for party ${code}.`;
      // newest first; add the ones that are not on the page yet
      photos.slice().reverse().forEach((p) => {
        if (shown.has(p.file)) return;
        shown.add(p.file);
        const fig = document.createElement('figure'), open = document.createElement('a'), img = document.createElement('img');
        const cap = document.createElement('figcaption'), by = document.createElement('span'), get = document.createElement('a');
        open.href = p.full; open.target = '_blank'; open.rel = 'noopener';
        img.src = p.url; img.loading = 'lazy'; img.alt = 'Photo shared by ' + p.name;
        open.appendChild(img);
        by.textContent = '📷 ' + p.name;
        get.className = 'get'; get.textContent = 'Download'; get.href = store.downloadUrl(p); get.download = p.saveAs;
        if (phone) saveButton(get, p);
        cap.append(by, get);
        fig.append(open, cap);
        $('grid').prepend(fig);
      });
    } catch (e) {
      $('status').textContent = 'Could not load the photos: ' + e.message;
    }
    setTimeout(load, 15000);
  }
  load();
})();
