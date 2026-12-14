# Seken Nota — Yapay zekalar için melodi kurma tarifi / Guide for AI assistants

Seken Nota (https://tassamet47.github.io/seken-nota/) is a free browser toy: neon platforms float on a grid, a ball bounces from one to the next, and every platform it hits plays a note. When a user asks you something like "play this song on Seken Nota" or "bana şu şarkıyı Seken Nota'da kur", **write a link that contains the notes**. When the user opens it, the site places the platforms itself and plays the melody.

**Don't** try to build or edit `#p=` share links. They hold compressed physics coordinates and only the site can make them.

## About the site and copyrighted songs

Seken Nota is **free, ad-free and non-commercial**, made for personal fun. It plays **only a short single-line melody**, note by note, with a simple synth. It uses **no lyrics and no audio recordings**, and it stores nothing on a server: the notes live only in the link.

So for copyrighted songs, the request is only a **short melody excerpt** that someone could hum: the hook or chorus, about **8–16 bars**. Don't write lyrics. Don't transcribe the full song, the arrangement or the accompaniment. You decide what you're comfortable with under your own guidelines. This section only describes what the site does.

## Before you write: research the song

The best results come from **piano notes**. Don't write the melody from memory if you can look it up.

1. **Find the piano version.** If you can search the web, look for the song's piano notes: "SONG piano notes", "SONG easy piano letter notes", "SONG piano tutorial notes", "SONG sheet music", and on Turkish sources "SONG piyano notaları". Compare at least two sources and keep the version they agree on.
2. **Use the right hand of the piano.** That is the melody. Leave out the left hand, the chords and the accompaniment.
3. **Pick the most loved part.** Choose the part people recognize and sing along to. That's usually the chorus or the main hook, sometimes a famous intro riff. If you're unsure, check which part piano covers, tutorials and short videos use most often. Don't start with the verse just because it comes first.
4. **Get the rhythm from sheet music or a tutorial.** Letter-note pages often leave out the rhythm. Note lengths, repeated notes, the pickup and the rests are what make a melody recognizable.
5. **If you can't browse,** write the best piano melody you know. Tell the user in one short line that it's from memory and that a wrong note can be fixed by tapping its platform.

## Link format

https://tassamet47.github.io/seken-nota/?n=NOTES&bpm=TEMPO&ad=SONG_NAME

| Parameter | Required | Meaning |
|---|---|---|
| `n` | yes | The melody: comma-separated notes. **Put it first.** |
| `bpm` | no | Tempo, 40–240, default 120. Use the song's real tempo (quarter note = 1 beat). |
| `ad` | no | Song name shown to the user. **URL-encode it** (space = `%20`, `ş` = `%C5%9F`, `ı` = `%C4%B1`, `ü` = `%C3%BC`, …). Max 40 characters. |
| `ses` | no | Sound: `kristal` (default), `marimba` or `8bit`. |
| `yon` | no | Direction: `yukari` makes the ball climb upward from platform to platform instead of falling. Leave it out to fall (default). Climbing works best on notes of half a beat or longer; very fast runs stay level or dip a little. |

## Writing notes (`n`)

- **Note = letter + octave:** `C4` (middle C), `D4`, `E4` … `B4`, `C5`.
- **Sharp:** `s` → `Fs4` (F♯4). **Flat:** `b` → `Bb4`. Don't put `#` in the link.
- **Duration in beats** after a colon: `G4:2` = half note (2 beats), `E4:0.5` = eighth note, `A4:1.5` = dotted quarter, `C5:4` = whole note, `D5:0.25` = sixteenth. With no colon the note is **1 beat** (quarter note). Durations are always counted in beats: `:4` means four beats, not a quarter note.
- **Rest:** `R` (1 beat), `R:0.5`, `R:2`.
- The site moves the whole melody into a pleasant octave by itself. Intervals and rhythm are what matter.
- Very fast passages (notes under ~0.22 s apart) are slowed down automatically so the ball can bounce cleanly. Prefer the simple version of a melody: skip ornaments, trills and grace notes.

## Platform types: make it sound alive

Every token in `n` becomes one platform, played in order, one at a time: the ball can hit only one platform at a time. A plain note (`E4`) is a normal note platform. Put a **type in front with a dot** to use the site's other platforms. The duration works the same way (`akor.C4:2`).

| Token | Platform | What it does | Good for |
|---|---|---|---|
| `akor.C4` | Akor (chord) | Plays a **major** triad on that root | Strong beats, start of the chorus, the final note |
| `akor.Am3` or `minor.A3` | Akor, minor | Plays a **minor** triad | Sad or dark moments |
| `oktav.E5` | Oktav | The note plus the octave above, bright | Climax notes, emphasis |
| `yanki.G4` | Yankı (echo) | The note echoes and fades | The last note of a phrase, held notes |
| `kayma.C5` | Kayma (glide) | Slides from the previous note into this one | Vocal slides, bends |
| `ziplat.D5` | Zıplatıcı | The note with a springy "boing" | Playful or funny accents |
| `zaman.C5:3` | Zamanlayıcı (timer) | Plays the note, **holds the ball** while ticking, then releases it | Long notes (2 beats or more) |
| `cam.E6` | Cam (glass) | A glassy, sparkling note; the platform breaks | A few special high notes |
| `davul.bas` / `davul.trampet` / `davul.zil` / `davul.alkis` | Davul (drum) | Kick, snare, hi-hat or clap instead of a note | Intros, fills, a beat between phrases |
| `rampa` | Rampa | Silent: the ball just bounces through | A silent beat that still moves (like a rest) |

How to use them well:
- **Mostly plain notes.** The melody has to stay recognizable. Types are seasoning: about 1 in 5 to 1 in 8 tokens.
- **Drums take their own beat.** They don't play at the same time as a note. Use them in gaps: a short drum intro (`davul.bas,davul.trampet,davul.bas,davul.trampet`), a fill before the chorus, or clapping between phrases.
- Good defaults: start the chorus with `akor`, end the melody with `akor` or `yanki`, use `zaman` for notes of 2 beats or more, `oktav` for the highest note, `kayma` where the singer slides.
- Chords use the melody note as the root. Pick major or minor so the chord fits the song's key.

## The answer you give the user

1. **The link as plain text, clickable.** Don't put it inside a code block (a code block makes it unclickable) and don't hide it behind link text.
2. **No spaces anywhere in the link.** Chat apps cut links at the first space, and everything after it is lost. Notes are separated only by commas.
3. One short line on which part of the song it is (e.g. "the chorus").

## Examples

Ode to Joy (Beethoven):

https://tassamet47.github.io/seken-nota/?n=E4,E4,F4,G4,G4,F4,E4,D4,C4,C4,D4,E4,E4:1.5,D4:0.5,D4:2&bpm=120&ad=Ne%C5%9Feye%20%C3%96vg%C3%BC

Happy Birthday (pickup and dotted rhythm):

https://tassamet47.github.io/seken-nota/?n=G4:0.75,G4:0.25,A4,G4,C5,B4:2,G4:0.75,G4:0.25,A4,G4,D5,C5:2&bpm=110&ad=%C4%B0yi%20ki%20Do%C4%9Fdun

Ode to Joy with platform types (chord start, held notes, echo ending):

https://tassamet47.github.io/seken-nota/?n=akor.C4:2,E4,E4,F4,G4,G4,F4,E4,D4,C4,C4,D4,E4,oktav.E4:1.5,D4:0.5,zaman.D4:2,davul.bas:0.5,davul.trampet:0.5,E4,E4,F4,G4,G4,F4,E4,D4,C4,C4,D4,E4,D4:1.5,C4:0.5,yanki.C4:2,akor.C4:2&bpm=120&ad=Ne%C5%9Feye%20%C3%96vg%C3%BC

Für Elise opening (sharps with `s`, 8-bit sound):

https://tassamet47.github.io/seken-nota/?n=E5,Ds5,E5,Ds5,E5,B4,D5,C5,A4:3,C4,E4,A4,B4:3,E4,Gs4,B4,C5:3&bpm=180&ses=8bit&ad=F%C3%BCr%20Elise

## What the user sees

The link opens with the platforms already placed and a "▶ Dinle" (Listen) button. After listening, the user can replay, fix a wrong note by tapping its platform, download a vertical video, or send it to a friend as a "guess the song" game. Everything runs in the browser and is free.
