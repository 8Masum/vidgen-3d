# VidGen 3D — World Tiers, Cutaways, Volumetrics & Procedural Props

Design and implementation manual for stylized PBR miniature-diorama worlds, subterranean cutaways, practical lantern pools, volumetric spotlight cones, instanced ground dressing, and crisp diegetic 3D signage.

Use alongside [`../templates/blender/world_builder.py`](../templates/blender/world_builder.py) and [`../templates/blender/asset_loader.py`](../templates/blender/asset_loader.py).
> **Engine note:** the numbers in this guide are engine-agnostic. Component and function names (e.g. `CameraDriver`, `PopCaptions`) come from the retired React/Three.js implementation; build them in Blender (`world_builder.py`, `asset_loader.py`; PBR maps from the CC0 asset library instead of procedural canvas textures).


---

## 1. World-Look Tier Decision Guide (World vs. Character Ink Split)

The single biggest visual upgrade over flat toon shorts is keeping **bold dark ink strictly on 3D characters** (`CHARACTER_LAYER = 2`, inverted-hull outline) while choosing one of three world tiers:

| Tier | When to Choose | World Ink Rule | Lighting & Material Emphasis |
|---|---|---|---|
| **Tier A: Stylized PBR Outlineless *(Default)*** | Historical engineering, miniature countryside, quarry/castle dramas, product stories | **`0 px` world ink** (`selectiveInk={false}`); all terrain, buildings, vehicles, and props on Layer `0` | Metallic specular glints (`metalness: 0.75–0.90, roughness: 0.20–0.35` on brass/steel), bump-mapped masonry/wood/limestone, glossy interior tiles, real cast shadows, optical DOF bokeh |
| **Tier B: Selective-Ink Diorama / Cutaway** | Architectural/subterranean cross-sections, aerial dogfights, diagrammatic craft cutaways | **Thin `1.5–2 px` contour ink** (`selectiveInk={true}`) applied **only** to hero vehicles, crates, cutaway rims, and smoke props placed on `SELECTIVE_INK_LAYER = 1`; leave sky, clouds, terrain, and background trees on Layer `0` (`0 px` ink) | Matte-to-satin painted textures (`roughness: 0.65–0.88`), clean rim borders around open cutaway edges, zero ink clutter on distant nature |
| **Tier C: Dark Hologram / Blueprint Room** | 3–6 s scientific/physics mechanism explainer cutaway | **`0 px` dark ink** (`mood="hologramGrid"`, `selectiveInk={false}`) | Dark navy void `#000412`, perspective cyan wireframe floor grid (`#6BD6F9`), translucent Fresnel X-ray meshes, glowing amber force vectors (`#FFC365`), strong HDR bloom |

**Layer Discipline (Never Double-Outline Characters):**
- `WORLD_PBR_LAYER = 0` — Terrain, skies, clouds, background trees, and outlineless PBR sets.
- `SELECTIVE_INK_LAYER = 1` — Hero props/vehicles/cutaway frames when `selectiveInk={true}` (assign via `mesh.layers.enable(SELECTIVE_INK_LAYER)`).
- `CHARACTER_LAYER = 2` — 3D characters that carry their own inverted-hull outlines; keep them off Layer `1` so post `<Outline>` never doubles their ink width.

---

## 2. Subterranean & Interior Cross-Section Cutaways (`CutawayBox`)

Unified single-diorama worlds let the camera crane seamlessly from surface action down into an excavated underground pocket or hollow prop interior without teleport cuts.

### Staging Rules
1. **Open `+Z` Front Cross-Section:** Face the excavated cutaway directly toward the camera (`+Z`) with solid back, floor, ceiling, and side walls framing the interior diorama cleanly (`<CutawayBox size={[8, 4.5, 4]} position={[0, -2.25, 0]} />`).
2. **High-Contrast Earth Strata:**
   - Warm ochre-gold cutaway soil (`["#FBB72F", "#D98E2B", "#8B5731"]`) gives instant graphic clarity under daytime or twilight surface shots.
   - Deeper earth tones (`["#A67B52", "#7C5230", "#4A2E1A"]`) suit muddy trenches and foundation pours.
3. **Practical Point-Light Lantern Halos:**
   - Place a warm practical point light (`#FEB67A` or `#FCE96A`, `intensity: 4.5–6.5`, `decay: 1.6`) inside the cutaway pocket via `lanternPos`.
   - Pair every point light with a small untoned emissive core sphere (`toneMapped={false}`) plus a larger additive outer halo sphere (`opacity: 0.22`) so `<Bloom>` generates a creamy lantern aura that becomes the sole focal beacon during `nightLantern` timelapses.
4. **Local Clipping Planes (Hollow Props / Buildings):**
   - When revealing the inside of a crate, cab, or cottage, enable `gl.localClippingEnabled = true` and attach a horizontal or front-facing `new THREE.Plane(new THREE.Vector3(0, 0, -1), clipZ)` to the outer shell material while leaving interior props unclipped.

---

## 3. Volumetric Spotlight Cones (`VolumetricCone`)

Use `<VolumetricCone />` for dusk watchtower searchlights, dramatic warehouse beams, or angled sunrise shafts:
- Uses an additive Fresnel shader (`edgeFade = pow(abs(dot(N, V)), softness)`) combined with smooth axial attenuation so edges dissolve organically instead of looking like solid translucent geometry.
- Pair warm searchlights (`color="#FCEBC4"`, `opacity={0.28}`) against cool plum-violet sunset ground shadows (`mood="goldenBacklit"`) or midnight cobalt skies (`mood="nightLantern"`).
- Animate the `target` `[x, y, z]` smoothly over frames to sweep the beam across terrain and characters.

---

## 4. Procedural PBR Textures & Material Rules (recipes)

Every texture generator uses a deterministic seeded PRNG (`mulberry32` + tileable 2D fBm noise, **zero `Math.random()`**) and returns `{ map, bumpMap, roughnessMap, dispose }`. Dispose textures on unmount (`useEffect` cleanup).

| Surface Type | Factory Function | Recommended Material Settings |
|---|---|---|
| **Weathered Timber / Crates / Platforms** | `createWoodPlankPbr({ seed, repeat })` | `roughness: 1.0` (driven by `roughnessMap` ~`0.72–0.92`), `metalness: 0.0`, `bumpScale: 0.04` |
| **Cracked Limestone / Canyon Cliffs** | `createLimestoneCliffPbr({ seed, repeat })` | `roughness: 1.0` (map ~`0.82–0.96`), `metalness: 0.0`, `bumpScale: 0.09` for deep crevice relief |
| **Cobblestones / Castle Masonry** | `createCobblestonePbr({ seed, repeat })` | `roughness: 1.0` (stone tops `0.62`, mortar `0.92`), `metalness: 0.05`, `bumpScale: 0.07` |
| **Mowed Rolling Meadow Grass** | `createMowedGrassPbr({ seed, repeat })` | `roughness: 1.0` (velvet matte `0.84–0.92`), `metalness: 0.0`, `bumpScale: 0.03` |
| **Glossy Checkered Interior Tiles** | `createCheckeredTilePbr({ seed, repeat })` | `roughness: 1.0` (tile faces `0.16`, grout `0.88`), `metalness: 0.08`, `bumpScale: 0.02` |
| **Painted Enamel Metal (Trains / Vehicles)** | Solid color + `MeshStandardMaterial` | `roughness: 0.28–0.38`, `metalness: 0.35–0.55` for crisp Fresnel sheen |
| **Polished Brass / Gold Trim & Bells** | Solid `#D4A644` or `#FCBE32` | `roughness: 0.20–0.28`, `metalness: 0.85–0.92` to catch HDR bloom glints |
| **Reflective Transparent Glass** | `MeshPhysicalMaterial` or `MeshStandardMaterial` | `transparent: true`, `opacity: 0.38`, `roughness: 0.08`, `metalness: 0.15` |

---

## 5. Instanced Grass, Wildflowers & Foreground DOF Framing

Flat green ground planes look synthetic. Always layer tactile botanical micro-detail using `THREE.InstancedMesh` (seeded deterministically — never `Math.random()`):
- **Grass Blade Clusters:** Instance 400–1,500 crossed low-poly tapered blade tufts across visible meadows (`receiveShadow`, color varied slightly per instance between `#438E1B` and `#64A53D`).
- **Wildflower Color Pops:** Scatter 60–180 tiny instanced red poppies (`#CA1E05`), white daisies (`#FFFFFF`), and golden buttercups (`#F5C736`) along road verges and hills.
- **Foreground Framing Props for Optical DOF:** Place 2–4 near-camera elements (poppies, grass tips, stone rubble, crate corner, snowflakes) close to the bottom frame edges on CU/MS shots (`dofBokehScale: 2.5–4.5`) so they melt into creamy foreground bokeh while the midground subject stays razor sharp. Keep wide aerial panoramas sharp (`dofBokehScale: 0`).

---

## 6. Diegetic 3D Signage, Parchment & Chalk-on-Rock

Prefer **in-world physical storytelling props** over floating text paragraphs so viewers read stakes directly inside the 3D set:
- **Wooden Signboards (`createDiegeticSignTexture`):** Render onto a beveled wooden plank mesh with high-contrast serif lettering (`#6D2726` burgundy or `#2A1F18` charcoal on weathered `#C1BEAF` cream planks). Use `emissiveMap={tex}` with `emissive="#ffffff"` and `emissiveIntensity={0.18}` (or `meshBasicMaterial` in deep shade) so signs stay crisp and legible at 9:16 mobile resolution without washing out grey-blue.
- **Chalk-on-Rock Blueprints (`createChalkBlueprintTexture`):** Apply as a transparent decal plane (`transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.95`) offset `0.02–0.04` units in front of a `createLimestoneCliffPbr` rock wall to project crisp `#FFFEF6` chalk boxes, dimensions (`4 x 2`), and numbered peg markers (`1..12`).
- **Parchment Decrees & Newspapers (`createParchmentTexture`):** Map onto a gently curved scroll mesh or folded newspaper prop with a crimson `accentWord` and optional wax seal for instant close-up legibility.
