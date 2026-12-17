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
  /* Each guest headshot is one file in the party's folder:
   *   <time>-face-<Name>.jpg   (the face cropped to the oval's bounding box) */
  function parse(file, url) {
    const m = /^(\d+)-face-(.+)\.jpg$/.exec(file);
    return m ? { file, url, time: +m[1], name: m[2].replace(/_/g, ' ') } : null;
  }
  const faceFile = (name) => `${Date.now()}-face-${slug(name)}.jpg`;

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
    async list(code) {
      const b = await bucket();
      const { data, error } = await b.list(code, { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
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
    async list(code) { return (read(code) || []).map((x) => parse(x.file, x.url)).filter(Boolean); },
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
    addFace: (code, blob, name) => api.put(code, faceFile(name), blob),
  });
})();
