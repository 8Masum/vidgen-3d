---
name: vidgen-3d-audio-qa
description: >-
  Full environmental soundscape ("soundings") ambience beds, 16 deterministic Foley SFX,
  adaptive underscore + VO ducking, -14 LUFS / -11 LUFS mastering, headless Blender 4.5
  EEVEE rendering, Remotion 2D composite rendering, and automated visual/loudness QA for
  VidGen 3D vertical shorts. Use whenever rendering Blender EEVEE stills/plates, synthesizing
  ambience/Foley/score, mastering audio, compositing Remotion overlays, or running QA audits.
---

# VidGen 3D — Soundscapes ("Soundings"), EEVEE Render, Compositing & QA

Own the acoustic richness, reliable cross-platform rendering, and objective verification of every VidGen 3D video using **Blender 4.5 LTS**, **Python 3.11+ (`numpy`, `scipy`, `PIL`)**, **Node ESM + Remotion**, and **system `ffmpeg` / `ffprobe`**.

Full loudness specs & cue-sheet JSON schemas live in [`references/AUDIO_MIX_SPECS.md`](./references/AUDIO_MIX_SPECS.md).

---

## Step 1: Build the 4-Layer Acoustic Soundscape (`audio_engine.py`)
Never ship sterile silence beneath voiceovers. Layer all 4 audio dimensions in `<topic>/resources/cues.json`:

1. **Environmental Ambience ("Soundings", `ambiences[]`):** Continuous stereo background world beds (`city_street`, `tropical_beach`, `cafe_crowd`, `nature_day`, `night_crickets`, `rain_ambience`) matched to each scene location (`--ambience-gain-db -18.0`, auto-ducked `-5 dB` under VO).
2. **Frame-Locked Foley (`cues[]`, `2–3 hits/s`):** 16 deterministic procedural cues (`whip_whoosh`, `metal_clang`, `spark_crackle`, `wood_thud`, `comic_pop`, `cash_ching`, `hologram_hum`, `bass_impact`, `riser`, `crowd_murmur`, `footstep`, `paper_rustle`, `phone_ping`, `racket_hit`, `door_creak`, `sparkle_chime`).
3. **Adaptive Multi-Act Score (`acts[]` + `mutes[]`):** `pizzicato`, `tension`, `hologram`, `triumph` beds sidechain-ducked `-11 dB` under VO, with `0.3 s` punchline mute windows.
4. **Voiceover (`--vo`, optional ElevenLabs or user recording):** High-passed at `85 Hz`, `3.1–3.6 words/s`.

```powershell
python ".agents/skills/vidgen-3d-audio-qa/scripts/audio_engine.py" `
  --cues "<topic>/resources/cues.json" `
  --vo "<topic>/resources/vo.wav" `
  --profile broadcast `
  --out "<topic>/resources/master_audio.wav"
```
Use `--profile broadcast` (`-14.0 LUFS`, `LRA 2.5 LU`) or `--profile mobile-hot` (`-11.0 LUFS`, `LRA 3.0 LU`).

---

## Step 2: Fast Blender EEVEE Look-Dev Stills (`render_blender.py`)
Always inspect single-frame EEVEE stills (`2–5 s` each) with `read_file` BEFORE rendering a full animation:

```powershell
python ".agents/skills/vidgen-3d-audio-qa/scripts/render_blender.py" `
  --script "<topic>/resources/scene_build.py" `
  --frame 15 `
  --out "_workspace/temp/lookdev_f15.png"
```

---

## Step 3: Render Full Blender EEVEE 3D Plate (`render_blender.py`)
Renders a deterministic PNG sequence via Blender 4.5 LTS (`_workspace/downloads/blender/` or system PATH) and encodes a crisp H.264 `.mp4` plate via system `ffmpeg` (auto-cleans temp PNGs):

```powershell
python ".agents/skills/vidgen-3d-audio-qa/scripts/render_blender.py" `
  --script "<topic>/resources/scene_build.py" `
  --start 1 --end 180 --fps 30 --crf 16 `
  --out "<topic>/resources/eevee_plate.mp4"
```

---

## Step 4: Remotion 2D Composite & Final Audio Mux (`render_video.mjs`)
Copy `eevee_plate.mp4` into `_workspace/scripts/remotion-studio/public/plates/`, wire `VidGenComposite.tsx` (captions, dark-glass pills, transitions, CTA), and render + mux final deliverable into `<topic>/contents/`:

```powershell
node ".agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs" `
  --entry "src/index.ts" `
  --comp "<ProjectCompositeComp>" `
  --audio "<topic>/resources/master_audio.wav" `
  --scale 1 --crf 16 --fps 30 --sequence-fallback `
  --out "<topic>/contents/final-short.mp4"
```
*(If no 2D Remotion overlays are needed, mux directly via `ffmpeg -y -i eevee_plate.mp4 -i master_audio.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest <out.mp4>`.)*

---

## Step 5: Mandatory Automated Visual & Loudness QA (`qa_audit.py`)
```powershell
python ".agents/skills/vidgen-3d-audio-qa/scripts/qa_audit.py" `
  --video "<topic>/contents/final-short.mp4" `
  --shots "<topic>/resources/shots.json" `
  --target-lufs -14.0 `
  --out-dir "<topic>/resources/qa"
```
Add `--expect-silent` for silent preview exports. Inspect `qa_report.json` (`"passed": true`, `0` hard failures), `contact_sheet_1fps.png`, and `key_beats_grid.png` with `read_file` before delivering to the user, then clean scratch files in `_workspace/temp/`.
