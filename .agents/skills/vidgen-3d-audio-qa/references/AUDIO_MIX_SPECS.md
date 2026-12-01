# VidGen 3D — Audio Mix, Loudness & QA Reference Specifications

Evidence base: forensic `ffprobe`, `ebur128`, `volumedetect`, spectral FFT, and frame-by-frame motion measurements across all 7 reference reels (`1.mp4`–`7.mp4`).

---

## 1. Measured 7-Reel Loudness & Cadence Benchmarks

| Reel | Title / Paradigm | Duration | Integrated (I) | LRA | True Peak | VO Rate | Foley Density |
|---|---|---|---|---|---|---|---|
| **Reel 1** | Steam Locomotive Sand | `61.70 s` | `-14.1 LUFS` | `1.4 LU` | `-1.0 dBFS` | `3.19 w/s` | `~2.2 hits/s` |
| **Reel 2** | Red Baron Sun Rule | `59.73 s` | `-14.2 LUFS` | `1.8 LU` | `-1.3 dBFS` | `3.18 w/s` | `~2.4 hits/s` |
| **Reel 3** | Czech Hedgehog | `64.07 s` | `-14.1 LUFS` | `1.5 LU` | `-2.3 dBFS` | `3.09 w/s` | `~2.3 hits/s` |
| **Reel 4** | Wooden Horse Escape | `53.30 s` | `-14.2 LUFS` | `1.3 LU` | `-0.5 dBFS` | `3.58 w/s` | `~2.0 hits/s` |
| **Reel 5** | Hilltop Railway | `59.17 s` | `-14.1 LUFS` | `2.5 LU` | `-2.4 dBFS` | `3.64 w/s` | `~2.5 hits/s` |
| **Reel 6** | King's Potato Field | `66.67 s` | `-11.5 LUFS` | `3.5 LU` | `+1.5 dBFS`* | `3.33 w/s` | `3.00 spikes/s` |
| **Reel 7** | 12 Wooden Pegs Quarry | `64.77 s` | `-10.2 LUFS` | `2.8 LU` | `+0.2 dBFS`* | `3.47 w/s` | `2.81 spikes/s` |

*\*Reels 6–7 hit positive inter-sample peaks from brickwall limiting. VidGen 3D preserves their punchy mobile loudness while keeping a clean `-1.0 dBFS` True Peak ceiling to avoid AAC codec distortion.*

### Mastering Profiles (`audio_engine.py --profile`)

| Profile | Target `I` | Target `LRA` | True Peak (`TP`) | Use Case |
|---|---|---|---|---|
| **`broadcast`** *(default)* | **`-14.0 LUFS`** | `2.5 LU` | `-1.0 dBFS` | YouTube Shorts, Instagram Reels standard, Reels 1–5 parity |
| **`mobile-hot`** | **`-11.0 LUFS`** | `3.0 LU` | `-1.0 dBFS` | High-impact feed punch matching Reels 6–7 loudness without clipping |

### Spectral Energy Target (Measured Across Voice-Driven Mix)

| Band | Frequency Range | Reference Share | Role |
|---|---|---|---|
| Sub-bass | `20–120 Hz` | `3.5%–9.5%` | `bass_impact`, train/tank rumbles (high-pass VO at `85 Hz`) |
| Bass / Warmth | `120–300 Hz` | `26%–27%` | Male VO chest warmth + pizzicato/wood thuds |
| Voice Core | `300–2500 Hz` | `59%–66%` | Narration intelligibility (carve music slightly here during VO) |
| Presence | `2.5–5.0 kHz` | `1.9%–2.5%` | Consonant crispness, metallic clangs, spark crackles |
| Air / SFX | `5.0–8.0 kHz` | `~1.2%` | Whoosh shimmer, cash ching bells, high-frequency polish |

---

## 2. Voiceover Cadence, `words.json` & Punchline Timing

- **Cadence:** **`3.1–3.6 words/sec`** (~185–215 WPM), zero dead air (`< 6.5%` frames below `-28 dB` across the full mix).
- **Pre-Punchline Silence Drop:** Insert a **`0.30–0.40 s`** music mute window immediately before comedic twists or ironic callbacks (e.g., *"Sorry — the sand is for the cat."*, *"One slice. Perfectly ripe."*). Use `15 ms` raised-cosine fades at mute edges to prevent clicks.
- **Visual Lead:** Fire facial expression swaps and gesture peaks `0–2` frames before the accented word (`frame = Math.round(word.start * 30) - 2`).

### `words.json` Schema

```json
[
  { "word": "He", "start": 0.04, "end": 0.16 },
  { "word": "hammered", "start": 0.16, "end": 0.52 },
  { "word": "twelve", "start": 0.52, "end": 0.84 }
]
```

---

## 3. Adaptive Underscore & Sidechain Ducking Curves

### Multi-Act Underscore Styles (`acts[].style`)

| Style | Tempo Feel | Instrumentation (Pure Python DSP) | Narrative Beat |
|---|---|---|---|
| `pizzicato` | `112–120 BPM` | Plucked string arpeggios + muted bass bounce + crisp rim/snare tick | Hook, setup, schemes, playful contrast |
| `tension` | `96–112 BPM` | Minor low-register pedal + pulsing fifths + muted sub-heartbeat | Midnight raids, failure escalation, suspense |
| `hologram` | `100 BPM` | Ethereal cyan-bright fifth harmonics + gentle shimmer LFO + soft pulse | X-ray / physics blueprint cutaways |
| `triumph` | `118–124 BPM` | Full warm major brass-pad chords + driving upbeat march pulse | Act-3 payoff, golden-hour victory, finish line |
| `none` | — | Silent bed | Dry comedic gap or isolated SFX beat |

### Sidechain Ducking Curve (Underscore Under Voiceover)

| Parameter | Default Value | Behavior |
|---|---|---|
| Detection window | `25 ms` RMS | Tracks active speech energy in `--vo` |
| Activity threshold | `-34 dBFS` | Above threshold triggers ducking |
| Ducking depth | **`-11.0 dB`** (gain `0.28`) | Keeps music audible and rhythmic without fighting narration |
| Attack time | `35 ms` | Fast pull-down right as a syllable starts |
| Release time | `240 ms` | Smooth swell during natural phrase gaps (`0.3–0.6 s`) |
| Punchline hard mute | **`-∞ dB`** (`0.0` gain), `15 ms` cosine ramp | Total underscore drop across explicit `mutes[]` windows |

---

## 4. Continuous Stereo Environmental Ambience ("Soundings") Beds (`ambiences[]`)

Every scene must carry a living spatial room-tone / environmental bed (crossfaded across location cuts with `0.25 s` fade-in / `0.30 s` fade-out and gently ducked `-4.5 dB` under voiceover so foreground clarity stays crisp while the world feels alive).

| Ambience Style (`style`) | Acoustic Texture | Typical World / Scene |
|---|---|---|
| `city_street` | Dual-band traffic rumble (`70–420 Hz`) + stereo city air swells | Urban avenues, metro streets, transit hubs, cafés near roads |
| `tropical_beach` | Slow ocean swell LFO (`0.16 Hz`) + foaming surf shimmer (`1.2–5.2 kHz`) | Beaches, resorts, coastal vacations, outdoor leisure |
| `cafe_crowd` | Warm multi-formant asynchronous stereo chatter (`280–2300 Hz`) | Coffee shops, restaurants, co-working spaces, social meetups |
| `nature_day` | Gentle breeze gusts (`220–1800 Hz`) + randomized distant bird chirps (`2.6–3.9 kHz`) | Parks, trails, badminton/outdoor courts, countryside |
| `night_crickets` | Soft cool night air + stereo rhythmic cricket trills (`4.1–4.45 kHz`) | Evening rooftops, late-night city walks, camping, dusk beats |
| `rain_ambience` | Steady rain hiss (`350–5800 Hz`) + soft low-mid patter (`100–420 Hz`) | Rainy windows, dramatic tension beats, cozy indoor contrast |

---

## 5. Deterministic Foley Library (16 Cues) & Density Guidelines

Target **`2–3 Foley hits/sec`** across active action beats (120–180 cues per 60 s reel). Keep stereo pan subtle (`-0.45` to `+0.45`) to match on-screen object position while remaining mono-safe on phone speakers.

| Cue Type (`type`) | Default Dur | Acoustic Signature | Typical Visual Trigger |
|---|---|---|---|
| `whip_whoosh` | `0.32 s` | Band-passed noise sweep (`300→2600→400 Hz`) + pan sweep | `7–24 f` camera whip-pan, leaping character |
| `metal_clang` | `0.55 s` | Inharmonic steel modal partials + sharp strike impulse | Tank ram, sword/spear clank, rail spike, lever pull |
| `spark_crackle` | `0.60 s` | High-density micro-arc impulses + resonant high-pass sizzle | Wheel slip sparks, arc welding, braking scrape |
| `wood_thud` | `0.26 s` | Resonant low-mid body knock (`135→62 Hz`) + wood click | Mallet peg strike, crate drop, stocks slam, door rattle |
| `comic_pop` | `0.16 s` | Rapid upward sine chirp (`190→920 Hz`) + clean pop envelope | Caption/HUD pill pop, sweat bead, lightbulb, gag reveal |
| `cash_ching` | `0.65 s` | Dual bright bell chime (`2.55 kHz + 3.92 kHz`) + coin rattle | Flying `$` / `-1¢` coin popup, paid-by-the-ton beat |
| `hologram_hum` | `1.80 s` | Detuned cyan-sci-fi harmonic drone + subtle AM shimmer | X-ray Fresnel cutaway, macro glowing force rings |
| `bass_impact` | `0.75 s` | Sub pitch drop (`95→30 Hz`) + chest punch + warm clip | Cliff crack, table smash, 8-bit pixel explosion, title hit |
| `riser` | `1.50 s` | Rising filtered noise + accelerating harmonic tension swell | Pre-climax buildup, pressure creak before snap |
| `crowd_murmur` | `2.00 s` | Multi-formant modulated stereo noise chatter bed | City race crowd, laughing soldiers, village market |
| `footstep` | `0.14 s` | Dual heel-toe low thump + brief gravel scuff burst | Character walk cycle, tiptoe raid, pacing |
| `paper_rustle` | `0.38 s` | Triple crisp band-passed paper fold bursts (`1.6–6.8 kHz`) | Map unfold, flyer, boarding pass, notebook flip |
| `phone_ping` | `0.42 s` | Bright two-tone chime (`B5 → E6`) with clean harmonic decay | App notification, match alert, message/invite ping |
| `racket_hit` | `0.22 s` | Taut string pitch-drop twang + high-frequency cork snap | Badminton/tennis rally, sports hangout action beat |
| `door_creak` | `0.68 s` | Modulated sawtooth hinge scrape (`600–2400 Hz`) | Entering a café/venue, reveal doorway, comedy peek |
| `sparkle_chime` | `0.75 s` | Ascending C-major arpeggio shimmer (`C6→E7`) | Discovery moment, UI magic unlock, CTA glow |

---

## 6. `cues.json` Schema (`audio_engine.py --cues`)

```json
{
  "duration": 15.0,
  "bpm": 116,
  "seed": 42,
  "ambiences": [
    { "start": 0.0, "end": 7.5, "style": "city_street", "gain_db": -22.0 },
    { "start": 7.0, "end": 15.0, "style": "cafe_crowd", "gain_db": -21.0 }
  ],
  "acts": [
    { "start": 0.0, "end": 6.5, "style": "pizzicato", "gain_db": -14.0 },
    { "start": 6.5, "end": 10.5, "style": "hologram", "gain_db": -15.0 },
    { "start": 10.5, "end": 15.0, "style": "triumph", "gain_db": -13.0 }
  ],
  "mutes": [
    { "start": 12.2, "end": 12.55 }
  ],
  "cues": [
    { "time": 0.10, "type": "wood_thud", "gain_db": -3.0, "pan": -0.2, "pitch": 1.0 },
    { "time": 1.40, "type": "whip_whoosh", "duration": 0.35, "gain_db": -4.0, "pan": 0.35 },
    { "time": 3.00, "type": "phone_ping", "gain_db": -4.0, "pan": 0.1 },
    { "time": 6.50, "type": "hologram_hum", "duration": 2.40, "gain_db": -8.0 },
    { "time": 10.20, "type": "riser", "duration": 1.10, "gain_db": -6.0 },
    { "time": 11.30, "type": "bass_impact", "gain_db": -1.5 },
    { "time": 12.60, "type": "sparkle_chime", "gain_db": -3.0, "pitch": 1.05 }
  ]
}
```

Optional cue properties: `duration` (seconds override), `gain_db` (default `0.0`), `pan` (`-1.0` left to `+1.0` right, default `0.0`), `pitch` (frequency multiplier, default `1.0`), `seed` (per-cue integer override).

---

## 7. `shots.json` Schema (`qa_audit.py --shots`)

```json
{
  "shots": [
    { "id": 1, "name": "hook_depot", "a": 0, "b": 90 },
    { "id": 2, "name": "xray_cutaway", "a": 90, "b": 180 }
  ],
  "flash": [[178, 182]],
  "xfade": [[88, 92]],
  "planned": [[0, 3]]
}
```

Frames inside `flash`, `xfade`, `planned`, and shot cut boundaries (`a - 1`, `a`) are exempted from unplanned white-frame and pop-spike failures.

---

## 8. Cross-Platform Encoding & QA Thresholds

### System FFmpeg Reference Flags (Used by `render_video.mjs`)

```powershell
# Encode PNG sequence + mux mastered audio
ffmpeg -y -framerate 30 -start_number 0 -i "frames/element-%04d.png" `
  -i "master_audio.wav" `
  -map 0:v:0 -map 1:a:0 `
  -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags +faststart `
  -c:a aac -b:a 192k -shortest "final-short-1080x1920.mp4"
```

### Automated QA Pass/Fail Thresholds (`qa_audit.py`)

| Check | Hard Failure Threshold | Warning Threshold |
|---|---|---|
| Aspect ratio | Deviates `> 1%` from `9:16` (`0.5625`) | Resolution `< 720×1280` |
| Frame rate | Deviates `> 0.15 fps` from `30.0` | — |
| Integrated loudness | Outside `target_lufs ± 1.5 LU` | Outside `target_lufs ± 0.8 LU` |
| True peak | `> -0.2 dBFS` | `> -0.8 dBFS` |
| Black frames | Any unplanned frame with `mean_luma < 0.04` | — |
| White frames | Any unplanned frame with `mean_luma > 0.93` | — |
| Frozen spans | Any run `>= 12` consecutive frames with `MAD < 0.02` | Run `>= 8` frames |
| Dynamic contrast | — | Median `p5 > 0.22` (washed-out) or `p95 < 0.60` (flat) |
| Lower-third safe zone | — | High-contrast caption-like text intrusion in `y > 78%` |
