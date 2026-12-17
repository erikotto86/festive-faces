# Festive Faces

A party photo wall. Guests join with an invite code, take a headshot of
someone, line the face up in an oval and pick a scene (elf, Santa, snowman,
reindeer, ornament, snow globe). The picture lands on a wall page the host
keeps open on a big screen.

Plain HTML/CSS/JS, no build step. The scenes are drawn in code on a canvas
in the guest's browser (`templates.js`); nothing is sent to an AI service.

- `index.html` + `app.js`: the guest page. `?code=ABCDE` joins directly.
- `gallery.html` + `gallery.js`: the host's wall. Start a party here to get
  a code, a join link and a QR code. It checks for new pictures every 4 s.
- `store.js`: storage. Pictures go to the public Supabase Storage bucket
  `festive-faces`, one folder per invite code (`CODE/<time>-<scene>-<name>.jpg`,
  plus `CODE/party.json` marking the party as real).
- `setup.sql`: run once in the Supabase SQL Editor to create the bucket and
  its two rules (anyone can view, anyone can add; nobody can change or delete
  from the page, so remove pictures in the Supabase dashboard).

## Try it with no setup

Add `?demo=1` and everything stays in that one browser:

    python3 -m http.server 8766
    open "http://localhost:8766/gallery.html?demo=1"

## Releasing

Bump `?v=N` on the scripts and stylesheet in both HTML files (Safari caches).
