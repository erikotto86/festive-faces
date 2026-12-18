# Festive Faces

A party guessing game. Guests join with an invite code and send a headshot
of someone, lined up in an oval and tagged with a name. The host's wall page
counts the faces coming in, then runs the show: **Start the show** puts up two
random people morphed into one photo wearing a Santa hat, **Reveal** shows the
two original headshots and names, **Next** moves on (Space, Enter or the right
arrow also advance).

Plain HTML/CSS/JS, no build step. The morph runs in the host's browser
(`mashup.js`): MediaPipe Face Landmarker finds 468 points on each face, both
photos are warped to the average shape, and the faces are blended 50/50 inside
a soft outline. Only what the guest framed in the oval is kept from each headshot (the head, from one of the two, with the blended face); a Santa hat (`hat.png`), a Santa suit (`suit.png`) and a red backdrop replace the rest. Each photo's background is
cut away first (MediaPipe selfie segmenter) and replaced with a festive
backdrop. The host page and the phones play countdown, reveal and final-score sounds
(`sound.js`: Web Audio, no sound files; each has its own on/off checkbox). Nothing is sent
to an AI service; the landmark model is downloaded from Google's model
storage and runs locally. A headshot where no face can be found is skipped.

**Guessing game.** Guests give their own name when they join. Each round
their phone lists everyone who has a headshot in; they pick two and lock in.
On Reveal the host page scores it (1 point per person named correctly, 3 for
both) and shows the scoreboard. Each round has a countdown (30 s by default, set in the lobby); at zero the
answer is revealed. The lobby also sets the number of rounds (default: half the photos, so each
face appears once). **End show**, the last round, or running out of new pairs
puts the final leaderboard on the host page and every phone. The host page is in charge: it broadcasts the
round state every 3 s over a Supabase Realtime channel (`festive-CODE`),
sends each round's mashup as a small JPEG, phones send `hello`, `guess`
and `need` (resend the picture) messages back, and nothing about the game is
stored on the server. Scores are kept in the host browser's localStorage, so
run the show from one browser.

- `index.html` + `app.js`: the guest page. `?code=ABCDE` joins directly.
- `gallery.html` + `gallery.js`: the host's wall and show. Start a party here
  to get a code, a join link and a QR code. It checks for new faces every 4 s.
- `store.js`: storage and the live channel. Headshots go to the public Supabase Storage bucket
  `festive-faces`, one folder per invite code (`CODE/<time>-face-<name>.jpg`, an 800 px square,
  plus `CODE/party.json` marking the party as real and holding the group name). Mashups are not stored.
- `setup.sql`: run once in the Supabase SQL Editor to create the bucket and
  its two rules (anyone can view, anyone can add; nobody can change or delete
  from the page, so remove headshots in the Supabase dashboard).

## Try it with no setup

Add `?demo=1` and everything stays in that one browser:

    python3 -m http.server 8766
    open "http://localhost:8766/gallery.html?demo=1"

## Releasing

Bump `?v=N` on the scripts and stylesheet in both HTML files (Safari caches).

## Shared photos

On the phone, **Take headshot** adds a face to the game and **Share a photo**
adds party photos (several at once). Shared photos are kept at their original
size (`<time>-photo-<Name>.jpg`) with a small copy for screens
(`<time>-thumb-<Name>.jpg`). The host lobby shows six at a time, swapping one
every few seconds, and `photos.html?code=CODE` lists them all with a Download
link each. Originals need the bucket's file size limit raised from the first
2 MB (see the end of `setup.sql`); until then a photo too big for the bucket is
saved as a smaller copy.

## Mac app

`mac/` holds a small native Mac app that shows the host wall in its own window
(full screen with Ctrl+Cmd+F). It loads the live site, so it always has the
current game. Build it with Xcode's command line tools:

```bash
./mac/build.sh
```

The app lands in `mac/build/Festive Faces.app`; drag it to Applications.
Links to the join page and the photos page open in the default browser.
