# VidGen 3D — Character Rig, Proportions, Expressions & Acting Reference

Load this reference when tuning proportions, choosing skin/ink palettes, configuring any of the 18 facial expressions or 10 3D hats, or authoring frame-accurate acting curves as Blender Bezier keyframes (`templates/blender/character_builder.py`, face decals from `templates/blender/face_decals.py`).

---

## 1. Proportion Specifications (`2.9–3.7 HH`)

Both rig tiers anchor feet cleanly at local `y = 0` and derive every bone length from standing height `H` divided by the tier's head-height ratio (`HH`). Heads are slightly oblate spheres (`h/w = 0.90–0.95`, template default `0.93`) for friendly cartoon appeal.

| Dimension | Ivory Stick-Limb (`"ivory-stick"`) | Peach Tube-Limb (`"peach-tube"`) | Notes |
|---|---|---|---|
| **Standing Height (HH)** | **`3.2–3.7 HH`** (default `3.35 HH`) | **`2.9–3.2 HH`** (default `3.05 HH`) | Measured from feet to crown base (excluding tall hats) |
| **Head Aspect (`h / w`)** | `0.90–0.95` (`scale [1.0, 0.93, 0.95]`) | `0.90–0.95` (`scale [1.0, 0.93, 0.95]`) | Oblate 3D sphere; Peach adds 3D side ears at `±0.96 R` |
| **Torso Height** | `1.05–1.12 HH` (default `1.08 HH`) | `0.98–1.05 HH` (default `1.02 HH`) | Supports `"capsule"`, `"pear"`, or `"beveled"` geometry |
| **Torso Width Radius** | `0.65–0.72 × headR` | `0.74–0.82 × headR` | Wider shoulders/pelvis band on Peach tier |
| **Leg Length (Hip → Ground)** | `1.20–1.32 HH` (default `1.26 HH`) | `1.08–1.18 HH` (default `1.12 HH`) | 2-segment thigh + shin with reactive knee flexion |
| **Arm Segment Length** | `0.44 HH` upper + `0.42 HH` forearm | `0.44 HH` upper + `0.42 HH` forearm | 2-segment shoulder → elbow → `handLMount`/`handRMount` |
| **Limb Radius** | `0.05–0.065 × headR` (thin dark sticks) | `0.16–0.19 × headR` (colored outlined tubes) | Ivory sticks require no hull shell; Peach tubes carry full outlines |
| **Hands & Footwear** | Small dot hands (`0.11 R`), flat oval feet | Round peach mittens (`0.21 R`), chunky shoes | Both cast grounded shadows (`castShadow = true`) |

---

## 2. Outline Thickness Scaling (`@720p` / `@1080p`)

Characters use **inverted-hull `THREE.BackSide` shells** with averaged smooth vertex normals (preventing seam splits on hard edges such as top hats, visors, and beveled vests). Keep world geometry outlineless (`0 px`) or ultra-thin (`1.5–2 px` selective hero tier) so bold character outlines lock figure-ground separation.

| Shot Distance | Ivory Stick-Limb `@720p` | Ivory Stick-Limb `@1080p` | Peach Tube-Limb `@720p` | Peach Tube-Limb `@1080p` | `outlineThickness` Ratio (`× headR`) |
|---|---|---|---|---|---|
| **Hero Close-Up (CU / MCU)** | `6–8 px` | `9–12 px` | `4–5 px` | `6–7.5 px` | `0.048–0.060` (Ivory) / `0.038–0.048` (Peach) |
| **Medium Shot (MS)** | `3.5–5 px` | `5–7.5 px` | `2.5–3.5 px` | `4–5.5 px` | `0.055` default (Ivory) / `0.044` default (Peach) |
| **Wide / Aerial (WS)** | `2–3 px` | `3–4.5 px` | `1.5–2.5 px` | `2.5–3.5 px` | Bump `+0.012` on extreme wide shots if silhouettes thin |

- **Render Layer Discipline:** Every rig node enables layer `0` (standard rendering + shadow maps) AND `CHARACTER_LAYER = 2` so selective post-process ink passes on layer `1` never double-outline characters.

---

## 3. Exact Measured Color Palettes (Ivory vs. Peach)

Never shade character heads with flat unlit white or muddy grey shadows. Combine warm skin albedos with cool lavender/blue sky hemisphere fills so spherical shading wraps naturally across the cheek and beneath hat brims.

### A. Classic Ivory Stick-Limb Palette
| Role | Hex | Usage |
|---|---|---|
| **Warm Ivory Skin (Default)** | `#F7F1EB` / `#FFF8F3` | Balanced daylight & courtyard ivory head sphere |
| **Warm Depot / Golden Ivory** | `#F3E5DD` / `#FCECB9` | Warm golden-hour or sunlit sand environments |
| **Crisp Cool-White Ivory** | `#F5F5F5` / `#FCF4ED` | High-contrast overcast or meadow daylight |
| **Cool Lavender Shadow Fill** | `#BBAFC9` / `#E3DAE8` / `#CFC4D5` | Sky-fill shadow tint on shaded cheek & under hat brims |
| **Character Outline Ink** | `#1D1214` / `#1D211D` / `#211A1F` | Deep plum-charcoal or espresso-black inverted hull |
| **Warm Umber Ink (Golden/Sunset)** | `#281608` / `#1D0F0A` | Warm backlit sunset or pilot leather palettes |
| **Optional Ivory Blush** | `#F5A6A0` (`42%` alpha) | Subtle comedic warmth when `blush: true` |

### B. Expressive Peach Tube-Limb Palette
| Role | Hex | Usage |
|---|---|---|
| **Peach Skin Gradient Top (Lit)** | `#FDBD7F` | Crown, forehead, and upper cheek highlight |
| **Peach Skin Gradient Mid** | `#F2A86C` | Mid-face & 3D side ears |
| **Peach Skin Gradient Lower** | `#D9894D` | Warm apricot jaw & lower-sphere shade |
| **Coral Cheek Blush** | `#FB9A64` (`65%` alpha) | Default oval cheek blush on `"peach-tube"` |
| **Character Outline Ink** | `#1A0A0F` | Razor-crisp uniform espresso-plum ink |
| **Mitten Hands / Shoes** | `#FDBD7F` / `#4A2C1A` | Outlined peach mittens + warm leather-brown shoes |
| **Anger Flush Overlay** | `#E02626` (`0–52%` radial) | Blended onto decal + `headMaterial.color` via `angerFlush` |
| **Sweat Bead / Iris Blue** | `#6BD6F9` / `#3B8CE8` | Comic strain bead & wide panicked irises |

---

## 4. Complete 18-Expression Face Decal Catalog (`ExpressionId`)

`renderFaceDecalTexture(expression, options)` draws crisp `512×512` vector features onto a **transparent canvas** so 3D sphere shading and 3D hat forehead shadows show cleanly underneath. `"peach-tube"` uses white sclera + dark pupils on open-eye states; `"ivory-stick"` uses crisp ink dot eyes (and switches to white sclera on `shocked` and `panicked-iris`).

| # | `ExpressionId` | Eyes & Brows | Mouth | Signature Story Beat |
|---|---|---|---|---|
| 1 | `"neutral"` | Relaxed open dots/sclera; gentle arched brows | Soft slight smile curve | Calm setup, listening, steady walking |
| 2 | `"smug"` | Half-lidded side glance; asymmetric confident brow | One-sided upward smirk | Rival boasting, clever scheme reveal |
| 3 | `"grin"` | Wide lively eyes; lifted arches | Curved wide white teeth grid | Confident acceleration, triumphant taunt |
| 4 | `"laughing"` | Joyful upward closed arcs (`^ ^`) | Wide open mouth + upper teeth + tongue | Mocking rival howling at hero's plan |
| 5 | `"deadpan"` | Flat heavy horizontal lids + flat brows | Straight horizontal line | Dry ironic punchline, unbothered hero |
| 6 | `"shocked"` | Huge white sclera + pinpoint pupils; high brows | Tall dark open `"O"` mouth | Sudden realization, trap snapping shut |
| 7 | `"panicked-iris"` | Oversized sclera + vivid `#3B8CE8` blue irises | Wide trembling teeth-rimmed horror mouth | Out-of-control skid, caught red-handed |
| 8 | `"angry-teeth"` | Intense eyes; steep V-angled brows | Clenched rectangular white teeth grid | Furious rival flooring throttle or raging |
| 9 | `"annoyed"` | Heavy half-lids; tilted flat brows | Slight crooked grimace | Impatient waiting, mildly irritated beat |
| 10 | `"sleepy"` | Downward closed crescent lids (`u u`); soft brows | Small relaxed open snore oval | Hammock nap, snoring guards on duty |
| 11 | `"happy-arcs"` | Closed smiling arcs (`^ ^`); bright brows | Cheerful open U-smile curve | Joyful victory, relief, friendly wave |
| 12 | `"skeptical"` | One narrowed lid + one wide eye; raised right brow | Tilted doubting line | Questioning absurd claim or dubious gadget |
| 13 | `"determined"` | Slight focused top lid; firm inward brow angle | Set resolute downward arc | Pulling lever, marching into climax |
| 14 | `"cringing"` | Tight comic `> <` squeeze eyes; furrowed brows | Gritted narrow teeth rectangle | Stubbing toe, bracing for impact/crash |
| 15 | `"holding-nose"` | Tightly squinted disgusted arcs | Disgusted frown + pinched-nose mark | Smelly/gross gag, dismissing "worthless" item |
| 16 | `"yelling"` | Wide intense eyes; sharp steep V-brows | Huge open shouting box + teeth + tongue | Barking orders, screaming across distance |
| 17 | `"sad"` | Slightly lowered gaze; inner-raised pity brows | Deep downturned frown arc | Defeated slump, starving villager beat |
| 18 | `"blinking"` | Full curved closed lids (`blinkAmount = 1`) | Neutral soft line | Natural 3–4 f blink every 2.5–4 s |

### Modular `FaceFeatureOptions` Overlays
Combine any expression with: `blush`, `freckles`, `mustache` (handlebar), `goatee`, `monocle` (gold rim + chain), `goggles` (leather strap + blue lenses), `glasses` (round spectacles), `sweatDrop` (cyan temple bead), `sootSmudge` (workshop/coal smudges), `angerFlush` (`0..1`), and `blinkAmount` (`0..1` smooth lid closure over any expression).

---

## 5. 3D Hat Presets (`HatType`) & Forehead Shadows

Every hat mounts to `rig.hatMount` inside `headPivot` with `castShadow = true` and `receiveShadow = true`, casting a real shadow across the upper head sphere and face decal while rotating in full 360°.

| `HatType` | 3D Construction | Silhouette Role | Forehead Shadow Behavior |
|---|---|---|---|
| `"none"` | Bare oblate sphere | Everyday civilian, swimmer, sleeper | Unobstructed top-down sphere gradient |
| `"cap"` | Dome + pitched forward visor (`+Z`) | Train engineer, worker, modern hero | Crisp forward visor shadow over brows |
| `"helmet"` | Dome + wide flared kettle brim | Guard, soldier, medieval captain | Deep full-wrap brow shadow |
| `"crown"` | Flared gold band + 5 cones + crimson jewels | Monarch, boss, VIP | Subtle rim shadow + unmistakable silhouette |
| `"boater"` | Flat wide circular brim + ribbon band | Entrepreneur, railway/business owner | Crisp horizontal brim shadow on forehead |
| `"tophat"` | Wide brim + tall flared cylinder + gold band | Wealthy rival, Victorian antagonist | Tall silhouette + dramatic brim shadow |
| `"straw"` | Wide sloped conical brim + rounded dome | Farmer, villager, traveler | Wide sun-shielding shade across upper face |
| `"aviator"` | Snug leather dome + ear flaps + 3D brow goggles | Pilot, mechanic, explorer | Shadow under dual 3D goggle rims |
| `"hardHat"` | Safety dome + central ridge crest + front lip | Builder, engineer, quarry foreman | Clean front lip shadow |
| `"beanie"` | Knit dome + torus cuff + top pom-pom | Casual traveler, winter character | Soft rolled-cuff brow shadow |

---

## 6. Procedural Acting Curve Recipes (Frame-Driven)

> **Engine note:** the numbers in this guide are engine-agnostic. Component and function names (e.g. `CameraDriver`, `PopCaptions`) come from the retired React/Three.js implementation; build them in Blender: bake each curve to keyframes at 30 fps (the TypeScript snippets below show the math).

Keep all character motion 100% deterministic functions of `frame` and `fps` (`30 fps`). **Lead every expression swap and anticipation gesture by `0–3 frames` (`frameWithActingLead(wordStartFrame, 2)`)** so the face registers just before the spoken punchline hits.

### 1. Walk Cycle & Vertical Bob
```ts
const speedRadPerSec = 9.5; // brisk cartoon stride (~1.5 steps/s)
const walkPhase = (frame / fps) * speedRadPerSec;
// poseCharacter automatically drives opposing arm/leg swings, knee flexion, and |sin| bob
const pose: CharacterPose = { position: [x, 0, z], bodyYaw: yaw, walkPhase, expression: "determined" };
```

### 2. Squash-and-Stretch Leap (`computeLeapCurve`)
```ts
const u = Math.max(0, Math.min(1, (frame - jumpStart) / 18)); // 18f (0.6s) snappy leap
const { yOffset, squashY } = computeLeapCurve(u, 0.85);
const pose: CharacterPose = {
  position: [x, groundY + yOffset, z],
  squashY,
  armLAngle: u > 0.16 && u < 0.84 ? -2.2 : 0.2,
  armRAngle: u > 0.16 && u < 0.84 ? -2.2 : 0.2,
  expression: u < 0.16 ? "determined" : "cringing",
};
```

### 3. Pre-Word Shock / Recoil Snap (`2 f` Lead)
```ts
const hitF = frameWithActingLead(shockWordFrame, 2);
const dt = frame - hitF;
const recoil = dt >= 0 && dt < 10 ? Math.exp(-dt * 0.35) * Math.sin(dt * 0.9) : 0;
const pose: CharacterPose = {
  position: [x, 0, z],
  squashY: 1 + recoil * 0.16,
  headPitch: -recoil * 0.28,
  leanZ: recoil * 0.14,
  armLAngle: dt >= 0 ? -1.8 : 0,
  armRAngle: dt >= 0 ? -1.8 : 0,
  expression: dt >= 0 ? "panicked-iris" : "neutral",
  sweatDrop: dt >= 0,
};
```

### 4. Hammering / Tool Swing (Anticipate → Snap → Impact)
```ts
const cycle = ((frame - startF) % 18) / 18; // 18f rhythmic mallet/pickaxe beat
const armRAngle =
  cycle < 0.45
    ? -0.4 - (cycle / 0.45) * 2.1 // slow wind-up overhead
    : cycle < 0.62
      ? -2.5 + ((cycle - 0.45) / 0.17) * 3.1 // fast 3-frame downward strike
      : 0.6 - ((cycle - 0.62) / 0.38) * 1.0; // elastic rebound
const impactSquash = cycle >= 0.6 && cycle < 0.72 ? 0.9 : 1.0;
```

### 5. Anger Flush Ramp
```ts
const flush = Math.max(0, Math.min(1, (frame - rageStart) / 15)); // 0.5s ramp to bright red
const tremble = flush > 0.5 ? Math.sin(frame * 2.4) * 0.04 * flush : 0;
const pose: CharacterPose = {
  position: [x, 0, z],
  leanZ: tremble,
  squashY: 1 - flush * 0.08,
  angerFlush: flush,
  expression: flush > 0.35 ? "angry-teeth" : "annoyed",
};
```

### 6. True 360° Body & Head Turn (Back-View & Look-Over-Shoulder)
```ts
// Smooth smootherstep turn from facing away (Math.PI) to facing camera (0)
const t = Math.max(0, Math.min(1, (frame - turnStart) / 14));
const s = t * t * t * (t * (t * 6 - 15) + 10);
const bodyYaw = Math.PI * (1 - s); // 180 deg back-view -> 0 deg front
const headYaw = t < 0.5 ? -0.45 * (t * 2) : -0.45 * (1 - (t - 0.5) * 2); // head leads body turn!
```

### 7. Snoring / Idle Breathing Loop
```ts
const breath = Math.sin((frame / fps) * Math.PI * 1.1); // ~1.8s slow inhale/exhale
const snorePop = Math.max(0, breath);
const pose: CharacterPose = {
  position: [x, 0, z],
  squashY: 1 + snorePop * 0.07,
  headPitch: -0.18 - snorePop * 0.14,
  expression: "sleepy",
};
```
