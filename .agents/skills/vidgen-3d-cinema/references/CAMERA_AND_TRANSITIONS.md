# VidGen 3D Cinema — Camera Grammars & Environmental Transitions

Empirical specifications distilled from the 7-reel vertical 3D benchmark (`30.00 fps`, `9:16` vertical `1080×1920`). All motion is deterministic (zero `Math.random()`).

---

## 1. The 3 Camera Grammars (`CameraGrammar`)

Choose one primary grammar per reel in the shot list and keyframe it with `keyframe_camera_move()` in `templates/blender/cinema_vfx.py`.
> **Engine note:** the numbers in this guide are engine-agnostic. Component and function names (e.g. `CameraDriver`, `PopCaptions`) come from the retired React/Three.js implementation; build them in Blender (`templates/blender/cinema_vfx.py`) for camera moves and HyperFrames (`templates/hyperframes/index.html`) for 2D transitions.


| Parameter | `glider` *(Continuous Diorama — Reels 1, 3, 4, 6)* | `whip-hybrid` *(Kinetic Valley — Reel 5)* | `fast-cut` *(Retention Hybrid — Reels 2, 7)* |
|---|---|---|---|
| **Hard Cuts / 60 s** | `1–7` (reserved for time-skips or analogy rooms) | `10–16` (concentrated in race/climax montages) | `20–26` (`4` crisp cuts in first `5.7 s` hook!) |
| **Opening Hook (0–6 s)** | Single sweeping crane/dolly reveal (`60–180 f`) | `6 s` continuous crane-in into whip-pan | `4` tight beats (`0.5–1.5 s` / `15–45 f` each) |
| **Primary Transitions** | `18–35 f` (`0.60–1.17 s`) Catmull-Rom glides + environmental wipes | `7–20 f` (`0.23–0.67 s`) motion-blurred whip-pans across one world | `7–24 f` zoom-punches, Dutch angles, sub-second climax micro-cuts (`3–6 f`) |
| **Long Choreographed Shots** | Frequent `5–10 s` (`150–300 f`) multi-beat crane/dolly arcs | `5–10 s` opening & valley panoramas | Short `1.5–4.5 s` beats, rising to `5–7 s` only on analogy explanation |
| **Default `creepSpeed`** | `0.0020` (`0.20%/f`) | `0.0025` (`0.25%/f`) | `0.0030` (`0.30%/f`) |

### Framing Cadence Rules
- Alternate shot scale every beat: **High Aerial WS → Establishing MS → Two-Shot / OTS → Punchy MCU/CU → Macro Detail**.
- Reserve low-angle tilted Dutch rolls (`rollDeg: ±4° to ±8°`) for high-effort comedy struggles or towering cliff/vehicle intimidation beats (Reel 7 rainy door, cracking cliff).
- Keep the subject centered horizontally (`x = 50%`) and framed inside **`y = 18%–64%`** so top HUD (`y = 6%–13%`) and lower-third captions (`y = 68.5%–71.5%`) stay unobstructed.

---

## 2. Mandatory Hold-Creep Discipline

Dead static holds (`≥ 12` frozen frames) immediately break miniature-diorama immersion. Across the 7 reference reels, even quiet dialogue holds maintain continuous micro-motion.

- **Rate:** **`0.15%–0.35%` per frame** (`creepSpeed: 0.0015` to `0.0035`, default `0.0022`) along the camera-to-target vector, paired with subtle perpendicular XZ parallax (`~18%` of push rate).
- **Cap:** keep cumulative creep displacement at `14%` of initial distance so long holds stay cleanly framed without clipping foreground props.
- **Trigger Conditions:** Applied automatically on `"cut"` hold spans and on stationary `"smooth"` holds (`distance(kfA.pos, kfB.pos) < 0.001`). Pass `creepSpeed: 0` only when an intentional lock-off freeze gag is desired.

---

## 3. Kinetic Whip-Pan Blur Curves (`7–20 f`)

Whip-pans stitch distant parts of a single unified 3D diorama without a jarring teleport cut (Reels 1, 2, 4, 5, 7).

- **Duration Band:** `7–20 frames` (`0.23–0.67 s` @30 fps). Short `7–12 f` whips give snappy comic energy; `14–20 f` whips bridge wider spatial distances across the set.
- **Easing Curve (`ease: "whip"`):** Symmetric quintic S-curve (`16 t^5` / `1 - (-2t+2)^5 / 2`) concentrating peak angular velocity sharply at `t = 0.5`.
- **Shutter Blur Signal (`whipVelocity`):** `evaluateCamera()` computes analytical curve derivative scaled by world travel speed and emits normalized `whipVelocity ∈ [0, 1]`. Wire `onState={({ whipVelocity, focusDist }) => ...}` from `<CameraDriver />` straight into `<VidGenPostStack />`'s directional shutter blur uniform so mid-pan frames blur authentically while start/end frames land razor-sharp.
- **Zoom-Punch (`ease: "punch"`):** Fast ease-out with subtle micro-overshoot (`c1 = 1.15`) over `7–14 f` for comic shock reactions or prop reveals.

---

## 4. 7-Frame Impact Flip-Shakes

Triggered via `shakeAt` (exact impact frame) and `shakeAmp` (default `0.26` world units) on any `CameraKeyframe`.

- **Window:** Strictly **`7 frames`** (`dt = 0..6`, `0.23 s` @30 fps).
- **Envelope:** Exponential decay × linear tail taper: `decay = 0.66^dt * (1 - dt / 7)`.
- **Flip Polarity:** Alternates horizontal/roll sign every frame (`step % 2 === 0 ? +1 : -1`) and vertical sign every 3 frames, modulated by a deterministic sin-hash of `(shakeAt, step)` — zero `Math.random()`.
- **Optical Basis:** Displaces camera `pos` along local camera `right`/`up` vectors, kicks `lookAt` by `42%` of the displacement, and adds a decaying Z-axis roll snap (`≤ 0.085 rad ≈ 4.9°`).
- **Recommended Amplitudes:**
  - Light thud / lever clunk / door rattle: `shakeAmp: 0.14–0.20`
  - Heavy vehicle crash / wheel-spin shudder: `shakeAmp: 0.24–0.34`
  - Climax boulder smash / comic explosion: `shakeAmp: 0.38–0.55`

---

## 5. Optical DOF Focus Tracking

- **Automatic Focus Distance:** `evaluateCamera()` returns `focusDist = distance(pos, lookAt)` every frame (clamped `≥ 0.1`). Pass `focusDist` from `CameraDriver`'s `onState` callback into thin-lens Depth-of-Field (`vidgen-3d-world`).
- **When to Use Shallow DOF (CU / MS / Macro):**
  - Frame a near foreground element (`0.35–0.55 × focusDist`) such as poppies, gravel rubble, wooden crates, or neighboring pegs to produce creamy foreground bokeh (Reels 1, 5, 6, 7).
  - Keep background villages/cliffs softly melted while the hero character or macro prop stays razor sharp.
- **When to Keep Wide Sharp:** On high-angle aerial establishing panoramas (`fov: 45–52`, long `focusDist`), dial DOF aperture down so the entire valley diorama reads cleanly front-to-back.

---

## 6. All 6 Environmental & Signature Transitions

Replace generic cross-dissolves with physical, world-motivated transitions built as Blender camera moves (`templates/blender/cinema_vfx.py`) or HyperFrames 2D transitions (`templates/hyperframes/index.html`).

| # | Transition | Reference Proof | Timing (`@30 fps`) | Implementation | Best Use Case |
|---|---|---|---|---|---|
| **1** | **Volumetric Fog / Steam Wipe** | Reel 1 (`20.1s`, `24.2s`, `28.3s`, `35.2s`) | `12–20 f` (default `16 f`) | `<FogWipeOverlay />` | Season shifts, hill-to-hill progression, steam-locomotive beats. Place underlying hard cut exactly at `startFrame + durationFrames / 2`. |
| **2** | **Sun-Glare Whiteout** | Reel 2 (`7.0s`, `52–54.5s`) | `14–22 f` (default `18 f`) | `<SunGlareWhiteout />` | Skyward pans, blinding solar reveal, outdoor triumph transitions. Place underlying cut at midpoint (`progress = 0.5`). |
| **3** | **Binocular / Mechanical Iris Mask** | Reel 3 (`18.0s` bino), Reel 2 (`47–51.5s` iris) | Bino: `24–45 f`; Iris close: `18–30 f` | `<BinocularApertureMask mode="binocular" \| "iris" />` | Spying/scouting POV cuts (`binocular`) or optical/pupil physics demonstrations (`iris`). |
| **4** | **Dark Underbelly / Eye-Zoom Match-Cut** | Reel 3 (`43s→44s` tank belly → dark floor), Reel 2 (`46s→47s` eye zoom → dark cabin) | `12–20 f` camera dive into dark occlusion + `"cut"` | `cameraRig.ts` blocking | Entering contrasting everyday analogy rooms without visual whiplash. Match luminance (`luma < 0.08`) and prop screen position across the cut frame. |
| **5** | **4-Frame Crisp White Flash** | Reel 3 (`48.33s` toy jack → steel hedgehog) | `4–6 f` (default `4 f`) | `<WhiteFlashOverlay />` | High-energy return from an everyday analogy directly onto the matching real-world mechanism at identical screen framing. |
| **6** | **Day/Night Timelapse Strobe** | Reel 4 (`38.5–41.3s`, `7` pulses) | `16 f` (`0.53 s`) per cycle × `5–8` cycles | `<TimelapseStrobe />` | Compressing days/weeks of construction, digging, or waiting inside a single continuous set while updating diegetic day counters. |
