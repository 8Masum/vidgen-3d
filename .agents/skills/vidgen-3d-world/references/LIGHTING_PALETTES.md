# VidGen 3D — Lighting Palettes, Shadow Tint Rules & Post Grade Targets

Measured reference palettes and lighting specifications distilled across the 7-reel vertical 3D benchmark (`dayPbr` through `hologramGrid` plus the conditional `flashbackGrain` override).

Use this guide alongside [`../templates/blender/moods.py`](../templates/blender/moods.py) (the 9 EEVEE lighting moods).
> **Engine note:** the numbers in this guide are engine-agnostic. Component and function names (e.g. `CameraDriver`, `PopCaptions`) come from the retired React/Three.js implementation; build them in Blender EEVEE via `templates/blender/moods.py`; three.js renderer flags below map to EEVEE soft shadows and AgX/Filmic view transforms.


---

## 1. Core Tonal & Chromatic Shadow Rules

1. **High-Contrast Dynamic Range (Never Washed-Out Flat Toon):**
   - **Day / Golden / Torch Exterior Target:** `luma p5 ≈ 0.10–0.15`, `p50 ≈ 0.33–0.48`, `p95 ≈ 0.73–0.91`.
   - **Mediterranean High-Key Limestone Target:** `p5 ≈ 0.15`, `p50 ≈ 0.60–0.66`, `p95 ≈ 0.88–0.91`.
   - **Starry Night Target:** Lifted cobalt blacks (`p5 ≈ 0.12–0.14` for moonlit fields; `p5 ≈ 0.02–0.05` for dramatic midnight cliffs), warm focal practical point lights pushing `p95 ≈ 0.80–0.89`.
   - **Winter Snow Target:** Crisp high-key (`p50 ≈ 0.62–0.66`), cool ice-blue shadows (`#7AA2F8`) preserving form clarity.
   - **Multi-Mood Arc:** Plan **4–5 distinct lighting moods per 60 s reel** to separate setup, escalation, analogy cutaway, X-ray explanation, and climax.

2. **Chromatic Cool Shadows (Zero Muddy Grey or Brown Shadows):**
   - Always pair warm key lights with saturated cool hemisphere bounce (world/sky fill) and an opposing cool fill directional light (the cool fill sun in `moods.py`).
   - **Daylight cast shadows:** Shift cerulean / slate-blue (`#183663`–`#254975` on stone, cobbles, and limestone; `#BBAFC9` cool lavender sky-fill across ivory character faces).
   - **Golden-hour / sunset shadows:** Shift deep plum-violet (`#23192A`, `#44364E`) on ground planes and cool deep teal (`#2D523F`) on foliage/enamel surfaces against warm peach-amber keys (`#FFB36B`, `#E7B365`).
   - **Torchlit courtyard shadows:** Shift rich lavender-indigo (`#484A98` / `#38396E`) opposing peach firelight (`#FFCAA6` / `#FFC691`).
   - **Winter snow shadows:** Shift crisp ice-blue (`#7AA2F8`) against snow `#B8CFFF`.

3. **Film Grain Policy:**
   - Keep film grain **OFF** (`flashbackGrain={false}`) on all standard shots (`lap_p20 ≤ 0.45`).
   - Enable `flashbackGrain={true}` **only** for deliberate memory/flashback beats (desaturates ~40% to `sat_median ≈ 0.36` and adds subtle soft-light grain at `0.22` opacity).

---

## 2. Exact Measured Hex Tables — All 9 Lighting Moods

| Mood ID (`LightingMoodId`) | Sky Gradient (Zenith → Horizon) | Key Light | Shadow / Fill Tint | World Surface Accents | Measured Tone & Bloom Notes |
|---|---|---|---|---|---|
| **`dayPbr`** | `#3A88D2` → `#B7BAD2` (haze `#8BABC4`) | `#FFF3DC` (`2.55`) | `#254975` / `#183663` (face shade `#BBAFC9`) | Lush grass `#438E1B`/`#64A53D`, cedar wood `#C49D74`, brass `#D4A644`/`#FCBE32`, crimson enamel `#89142A` | `p5 ≈ 0.11–0.15`, `p95 ≈ 0.73–0.82`; subtle brass/spark bloom (`thresh 0.92`, `int 0.28`) |
| **`dayMediterranean`** | `#0064EA` → `#619CF8` | `#FFF5DF` (`2.90`) | `#1B497C` / `#254975` | Bleached limestone `#FFECC7`, rock crack `#524422`, chalk `#FFFEF6`, crimson trim `#8A2D1B` | High-key crisp `p5 ≈ 0.15`, `p50 ≈ 0.66`, `p95 ≈ 0.90`; strong sunlight bounce (`int 0.32`) |
| **`goldenBacklit`** | `#DDAE90` → `#E7B365` / `#F8BE96` → `#FAC88D` | `#FFB36B` (`3.10`, backlit) | `#23192A` / `#44364E` (foliage shade `#2D523F`) | Sun core `#FCEDCA` → `#F5A245`, olive-gold grass `#527F16`/`#66861A`, searchlight `#FCEBC4` | Dramatic backlit silhouettes + rim separation; generous bloom (`thresh 0.84`, `int 0.58`) |
| **`nightLantern`** | `#00094E` → `#062E7B` or `#1132A6` → `#4867E9` | `#7FA6FF` (`0.92` moonlight) | `#0C2083` / `#141D3D` | Full moon `#F4FAFF`, practical lantern `#FCE96A` / `#FEB67A` / `#E8C48A`, lit rock `#8C521D` | Starry `SkyDome` (`starsOpacity 0.95`); warm practical point lights carry strong bloom (`thresh 0.72`, `int 0.78`) |
| **`torchCourtyard`** | `#151D57` → `#484A98` | `#FFCAA6` (`2.35`) | `#484A98` / `#38396E` | Torch flame `#FFC691`, warm beveled stone `#FFCAA6`, cobalt-violet cobble pools `#484A98` | High warm-vs-cool contrast; torch bloom pushes `p95 ≈ 0.89` (`thresh 0.76`, `int 0.72`) |
| **`overcastAutumn`** | `#A6A3A0` → `#C6C1BE` / `#CDC7B4` | `#F5ECE2` (`1.75`) | `#465063` / `#525866` | Burnt-orange canopy `#9E6B48`, autumn gold `#BC8B27`, wet steel `#313441`, gravel `#CCAC89` | Close valley fog (`near 16, far 72`) lets saturated orange/gold foliage and wheel sparks pop |
| **`rainDesat`** | `#78818C` → `#9EA6B0` | `#DCE4ED` (`1.35`) | `#4B5663` / `#56616E` | Muted olive roof `#676C57`, wet timber door `#73553E`, pale rain streaks `#DCE4ED` | Saturation pulled down ~58% (`sat median ≈ 0.14`); creates stark contrast against quarry/exterior acts |
| **`winterSnow`** | `#6E9EF2` → `#C9DFFF` | `#FFFDF8` (`2.35`) | `#7AA2F8` | Snow blanket `#B8CFFF`, frosty stone `#7B8FBF` / `#374759`, crisp foreground snow bokeh | Bright high-key `p50 ≈ 0.65`, restrained saturation (`-0.14`), clean ice-blue shadows |
| **`hologramGrid`** | `#000412` → `#031229` | `#6BD6F9` (`1.15`) | `#000412` | Wireframe cyan `#6BD6F9`, liquid fill `#39B9C1`, water `#50A2FF`, force arrows `#FFC365`, crack `#C76655` | Low bloom threshold (`0.45`) & high intensity (`1.15`) for glowing neon schematics on dark void |

---

## 3. Contrasting Interior Analogy Palettes (Everyday Cutaways)

When cutting to a 3–5 second everyday physics analogy, contrast both the **mood** and **surface palette** against the surrounding story act:

| Analogy Archetype | Recommended Mood | Key Hexes | Visual Purpose |
|---|---|---|---|
| **Bright Glossy Kitchen** (friction / slipping) | `dayPbr` (`disableFog`) | Teal tile `#689C98`, cream tile `#E1D0B6`, curtain `#E8B60E`, teal shirt `#00B29B` | High-key specular reflections contrast overcast exterior |
| **Moonlit Night Bedroom** (step-on-toy / sharp impact) | `nightLantern` | Window blue `#0C2083`, bedside lamp `#7B4731`, brass toy `#E5C57E`, warm wood floor `#6D492E` | Cool/warm dark match-cut from underbelly shadows |
| **Desaturated Rainy Cottage** (swelling / stuck door) | `rainDesat` | Sky `#9EA6B0`, roof `#676C57`, wet door `#73553E` | Flat low-chroma grade makes the following neon `hologramGrid` explode visually |
| **Chiaroscuro Brass Interior** (aperture / optical iris) | `torchCourtyard` | Brass rim `#FDD874`, dark cabin `#0F1107`, sunlit wood `#FCC77C` | Extreme high-contrast keyhole framing |

---

## 4. Practical Blender Setup Recipe

```python
import bpy
from moods import configure_eevee_engine, apply_lighting_mood

scene = bpy.context.scene
configure_eevee_engine(scene)
apply_lighting_mood(scene, "goldenBacklit")  # sky, warm key + cool fill, fog, Glare bloom
# World geometry (Layer 0), hero props (Layer 1), characters (Layer 2): see world_builder.py / asset_loader.py
# DOF: camera f/2.8–4.0 on CU/MS/macro, off on wide aerials (cinema_vfx.setup_camera_with_dof)
# Flashback grain / selective ink: only on deliberate beats
```

### Shadow Frustum & Renderer Rules
- EEVEE shadows on (`eevee.use_shadows = True`), view transform `AgX` (falls back to `Filmic`); `moods.py` sets both.
- Only the warm key sun casts shadows; the cool fill sun keeps `use_shadow = False` so shadow sides stay slate-blue instead of doubling.
- Keep sun `angle` small (crisp-soft edges) and tighten the camera clip range to the active diorama zone so character silhouettes and hat brims stay crisp.
- Apply a mood with the helpers in `templates/blender/moods.py` rather than hand-setting lights.
