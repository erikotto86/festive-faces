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
  if (phone) $('hint').textContent = 'Tap Save, then "Save Image" (or "Save Images") to put photos in your Photos.';
  const shown = new Set();
  let current = []; // every photo of the party, as last listed

  // ---- save all ----
  const BATCH = 20; // photos handed to the phone's share sheet at a time
  const allBtn = $('saveAll');
  const original = async (p) => new File([await (await fetch(p.full)).blob()], p.saveAs, { type: 'image/jpeg' });
  let ready = null, from = 0; // phone: the fetched batch waiting for a tap, and where the next batch starts
  function drawAll() {
    allBtn.hidden = !current.length;
    if (allBtn.disabled) return;
    if (!phone) allBtn.textContent = `Download all (${current.length})`;
    else if (ready) allBtn.textContent = `Tap to save ${ready.length === 1 ? '1 photo' : ready.length + ' photos'}`;
    else if (from >= current.length && from) allBtn.textContent = 'All saved. Save again?';
    else allBtn.textContent = from ? `Save the next ${Math.min(BATCH, current.length - from)}` : current.length > BATCH ? `Save all (${current.length}), ${BATCH} at a time` : `Save all (${current.length})`;
  }
  async function fetchAll(list) {
    const files = [];
    for (const p of list) {
      allBtn.textContent = `Getting ${files.length + 1} of ${list.length}…`;
      files.push(await original(p));
    }
    return files;
  }
  allBtn.addEventListener('click', async () => {
    try {
      if (phone) {
        // two taps: the first fetches the originals, the second opens the share sheet (the phone only allows it right after a tap)
        if (!ready) {
          if (from >= current.length) from = 0;
          allBtn.disabled = true;
          const files = await fetchAll(current.slice(from, from + BATCH));
          ready = files;
        } else {
          await navigator.share({ files: ready });
          from += ready.length;
          ready = null;
        }
      } else {
        allBtn.disabled = true;
        const files = await fetchAll(current);
        allBtn.textContent = 'Zipping…';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(await zip(files));
        a.download = `festive-faces-${code}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      }
    } catch (err) {
      if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') $('status').textContent = 'Could not save the photos: ' + err.message;
    }
    allBtn.disabled = false;
    drawAll();
  });
  /** A plain .zip (no compression: JPEGs do not shrink) of the given files. */
  async function zip(files) {
    const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
    const crc = (bytes) => { let c = -1; for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
    const head = (sig, size, fill) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); fill(v); return v; };
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const data = new Uint8Array(await f.arrayBuffer()), name = new TextEncoder().encode(f.name), sum = crc(data);
      const local = head(0x04034b50, 30, (v) => { v.setUint16(4, 20, true); v.setUint32(14, sum, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, name.length, true); });
      central.push(head(0x02014b50, 46, (v) => { v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint32(16, sum, true); v.setUint32(20, data.length, true); v.setUint32(24, data.length, true); v.setUint16(28, name.length, true); v.setUint32(42, offset, true); }), name);
      parts.push(local, name, data);
      offset += 30 + name.length + data.length;
    }
    const size = central.reduce((n, x) => n + x.byteLength, 0);
    const end = head(0x06054b50, 22, (v) => { v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, offset, true); });
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }
  async function load() {
    try {
      const { photos } = await store.all(code);
      current = photos.slice().reverse(); // oldest first
      drawAll();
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
