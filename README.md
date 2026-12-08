# Podium: learn to conduct with your webcam

Version 0.3.0

Podium teaches orchestral conducting. Your webcam tracks your baton hand, and a synthesized orchestra responds to your beat. The course runs from your stance and the basic beat (the *ictus*), through the 2, 3 and 4-beat patterns, tempo and dynamics, up to leading whole pieces with a ritardando, a fermata and a cut-off.

Everything runs **offline, on your laptop**. There is no install, no account and no internet connection, and nothing leaves your computer.

---

## Quick start

1. Unzip the whole folder somewhere, keeping its structure.
2. Double-click **`index.html`**. It opens in your web browser. Chrome or Edge is recommended.
3. The curtain opens and the orchestra tunes. Raise your hand (or click, or press a key) to hush them.
   You can turn the intro off in Settings, or click **Skip the intro**.
4. Choose **I'm new to conducting** (start at lesson 1) or **I've conducted before** (unlock everything).
5. On the stage, click **Turn on the camera** and allow camera access when the browser asks.
   The first start takes a few seconds while the pose tracker loads from the folder.
6. Press **Start** (or the space bar).

**Camera on/off:** the camera button at the top right turns the camera on or off at any time. When it is off, the camera is fully released (your webcam light goes out).

**Camera setup:** the whole camera picture is shown, and the pattern guide is sized to fit inside it. Stand or sit 1.5 to 2.5 m (5 to 8 ft) from the laptop so the camera sees you from the waist up; if you are too close, the stage tells you to step back. Light your face from the front and avoid a bright window behind you. Only one person should be in view. Holding a pencil as a baton helps it feel real.

**No camera, or just testing?** Click **Use the mouse instead**. The mouse pointer becomes the baton tip and everything else works the same.

### If the camera does not start from a double-clicked file

Some browsers (mostly Firefox, or setups with strict policies) refuse the camera for pages opened as local files. In that case:

- Use Chrome or Edge, **or**
- Run the optional launcher in the folder, which serves the app at `http://127.0.0.1:8765` on your own machine only:
  - Windows: double-click `start-windows.bat`
  - macOS: double-click `start-mac.command` (the first time: right-click it, then choose Open)
  - Linux: run `./start-linux.sh`

  The launchers need **Python 3** installed (see "Third-party software" below). They are not needed in Chrome or Edge.

---

## How it works

### The lobby

After the title, the lobby has six doors: **Foundations**, **Ambidextrous**, **Challenges**, **Concert season**, **The studio** and the **Practice room**. 75 stars can be earned in total.

### Foundations (11 lessons)

| # | Lesson | What you learn | Mode |
|---|-------|----------------|------|
| 1 | Stance & ready position | Posture and where the baton starts | Hold the pose |
| 2 | The ictus | The bounce that marks each beat | Guided, clicks at 60 BPM |
| 3 | Conducting in 2 | The 2-beat pattern (Mozart) | Guided |
| 4 | Conducting in 3 | The 3-beat pattern (Minuet in G) | Guided |
| 5 | Conducting in 4 | The 4-beat pattern (Ode to Joy) | Guided |
| 6 | Hold the tempo | Keep 108 BPM after the click stops | Guided |
| 7 | Size is volume | Show dynamics with gesture size | Guided |
| 8 | Lead: Ah vous dirai-je | Start and lead a piece in 2 | Lead |
| 9 | Lead: Minuet in G | Lead in 3 | Lead |
| 10 | Lead: Ode to Joy | Lead in 4, with dynamics | Lead |
| 11 | Lead: Largo | Ritardando, fermata and cut-off | Lead |

### Ambidextrous (5 lessons)

Unlocks after lesson 5 of Foundations (Conducting in 4). Conductors use both hands: the baton hand keeps time, the **free hand** (the one without the baton) cues players and shapes the sound. This works the same for right- and left-handed people: set your baton hand in Settings and the other one becomes the free hand.

| # | Lesson | What you learn |
|---|--------|----------------|
| 1 | Mirror image | The free hand mirrors the beat pattern *(camera only)* |
| 2 | Independence | The free hand stays still while the baton beats (Pachelbel's Canon) *(camera only)* |
| 3 | Cueing the sections | Raise the free hand to bring in the horns, timpani and brass on time |
| 4 | Free-hand dynamics | Raise and lower the free hand for crescendos and diminuendos |
| 5 | Two hands, one orchestra | Everything together |

With the mouse as baton, the free hand is on the keyboard: hold **Shift** to raise it for a cue, and **Arrow Up / Arrow Down** to raise or lower it for dynamics. Lessons 1 and 2 need the camera.

### Challenges (5)

The orchestra has its own ideas: a **runaway orchestra** that keeps speeding up, a **sleepy orchestra** that drags, **tempo changes** mid-piece (*più mosso*, *allargando*), a **dynamic roller-coaster** with markings that change every time you play, and **surprise fermatas** in Greensleeves. Unlocks after lesson 8 of Foundations (your first lead).

### Concert season (4 concerts)

Play a programme of 2 to 4 pieces in a row in front of an audience: **Village Hall** (80 seats), **Conservatory Recital** (200), **City Concert Hall** (900) and the **Summer Festival Finale** (2,400). Your concert score is the average of the pieces, and the audience reacts. Unlocks after the Largo; each concert unlocks the next.

### The studio: your own edition

Conductors don't write the notes; they decide how the notes are played. In the studio you make your own *edition* of any of the six pieces:

1. Pick a piece and click **New edition**. It starts with the composer's markings.
2. Set the **opening tempo**.
3. Click any bar of the score and mark it: a **dynamic** (*pp* to *ff*), a **tempo change** (*Più mosso*, *Meno mosso*, *A tempo*, or an exact BPM) and/or a **fermata**.
4. Choose the **ending**: a *ritardando* from any bar, and a final fermata with cut-off.
5. Click **Listen** to hear the orchestra play your edition, with the bars lighting up as it goes.
6. Click **Conduct it**. You lead it in Lead mode and are scored against *your* markings: the tempo of each section, your dynamics, your fermatas, ritardando and cut-off.

Editions are saved in this browser. **Share code** gives a short line of text (starting `PODIUM-EDITION-1:`) that you can send to anyone; they paste it into **Import an edition code**. Nothing goes online. Editions earn no stars; your best score for each is shown.

### Replays

After any piece, **Watch replay** plays back your baton path over the pattern, with every beat marked green (good) or orange (off). No video is recorded: only the baton position, and only until you leave the results.

### Modes and scoring

- **Guided mode:** the music runs at a fixed tempo. A blue *ghost baton* traces the pattern, and you follow it. You are scored on **timing** and **pattern shape**, plus **dynamics** where marked.
- **Lead mode:** the orchestra follows you. Give one *preparatory beat* in the tempo you want, then the *downbeat*, and the music starts. Each beat you give moves the music forward, and if you stop, the orchestra waits. The time between your beats sets the **tempo** and the height of your gestures sets the **volume**. You are scored on completion, steadiness, tempo, pattern direction and dynamics, plus cues, fermatas, ritardando and cut-off where the piece has them.

Scores run from 0 to 100. 60 passes (★), 75 earns ★★ and 90 earns ★★★. A beginner needs at least one star to unlock the next lesson. Experienced mode unlocks everything; you can switch it on or off on the Course page.

### Practice room

Pick any piece or a pattern drill (in 1, 2, 3 or 4), in Lead or Guided mode, at any tempo. You can turn the pattern guide, metronome and dynamics scoring on or off. Your best score for each setup is kept.

### Settings

- **Baton hand:** right or left. Left-handed conductors get mirrored patterns, and the other hand is the free hand.
- **Input:** webcam or mouse.
- **Camera delay** (default 90 ms): webcams show you slightly in the past. If the app keeps calling you *late* when you feel on time, raise this. If it calls you *early*, lower it.
- **Metronome volume**, whether to draw your shoulders and arms on the stage, and whether to play the title intro.
- **Reset all progress.**

### How a beat is detected

The pose tracker finds your shoulders, wrists and index fingers about 30 times a second. Positions are measured relative to your shoulder width, so it works whether you stand near or far. A beat (*ictus*) is detected at the **lowest point of a downward stroke, where the hand bounces back up**. So give every beat a small, clear bounce, including beat 4 in a 4-beat pattern.

---

## Offline and privacy

- The app makes **no network requests**. I verified this by running it with the network disabled and logging every request: none left the computer.
- Camera frames are processed in the browser's memory on your machine. They are never saved or sent anywhere.
- Replays keep only the baton's position (a list of numbers), in memory, and are discarded when you leave the results.
- The only thing stored is your progress and settings, in the browser's local storage for this file. **Reset all progress** in Settings erases them.

---

## Third-party software

Podium's own code (everything in `js/`, `css/`, `index.html`) was written for this project. It relies on the following third-party components:

| Component | Required? | What it does | Where | License |
|-----------|-----------|--------------|-------|---------|
| **A web browser**: Chrome or Edge 113+ (recommended), or Firefox 115+ | **Required** | Runs the app, camera access, Web Audio, WebAssembly | Already on your laptop | Browser's own |
| **Google MediaPipe Tasks Vision** 0.10.14 (JavaScript + WebAssembly) | **Required for camera mode** (bundled) | The pose-tracking engine | `vendor/mediapipe/` | Apache 2.0 |
| **MediaPipe Pose Landmarker Lite** model (float16, v1; BlazePose GHUM 3D) | **Required for camera mode** (bundled) | The neural network that finds your body landmarks | `vendor/mediapipe/pose_landmarker_lite.task.js` | Apache 2.0 (per Google's model card) |
| **Python 3** | Optional | Only for the `start-*` launcher scripts, if your browser refuses the camera on local files | Install from python.org if wanted | PSF License |
| **Node.js, npm, esbuild 0.24.0, curl** | Developers only | Only to rebuild `vendor/` with `tools/build-vendor.sh`. **Not needed to use the app.** | Not included | MIT / various |

Details, versions and checksums are in `THIRD_PARTY_NOTICES.md`.

**Not used:** no audio samples or recordings, no web fonts, no analytics, no CDN, no cloud services. The orchestra is synthesized live by the browser's built-in Web Audio API. The music is public domain: Mozart (1781), Petzold (c. 1725), Beethoven (1824), Dvořák (1893), Pachelbel (c. 1690) and the traditional English *Greensleeves* (16th century). The melodies were transcribed and arranged for this app.

---

## Folder layout

```
index.html                 open this
css/style.css
js/patterns.js             beat-pattern shapes (2, 3, 4) and hints
js/music.js                the six pieces, variants and the automatic arranger
js/audio.js                synthesized orchestra (Web Audio)
js/tracker.js              camera / mouse input, pose tracking
js/session.js              beat detection, orchestra following, cues, fermatas, scoring
js/content.js              lessons, challenges and concerts
js/studio.js               the studio: your own editions, preview player, share codes
js/fx.js                   orchestra lights, curtain, count-ups
js/app.js                  title, lobby, screens, drawing
vendor/mediapipe/          bundled third-party pose tracker + model (see notices)
start-windows.bat, start-mac.command, start-linux.sh   optional launchers (need Python 3)
tools/build-vendor.sh      developer script to rebuild vendor/
README.md, THIRD_PARTY_NOTICES.md
```

## Changes in v0.3.0

- New: **The studio** (your own editions; see above).
- Fix: very soft (*pp*) beats, especially beat 4 in a 4-beat pattern, could be missed because the bounce was too small to register. The beat detector is now more sensitive.

## Known limitations (v0.3.0)

- Tested in Chromium, with a simulated camera and with a scripted "conductor" (mouse plus keyboard free hand) driving every lesson, challenge, the first concert and a studio edition end to end. The two camera-only Ambidextrous lessons (Mirror image, Independence) could not be scripted and are untested. **Not yet tested with a real person in front of a real webcam.** Beat-detection sensitivity and camera delay may need tuning on your laptop; please report what you see.
- Not tested in Safari.
- Beat detection needs a visible bounce on every beat. Very smooth *legato* conducting with no bounce may miss beats.
- Pattern scoring in lead mode checks the **direction** each beat travels (down, in, out, up), not the full shape.
- Gesture size is judged against your own shoulder width, so very large or very small movements are judged relative to your body, not the screen.
- The free hand is judged by its height (cues, dynamics) and, in Mirror image, its sideways movement. Fine finger or wrist gestures are not tracked.

---

## License

Podium's own code (`index.html`, `css/`, `js/`, the launcher scripts and `tools/`) is released under the **MIT License**; see `LICENSE`. Copyright (c) 2026 Pranav Bhogaraju.

The files in `vendor/mediapipe/` are third-party and remain under the **Apache License 2.0** (`vendor/mediapipe/LICENSE-Apache-2.0.txt`); see `THIRD_PARTY_NOTICES.md`. The music is in the public domain.
