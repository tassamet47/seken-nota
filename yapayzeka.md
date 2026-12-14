# Seken Nota — Yapay zekalar için melodi kurma tarifi / Guide for AI assistants

Seken Nota (https://tassamet47.github.io/seken-nota/) is a free browser toy: neon platforms float on a grid, a ball bounces from one to the next, and every platform it hits plays a note. When a user asks you something like "play this song on Seken Nota" or "bana şu şarkıyı Seken Nota'da kur", **write a link that contains the notes**. When the user opens it, the site places the platforms itself and plays the song.

**Don't** try to build or edit `#p=` share links. They hold compressed physics coordinates and only the site can make them.

## Before you write: research the song (important)

The best results come from **piano notes**. Don't write the melody from memory if you can look it up.

1. **Find the piano version.** If you can search the web, look for the song's piano notes first: search for "SONG piano notes", "SONG easy piano letter notes", "SONG piano tutorial notes" or "SONG sheet music", and on Turkish sources "SONG piyano notaları". Sites with letter notes (C D E F G…) and sheet music (MuseScore and similar) are good sources. Compare at least two sources and keep the version they agree on.
2. **Use the right hand of the piano.** That is the melody line. Leave out the left hand, the chords and the accompaniment.
3. **Pick the most loved part.** Choose the part people recognize and sing along to. That is usually the chorus or main hook; for some songs it's the famous intro riff. If you're unsure, check which part piano covers, tutorials and short videos use most often, and start there. Don't start with the verse just because it comes first.
4. **Check the rhythm** against the sheet music or tutorial: note lengths, repeated notes, the pickup and the rests. A melody with the right notes but the wrong rhythm isn't recognizable.
5. **If you can't browse,** write the best piano melody you know. Tell the user in one short line that it's from memory and a wrong note can be fixed by tapping that platform.

## Link format

```
https://tassamet47.github.io/seken-nota/?ad=SONG_NAME&bpm=TEMPO&n=NOTES
```

| Parameter | Required | Meaning |
|---|---|---|
| `n` | yes | The melody. Comma-separated notes with no spaces. |
| `ad` | no | Song name, shown to the user. URL-encode it (space = `%20`, `ş` = `%C5%9F`, …). Up to 40 characters. |
| `bpm` | no | Tempo, 40–240. Default 120. Use the song's real tempo (quarter note = 1 beat). |
| `ses` | no | Sound: `kristal` (default), `marimba` or `8bit`. |

## Writing notes (`n`)

- **Note = letter + octave:** `C4` (middle C), `D4`, `E4`, `F4`, `G4`, `A4`, `B4`, `C5` …
- **Sharp:** `s` → `Fs4` (F♯4), `Cs5`. **Flat:** `b` → `Bb4`, `Eb5`.
  Don't use `#` in the link: browsers treat it as a URL fragment. The site repairs it if it slips in, but `s` is safer.
- **Duration in beats** after a colon: `G4:2` = 2 beats, `E4:0.5` = half a beat (eighth note), `A4:1.5` = dotted quarter, `C5:4` = whole note. With no colon the note lasts **1 beat**. Fractions also work: `D4:1/2`.
- **Rest:** `R` (1 beat), `R:0.5`, `R:2`.
- The octave may be left off after the first note; the previous octave is reused (`C4,D,E,F` = C4 D4 E4 F4).
- Solfège is accepted too: `Do4,Re4,Mi4,Fa4,Sol4,La4,Si4`.
- Octave placement doesn't matter much: the site shifts the whole melody to a pleasant register. **Intervals and rhythm do matter.**

## Tips for a recognizable result

1. One line only, the **main melody** (the piano's right hand) (what someone would hum). No chords, no bass, no accompaniment.
2. Use the **most loved, most recognizable part** (see the research steps above). **At most ~150 notes**; 20–80 is ideal.
3. Get the rhythm right. Repeated notes need their own entries (`E4,E4,E4:2`). Durations carry the feel of the song.
4. If the melody has a pickup (anacrusis), start with it.
5. Give the user a **single clickable link** as the result. Optionally add one line on which part of the song it is.

## Examples

Ode to Joy (Beethoven):
```
https://tassamet47.github.io/seken-nota/?ad=Ne%C5%9Feye%20%C3%96vg%C3%BC&bpm=120&n=E4,E4,F4,G4,G4,F4,E4,D4,C4,C4,D4,E4,E4:1.5,D4:0.5,D4:2
```

Happy Birthday (with a pickup and dotted rhythm):
```
https://tassamet47.github.io/seken-nota/?ad=%C4%B0yi%20ki%20Do%C4%9Fdun&bpm=110&n=G4:0.75,G4:0.25,A4,G4,C5,B4:2,G4:0.75,G4:0.25,A4,G4,D5,C5:2
```

Für Elise opening (sharps with `s`, 8-bit sound):
```
https://tassamet47.github.io/seken-nota/?ad=F%C3%BCr%20Elise&bpm=180&ses=8bit&n=E5,Ds5,E5,Ds5,E5,B4,D5,C5,A4:3,C4,E4,A4,B4:3,E4,Gs4,B4,C5:3
```

## What the user sees

The link opens with the platforms already placed and a "▶ Dinle" (Listen) button. Afterwards the user can replay, fix any wrong note by tapping a platform, download a vertical video, or send it to a friend as a "guess the song" game. Everything runs in the browser and is free.
