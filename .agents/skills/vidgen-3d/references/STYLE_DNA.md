# VidGen 3D — Unified Visual & Craft DNA

Empirical style specification synthesized from forensic pixel, motion, and audio measurement across 7 benchmark 9:16 vertical 3D animated reels (`53.3–66.7 s`, `30.00 fps`).

---

## 1. The Core Visual Formula (8 Invariants)

1. **Outlineless PBR World + Outlined 3D Characters:**
   - **Default World Tier (`outlineless-pbr`):** `0 px` world ink outlines. Rich stylized PBR (`MeshStandardMaterial`) with specular brass/steel glints, normal-mapped limestone/wood/cobbles, transparent reflective glass, instanced grass blades & wildflowers, and real directional cast shadows.
   - **Selective-Ink World Tier (`selective-ink`):** Thin `1.5–2 px` (@720p; `2.2–3 px` @1080p) contour ink ONLY on hero vehicles, props, and cutaway cross-section borders. Sky, clouds, terrain, and foliage stay `0 px` unlined.
   - **Character Ink (Always On):** Bold uniform dark charcoal/espresso-plum inverted-hull outlines (`#1A0A0F`–`#281608`, `~3.5–8 px` @720p = `~5–11 px` @1080p depending on framing) strictly on characters and comic gauges.
2. **3D-Integrated Characters (Not Flat Unlit Billboards):**
   - Spherical/oval 3D heads (`h/w ≈ 0.90–0.95`) + capsule/pear/beveled 3D torsos (`2.9–3.7` head-heights total), wearing true 3D hats that cast shadows onto foreheads, turning 360° (showing back views), occluding naturally inside cockpits/windows, and casting real character-shaped ground shadows.
   - Crisp high-DPI 2D Canvas2D face decals layered cleanly onto the lit 3D head mesh so spherical shading and cast shadows remain visible across the face.
3. **High-Contrast Lighting & Saturated Cool Shadows:**
   - **Tonal Targets:** Daytime `luma p5 ≈ 0.10–0.15`, `p50 ≈ 0.33–0.48` (Mediterranean limestone up to `0.66`), `p95 ≈ 0.73–0.91`. Never crush shadows to muddy black and never wash them out above `p5 = 0.22`.
   - **Shadow Chroma Rule:** Shadows carry deliberate cool hue — cerulean/slate blue (`#183663`–`#254975`) in daylight, lavender sky-fill (`#BBAFC9` / `#E3DAE8`) on white character faces, and deep violet-indigo (`#23192A`, `#44364E`, `#484A98`) in golden-hour and torchlit courtyards.
   - **Multi-Mood Arcs:** Cycle 3–5 distinct lighting moods across a 60 s reel to mark act transitions visually (day → golden hour → night lantern → overcast analogy → hologram blueprint).
4. **Unified Single-Diorama Worlds + Kinetic Camera:**
   - Build locations inside one spatially connected 3D world so camera glides (`18–35 f`), kinetic whip-pans (`7–20 f` with shutter blur), and continuous 6–10 s crane reveals connect beats seamlessly.
   - Zero dead static holds: apply continuous creeping push-in (`0.15–0.35%/f`, up to `0.6%/f` on punch words).
   - Apply shallow optical DOF bokeh on close-ups, medium hero shots, and macros; keep wide aerials sharp. Keep film grain **OFF** on normal shots and enable it strictly for flashback beats.
5. **Visual-First Physics & Logic Explainers:**
   - Combine a starkly contrasting **Everyday Analogy Cutaway** (kitchen floor, rainy doorway, moonlit bedroom, smartphone camera UI) with a **Holographic Cyan Fresnel X-Ray (`#38788F` → `#8BF2E6`) + Emissive Gold Force Diagram (`#FEF3A4` / `#FFC365`)** and **Diegetic 3D World Signage / Chalk** (`FREE POTATOES`, `10 STATIONS`, `KING'S BLOCK`, `1..12`).
6. **Environmental Transitions & Hybrid VFX:**
   - Replace generic cross-dissolves with volumetric fog wipes, sun-glare whiteouts, binocular/aperture iris masks, dark underbelly match-cuts, 4-frame white flashes, and day/night timelapse strobes.
   - Layer physical 3D VFX (blooming tangential sparks, 3D clay dust puffs, volumetric steam/spotlights, expanding soundwave arcs, 3D confetti/coins) with optional mixed-media comic VFX (retro 8-bit stair-stepped pixel-art bursts `#F7E373`/`#F99600`).
7. **Clean Lower-Third Pop Captions & Optional Dark-Glass HUD:**
   - Centered at `y = 68.5%–71.5%` (safely above Reels/Shorts bottom UI at `y > 78%`), 1–3 words per chunk, sentence case with punctuation, Extra-Bold rounded geometric sans (`~60–63 px` @1080×1920), `#FFFFFF` fill + crisp `#000000` outer stroke (`~7–9 px` @1080w) + soft drop shadow, 3-frame overshoot settle (`1.13 → 1.05 → 1.00`) or crisp hard-cut swap. Zero background boxes or karaoke color fills.
   - Optional dark-glass status pills (`#1A222F` + neon border `#5EBACC` / `#FD5B51` / `#4CD964` / `#F3C636`) and top-center progress mini-map (`y = 6%–13%`).
8. **Loud, Punchy Narrative Audio:**
   - Energetic conversational wry narration (`3.1–3.6 words/s`), multi-act adaptive underscore with `0.3 s` pre-punchline drop, dense frame-locked Foley (`2–3 hits/s`), broadcast-mastered to `-14.0 LUFS` (`LRA ≤ 2.5 LU`) or hot mobile `-11.0 LUFS` (`LRA ≤ 3.5 LU`).

---

## 2. Measured Cross-Reel Color & Luminance Reference

| Mood / Element | Measured Hex Stops | Usage & Luma Target |
|---|---|---|
| **Day PBR Sky (Zenith → Horizon)** | `#3A88D2` → `#B7BAD2` (or `#0D81FB` → `#138BFF`) | Crisp cerulean sky with atmospheric aerial haze `#8BABC4`; median luma `0.33–0.45` |
| **Mediterranean Day & Blue Shadows** | Sandstone `#FFECC7`, Shadow `#254975` / `#1B497C` | High-key warm stone (`p50 ≈ 0.66`) contrasted against deep cobalt cast shadows |
| **Golden-Hour Backlit Climax** | Sky `#DDAE90` → `#E7B365`, Key `#FFB36B`, Shadow `#23192A` / `#44364E` | Warm peach-amber sunlight paired with cool plum-violet shadows |
| **Starry Night + Practical Lantern** | Sky `#00094E` → `#062E7B`, Lantern `#FCE96A` / `#FEB67A` | Deep cobalt night (`p50 ≈ 0.12–0.27`, lifted blues) with warm blooming point lights |
| **Torchlit Lavender Courtyard** | Flame `#FFC691`, Lit Wall `#FFCAA6`, Cobble Shade `#484A98` | Warm peach firelight vs. rich lavender-indigo masonry shadows |
| **Overcast Rain Analogy** | Sky `#9EA6B0`, Roof `#676C57`, Door `#73553E` | Desaturated cool overcast (`sat p50 ≈ 0.14`, ~2.5× lower than exterior) |
| **Winter Snow** | Snow Lit `#B8CFFF`, Ice Shadow `#7AA2F8`, Stone `#7B8FBF` | High-key crisp winter light (`p50 ≈ 0.65`) with saturated ice-blue shadows |
| **Holographic X-Ray Blueprint** | Grid BG `#000412`, Cyan `#38788F` → `#6BD6F9` → `#8BF2E6`, Gold `#FFC365` / `#FEF3A4` | High-contrast additive Fresnel cyan geometry + glowing amber force vectors + `#C76655` fracture accents |
| **Character Skins & Ink** | Ivory `#FFF8F3` (shade `#BBAFC9`/`#E3DAE8`); Peach `#FDBD7F` → `#D9894D` (blush `#FB9A64`); Ink `#1A0A0F`–`#211A1F` | Cool lavender sky-fill on ivory heads; warm coral cheek blush on peach rigs |
| **HUD Pills & Pixel VFX** | Glass `#1A222F`, Cyan `#5EBACC`, Red `#FD5B51`, Gold `#F3C636`; Pixel Burst `#F7E373` / `#F99600` | High-legibility semantic UI borders and comic impact bursts |

---

## 3. Variation Matrix (Configurable Presets)

| Axis | Option 1 | Option 2 | Option 3 |
|---|---|---|---|
| **World Look** | `outlineless-pbr` *(default — crisp PBR + DOF)* | `selective-ink` *(thin hero-prop/cutaway ink, unlined BG)* | `hologram-grid` *(dark blueprint room)* |
| **Character Rig** | `peach-tube` *(warm gradient, blush, ears, sclera, tube limbs)* | `ivory-stick` *(classic white sphere, lavender shade, stick limbs)* | `silhouette-capable` *(full 360° back view + backlight)* |
| **Camera Grammar** | `whip-hybrid` *(diorama + 7–20 f whip-pans + montage)* | `glider` *(1–7 cuts, long 5–10 s continuous glides)* | `fast-cut` *(20+ cuts, 4 cuts in 0–6 s hook, impact micro-cuts)* |
| **Captions & HUD** | `pop-captions` *(3-frame overshoot @ `y=69.5%`)* | `pop-captions + dark-glass-hud` *(status pills + mini-map)* | `clean` *(no captions/HUD when requested)* |

---

## 4. Delta vs. Legacy Flat-Billboard 2D-in-3D Style

| Area | Legacy Flat-Billboard Style | **VidGen 3D** |
|---|---|---|
| **World Ink** | Heavy `3–5 px` full-screen `#030303` world ink | `0 px` outlineless stylized PBR by default (optional `1.5–2 px` selective prop ink) |
| **Contrast & Shadows** | Flat 2-tone toon (`p5 ≈ 0.23, p50 ≈ 0.57`) | Stylized PBR metal/roughness/normal maps + saturated cool shadows (`p5 ≈ 0.10–0.15, p95 ≈ 0.73–0.91`) |
| **Characters** | Flat unlit Canvas2D billboards (`NOINK`), ground blob only | 3D-shaded inverted-hull outlined rigs, 3D hats casting forehead shadows, 360° back views, real cast shadows |
| **Lighting Moods** | 2 static presets (`day`, `golden`) | 9 measured lighting moods + practical point lights + volumetric cones + flashback grain toggle |
| **Explanations & VFX** | Single 3D scene + basic 2D cards | Everyday analogy cutaways + Holographic Cyan X-Ray shader + gold force arrows + blooming sparks + 8-bit pixel bursts |
| **Camera & Transitions** | Cuts + glides + crossfades | 3 camera grammars + whip-blur + fog wipe + sun whiteout + binocular/iris mask + dark match-cut + timelapse strobe |
| **Captions & Audio** | Captions banned; monotone steady voice | Toggleable 1–3 word pop captions + Dark-Glass HUD; expressive wry VO + `-14 LUFS` / `-11 LUFS` master |

---

## 5. Look-Dev Benchmarks & Optional Local Reference Frames

- **Included 100% CC0 Look-Dev Benchmark:** Inspect [`docs/assets/eevee-lookdev-preview.png`](../../../../docs/assets/eevee-lookdev-preview.png) with `read_file` to verify 3-layer PBR depth, Poly Haven HDRI lighting, Solidify-outlined 3D characters, hat brow shadows, and optical DOF out of the box.
- **Optional Local Reference Folder (`references/frames/`):** For custom look-dev calibration, you may drop your own still frames into `.agents/skills/vidgen-3d/references/frames/` (intentionally gitignored so the repository stays 100% original and lightweight). Target craft checks across key shot types:

| Reference Archetype | Benchmark Craft Demonstrated |
|---|---|
| `01-pbr-xray-hud-pill` | Outlineless metallic PBR hero prop + Holographic Cyan Fresnel X-Ray dome + Dark-Glass status pill + pop caption |
| `02-sparks-motionblur-minimap` | Spinning wheel radial blur + blooming tangential sparks + textured ballast + status pill + top 3-hill mini-map HUD |
| `03-selective-ink-clouds` | Selective thin hero-prop contour ink (`1.5–2 px`) on vehicle against completely unlined warm-cream/lavender puffy clouds |
| `04-3d-ivory-characters-pbr` | 3D-shaded ivory pear/egg crew with 3D hats casting forehead shadows, blush/monocle decals, and real shadows on PBR prop |
| `05-cutaway-lantern-soundwave` | Subterranean earth cross-section cutaway + warm practical tunnel lantern bloom + concentric 3D white soundwave arcs |
| `06-sunset-volumetric-backview` | Rose-peach sunset + deep violet shadows + volumetric spotlight cone + 360° turned back-view character + panicked iris expression |
| `07-golden-pbr-beveled-hero` | Golden-hour PBR brass speculars + shallow optical DOF bokeh + beveled bold-outlined 2.5D/3D hero with 3D boater hat |
| `08-torch-lavender-courtyard` | Warm peach torchlight bloom vs. rich lavender-indigo cobblestone cast shadows (`#484A98`) + ivory stick-limb ensemble |
| `09-peach-tube-rig-chalk` | Upgraded peach-gradient character (blush, ears, sclera eyes, outlined colored tube limbs & shoes) + chalk blueprint on cracked limestone |
| `10-hologram-xray-blueprint` | Full-screen dark navy wireframe hologram grid (`#000412`) + glowing cyan wireframe (`#6BD6F9`) + blue water drops + amber force arrows (`#FFC365`) |
