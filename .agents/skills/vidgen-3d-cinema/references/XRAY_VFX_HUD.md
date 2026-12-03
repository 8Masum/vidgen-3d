# VidGen 3D Cinema — Holographic X-Ray, Hybrid VFX & Captions/HUD Spec

Exact shader recipes, color hex palettes, particle physics specs, and 1080×1920 overlay geometry measured across the 7-reel benchmark. 3D VFX live in `templates/blender/cinema_vfx.py` (hologram X-ray material, volumetric beams); captions and HUD live in `templates/hyperframes/index.html`.
> **Engine note:** the numbers in this guide are engine-agnostic. Component and function names (e.g. `CameraDriver`, `PopCaptions`) come from the retired React/Three.js implementation; build them in Blender (3D VFX) or the HyperFrames composite (captions, HUD, 2D sprites).


---

## 1. Holographic Cyan Fresnel X-Ray & Force Diagrams

Used during the signature physics-explanation beat (`t ≈ 38–54 s`) to expose hidden interior mechanics in 2–4 seconds (Reels 1, 3, 7).

### 1.1 Fresnel Cyan X-Ray Shader (`createXrayMaterial`)
- **Core Math:** `fresnel = pow(1.0 - abs(dot(N, V)), 2.35)` combined with animated world-space horizontal scanlines (`sin(vWorldPos.y * 28.0 - uTime * uScanSpeed * 2π)`).
- **Render State:** `transparent: true`, `depthWrite: false`, `side: THREE.DoubleSide`, `blending: THREE.AdditiveBlending`, `toneMapped: false` (feeds HDR bloom cleanly).
- **Determinism:** Drive `material.uniforms.uTime.value = frame / fps` on every frame.
- **Two Verified Palette Presets:**

| Preset | Base Body Hex | Rim / Wireframe Hex | Background Context | Reference |
|---|---|---|---|---|
| **In-World Ghost X-Ray** *(default)* | `#38788F` | `#8BF2E6` (`#7EE9E1` mid) | Applied over exterior vehicle hull (locomotive, tank) while keeping real world visible | Reels 1 & 3 |
| **Dark Blueprint Grid Room** | `#39B9C1` (rising fill) | `#6BD6F9` (cyan edges) | Pure dark navy-black `#000412` room + perspective wireframe grid (`hologramGrid` mood) | Reel 7 |

### 1.2 Emissive Highlight & Force Vectors (`createEmissiveFlowMaterial` + `ForceArrow3D`)
Pair translucent cyan X-ray hulls with solid, warm-glowing internal parts and directional force arrows so the viewer grasps the physics instantaneously:
- **Warm Gold Force Arrows (`ForceArrow3D`):** `#FFC365` (Reel 7) or `#FEF3A4` → `#E5C57E` (Reel 3), `emissiveIntensity: 2.2–2.5`, `toneMapped: false`. Supports straight (`curvature: 0`) or curved (`curvature: ±0.35`) Bézier shafts with aligned conical arrowheads and animated `progress` (`0..1`) draw-in.
- **Emissive Sand / Flow Pipes:** Warm cream-white `#F3EDD5` (`emissiveIntensity: 1.8–2.2`) tracing internal delivery paths (Reel 1).
- **Secondary Blueprint Accents (Reel 7):** Glowing cobalt water spheres `#50A2FF` and fiery rock fracture crack `#C76655`.

---

## 2. Deterministic Hybrid 3D / 2D VFX Toolkit (build in Blender or as HyperFrames 2D sprites)

Every particle emitter uses a seeded Mulberry32 PRNG (`seed` prop) and evaluates positions analytically as a pure function of `(frame, fps)` — zero frame-to-frame mutable state and zero `Math.random()`.

| Component | Visual Recipe & Measured Palette | Key Parameters | Reference |
|---|---|---|---|
| **`SparkEmitter`** | Velocity-stretched HDR emissive streaks (`#F7D6A8` core → `#F2A83B` warm amber trail, `intensity: 2.6`, `AdditiveBlending`) with ballistic gravity & tangential spray | `origin`, `direction`, `count` (`48`), `spread`, `speed`, `lifeFrames` (`14`), `seed` | Reels 1, 3, 5 |
| **`ClayPuffEmitter`** | Clustered 3D icospheres (`IcosahedronGeometry(1, 2)`) with matte clay shading (`#EDE4D4`, `roughness: 0.92`) + optional `BackSide` inverted-hull outline (`#1F1C23`, `1.09×` scale); quick elastic pop-in (`18%` life) + soft shrink-out | `origin`, `count` (`14`), `baseRadius`, `riseSpeed`, `loop`, `outlined`, `seed` | Reels 2, 4, 5 |
| **`SoundwaveRings`** | Concentric expanding 3D torus arcs (`#FFFFFF` or `#8BF2E6`, `opacity: 0.78`) radiating outward with quadratic alpha falloff | `origin`, `rotation`, `ringCount` (`4`), `intervalFrames` (`8`), `maxRadius` | Reel 4 |
| **`PixelBurstSprite`** | Procedural `32×32` Canvas2D 8-bit jagged starburst (`#F7E373` yellow core, `#F99600` orange fringe, 1px stair-stepped `#1A0A0F` outline + 6 detached 2×2 pixel rock chips) with `NearestFilter` and `generateMipmaps = false`; 2-frame overshoot pop (`0.55→1.18→1.06`) | `startFrame`, `durationFrames` (`14`), `position`, `scale`, `seed` | Reel 7 |
| **`ConfettiAndCoins`** | Dual `InstancedMesh` burst: colorful double-sided tumbling confetti strips (`#F3C636`, `#FD5B51`, `#5EBACC`, `#4CD964`, `#FFFFFF`, `#F99600`) + spinning metallic gold coins (`metalness: 0.88`, `roughness: 0.22`) with exponential air drag & sinusoidal flutter | `origin`, `count` (`64`), `mode: "both" \| "confetti" \| "coins"`, `seed` | Reel 5 |
| **`MacroGlowRing`** | Concentric inner + outer additive aqua-cyan (`#5CDEE9`) torus rings pulsing harmonically around macro focal props (e.g. swelling pegs) | `position`, `rotation`, `radius`, `color`, `pulseSpeed`, `intensity` | Reel 7 |

---

## 3. Burned-In Captions Spec (`#captions-layer` in `templates/hyperframes/index.html`)

Measured across all 7 reels and scaled cleanly for `1080×1920` (automatically resizes proportionally via `useVideoConfig().width / 1080`):

- **Safe Vertical Placement:** Centered horizontally (`left: 50%`), locked at **`y = 69.5%`** (verified safe range `68.5%–71.5%`). Keeps main 3D action (`18%–64%`) unobstructed and stays comfortably above Reels/Shorts/TikTok bottom UI chrome (`≥ 78%`).
- **Chunking Grammar:** Strictly **`1–3 words`** per chunk (hard ceiling `4` short words), single line whenever possible, natural sentence case with punctuation (`"Throw me some sand!"`, `"One slice."`, `"Perfectly ripe."`).
- **Typography:** Extra-Bold / Black geometric rounded sans-serif (`Montserrat`, `Poppins`, `Fredoka`, `Arial Black`), `fontWeight: 900`, `fontSize: 62 px` at `1080×1920` (`3.23%` frame height).
- **Stroke & Contrast:** Pure white `#FFFFFF` fill + crisp `#000000` outer stroke (`14 px` with `paintOrder: "stroke fill"` so outer thickness renders at `~7 px` without eating glyph interior) + soft drop shadow (`0 5px 12px rgba(0,0,0,0.72)`).
- **Clean Restraint:** Zero background box/pill behind captions, zero rainbow karaoke color-highlighting.
- **Animation Modes (`style` prop):**
  - `"pop"` *(default — Reels 1–5)*: Exact 3-frame overshoot settle (`f0 = 1.13×`, `f1 = 1.05×`, `f2+ = 1.00×`).
  - `"hard-cut"` *(Reels 6–7)*: Instant crisp `1.00×` word swap.
- **Toggleable:** Pass `enabled={false}` whenever a project requests clean caption-free output.

---

## 4. Dark-Glass HUD Pills, Top Mini-Map & Brand-Agnostic CTA

### 4.1 Dark-Glass Status Pills (`StatusPill`)
Used selectively for high-signal physics/state callouts (`1 TON`, `GRIP ✗`, `GRIP ✓`, `STAGE 2`) without cluttering the 3D frame:
- **Container:** `rgba(26, 34, 47, 0.92)` (`#1A222F` dark slate glass), `borderRadius: 9999` full capsule, `4.5 px` neon border + soft outer glow.
- **Semantic Tone Palette (`tone` prop):**
  - `cyan`: `#5EBACC` (neutral metric / X-ray callout)
  - `red`: `#FD5B51` (failure / no grip / warning)
  - `green`: `#4CD964` (success / verified / grip locked)
  - `gold`: `#F3C636` (active stage / milestone highlight)
- **Icons (`icon` prop):** Crisp inline vector SVGs (`"check" | "x" | "alert" | "spark"`) — never raw system emojis.
- **Timing:** 3-frame elastic pop-in (`0.72 → 1.10 → 1.03 → 1.00`) and 3-frame smooth fade-out.

### 4.2 Top Progress Mini-Map (`ProgressMiniMap`)
- **Safe Zone:** Centered top band strictly inside **`y = 6%–13%`** (`top: 6.4%`, height `~6.1%`, width `~45.4%` = `490 px` @1080w). Clears mobile status bars while staying above character heads.
- **Visual Design:** Dark-glass `#1A222F` rounded card with translucent cyan border, rolling elevation polyline in `32%` white, completed segment traced in gold `#F3C636`, numbered milestone pins, and a glowing cyan-ringed live indicator dot driven by `progress ∈ [0, 1]`.

### 4.3 Brand-Agnostic End-Card CTA (`EndCardCta`)
- **Placement:** Upper-mid frame centered at `y = 27%` (occupies `~17%–40%` vertical span directly above the final comedic payoff framing).
- **Originality Rule:** Always pass the user's own `headline`, `subline`, `pillText`, and `accentColor` (or set `enabled={false}` if no CTA was requested). Never hardcode third-party channel marks or reference watermarks.
