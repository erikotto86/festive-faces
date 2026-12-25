/* Festive Faces storage: pictures live in a public Supabase Storage bucket,
 * one folder per invite code. Add ?demo to the URL to keep everything in
 * this browser instead (for trying it out with no setup). */
(function () {
  'use strict';
  const SUPABASE_URL = 'https://poifkvhmzkfskrhkelhv.supabase.co';
  // Publishable key: meant to be shipped in the page.
  const SUPABASE_KEY = 'sb_publishable__nb7pBCBhWBS2tHIJCq15Q_5mJgge4_';
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const BUCKET = 'festive-faces';
  const MARKER = 'party.json';
  const demo = new URLSearchParams(location.search).has('demo');

  const cleanCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const slug = (s) => (s || '').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'Guest';
  function newCode() {
    const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let c = '';
    for (let i = 0; i < 5; i++) c += a[Math.floor(Math.random() * a.length)];
    return c;
  }
  /* Files in the party's folder:
   *   <time>-face-<Name>.jpg    a headshot for the game (800px square), named after who is in it
   *   <time>-photo-<Name>.jpg   a shared photo at its original size, named after who shared it
   *   <time>-thumb-<Name>.jpg   the same shared photo, small, for showing on screens */
  function parse(file, url) {
    const m = /^(\d+)-(face|photo|thumb)-(.+)\.jpg$/.exec(file);
    return m ? { file, url, kind: m[2], id: m[1] + '-' + m[3], time: +m[1], name: m[3].replace(/_/g, ' ') } : null;
  }
  const faceFile = (name) => `${Date.now()}-face-${slug(name)}.jpg`;
  /** Two names are the same person if they match ignoring capitals, spaces and punctuation. */
  const person = (name) => slug(name).toLowerCase();
  /** One headshot per person: if two got in (sent at the same moment), the first one stays. */
  function onePerName(faces) {
    const first = new Map();
    faces.forEach((f) => { const k = person(f.name), had = first.get(k); if (!had || f.time < had.time) first.set(k, f); });
    return faces.filter((f) => first.get(person(f.name)) === f);
  }
  /** Sorts a folder listing into { faces, photos }; each photo has url (small) and full (original). */
  function sort(items) {
    const full = new Map(items.filter((x) => x.kind === 'photo').map((x) => [x.id, x.url]));
    return {
      faces: onePerName(items.filter((x) => x.kind === 'face')),
      photos: items.filter((x) => x.kind === 'thumb').map((x) => Object.assign({}, x, { full: full.get(x.id) || x.url, saveAs: `festive-${x.id}.jpg` })),
    };
  }

  let clientP;
  function client() {
    if (!clientP) {
      clientP = new Promise((resolve, reject) => {
        if (window.supabase) return resolve(window.supabase);
        const s = document.createElement('script');
        s.src = SDK_URL;
        s.onload = () => (window.supabase ? resolve(window.supabase) : reject(new Error('Could not load the storage library')));
        s.onerror = () => reject(new Error('Could not load the storage library (offline?)'));
        document.head.appendChild(s);
      }).then((sb) => sb.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } }));
      clientP.catch(() => { clientP = null; });
    }
    return clientP;
  }
  const bucket = async () => (await client()).storage.from(BUCKET);
  const fail = (error) => { if (error) throw new Error(error.message || 'Storage error'); };

  const remote = {
    async partyExists(code) {
      const { data, error } = await (await bucket()).list(code, { limit: 1, search: MARKER });
      fail(error);
      return data.some((f) => f.name === MARKER);
    },
    async createParty(code, name) {
      const body = new Blob([JSON.stringify({ created: new Date().toISOString(), name: name || '' })], { type: 'application/json' });
      const { error } = await (await bucket()).upload(`${code}/${MARKER}`, body, { contentType: 'application/json' });
      fail(error);
    },
    /** What the host set when starting the party: { name } (the group name). */
    async partyInfo(code) {
      try {
        const r = await fetch((await bucket()).getPublicUrl(`${code}/${MARKER}`).data.publicUrl);
        return r.ok ? await r.json() : {};
      } catch (e) {
        return {};
      }
    },
    async put(code, file, blob) {
      const { error } = await (await bucket()).upload(`${code}/${file}`, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      fail(error);
      return file;
    },
    async files(code) {
      const b = await bucket();
      const { data, error } = await b.list(code, { limit: 2000, sortBy: { column: 'name', order: 'desc' } });
      fail(error);
      return data.map((f) => parse(f.name, b.getPublicUrl(`${code}/${f.name}`).data.publicUrl)).filter(Boolean);
    },
    /** Live messages between the host and the phones (Supabase Realtime
     *  broadcast; nothing is stored). Returns { send(payload) }. */
    async channel(code, onMessage) {
      const ch = (await client()).channel('festive-' + code, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'msg' }, (m) => onMessage(m.payload));
      await new Promise((res, rej) => ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') res();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') rej(new Error('Could not connect the live game'));
      }));
      return { send: (payload) => ch.send({ type: 'broadcast', event: 'msg', payload }) };
    },
  };

  const key = (code) => 'festive-faces:demo:' + code;
  const read = (code) => JSON.parse(localStorage.getItem(key(code)) || 'null');
  const local = {
    async partyExists(code) { return !!read(code); },
    async createParty(code, name) { localStorage.setItem(key(code), '[]'); localStorage.setItem(key(code) + ':info', JSON.stringify({ name: name || '' })); },
    async partyInfo(code) { return JSON.parse(localStorage.getItem(key(code) + ':info') || '{}'); },
    async put(code, file, blob) {
      const url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
      const all = read(code) || [];
      all.unshift({ file, url });
      localStorage.setItem(key(code), JSON.stringify(all));
      return file;
    },
    async files(code) { return (read(code) || []).map((x) => parse(x.file, x.url)).filter(Boolean); },
    async channel(code, onMessage) {
      const ch = new BroadcastChannel('festive-demo-' + code);
      ch.onmessage = (e) => onMessage(e.data);
      return { send: (payload) => ch.postMessage(payload) };
    },
  };

  const api = demo ? local : remote;
  /** "Festive Faces" or "Festive Faces of <group>". */
  const title = (info) => { const g = String((info && info.name) || '').trim().slice(0, 40); return g ? `Festive Faces of ${g}` : 'Festive Faces'; };
  window.FestiveStore = Object.assign({ demo, cleanCode, newCode, title }, api, {
    /** Everything in the party: { faces, photos }. */
    all: async (code) => sort(await api.files(code)),
    list: async (code) => sort(await api.files(code)).faces,
    /** True if the party already has a headshot of this person. */
    hasFace: async (code, name) => (await api.files(code)).some((x) => x.kind === 'face' && person(x.name) === person(name)),
    addFace: (code, blob, name) => api.put(code, faceFile(name), blob),
    /** A shared photo: the original first, so nothing is listed if the storage refuses it. */
    async addPhoto(code, small, original, by) {
      const id = `${Date.now()}`, who = slug(by);
      await api.put(code, `${id}-photo-${who}.jpg`, original);
      await api.put(code, `${id}-thumb-${who}.jpg`, small);
    },
    /** A link that downloads the original instead of opening it. */
    downloadUrl: (p) => (demo ? p.full : p.full + '?download=' + encodeURIComponent(p.saveAs)),
  });
})();
