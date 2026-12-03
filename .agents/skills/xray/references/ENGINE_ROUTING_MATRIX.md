# X-Ray — Engine Routing & Fidelity Matrix

Not every video style should be rendered in Blender 3D. X-Ray classifies the extracted medium first and routes to the engine stack that produces the **highest fidelity at the lowest render cost**—while being 100% transparent with beginners when external footage or AI plates are needed.

| Detected Medium | Primary Engine Route | Fidelity | Exact VidGen Toolchain Used | Notes for Beginners |
|---|---|---|---|---|
| **`stylized-3d-pbr`** | `blender-eevee-hyperframes` | **95–100% Native** | Blender 4.5 EEVEE (`moods_generated.py` + CC0 `.glb`/HDRI/PBR + Solidify rigs) → HyperFrames composite (`overlay_theme.ts`) → `audio_engine.py` → `qa_audit.py` | Sweet spot of VidGen 3D. Full 3-layer depth, real shadows, optical DOF, and instant 2D caption/HUD iteration. |
| **`toon-3d`** | `blender-eevee-hyperframes` | **90–95% Native** | Blender 4.5 EEVEE (`ShaderNodeShaderToRGB` + `ColorRamp` cel bands + Solidify/Freestyle ink + `moods_generated.py`) → HyperFrames → Audio/QA | Set `view_transform = "Standard"` (or low-rolloff AgX) when matching crisp flat cel hues; step keyframes to `12–15 fps` if `effective_fps` indicates "on twos." |
| **`isometric-2.5d`** | `blender-eevee-hyperframes` (ortho camera) or `hyperframes-2d` | **90–95% Native** | Orthographic Blender camera (`type="ORTHO"`) for true 3D isometric lighting, OR HyperFrames CSS/SVG 3D transforms for vector-clean isometric cards | Choose Blender Ortho if cast shadows & PBR bevels matter; choose HyperFrames 2D for ultra-fast flat vector isometric explainers. |
| **`2d-motion-graphics`** | `hyperframes-2d` | **95–100% Native** | **Skip Blender completely.** HyperFrames HTML/CSS/SVG/Canvas + GSAP (`overlay_theme.ts`) → `audio_engine.py` → `qa_audit.py` | Faster renders, razor-sharp typography, exact spring physics, charts, UI mockups, and kinetic text. |
| **`mixed-collage`** | `hyperframes-2d-pil` | **85–95% Native** | Python/PIL cutout/halftone/paper asset prep → HyperFrames multi-plane parallax & grain/frame-boil overlays → `audio_engine.py` → `qa_audit.py` | Pair with public-domain/CC0 imagery or user-supplied photos; apply `8–12 fps` stepped paper-boil overlay if detected. |
| **`whiteboard-sketch`** | `hyperframes-2d` | **90% Native** | SVG `stroke-dashoffset` draw-on paths in HyperFrames + paper texture background → `audio_engine.py` → `qa_audit.py` | Use crisp hand-drawn stroke filters and variable-speed draw-on easing. |
| **`live-action-hud`** | `hybrid-external-plates` | **Partial (Overlays/Grade/Audio 100%, Footage External)** | User-supplied footage, stock clips, or AI video generator for base plates → FFmpeg color-grade LUT matching `style_pack.json` → HyperFrames composite (`overlay_theme.ts`) → `audio_engine.py` → `qa_audit.py` | **Be upfront immediately:** VidGen 3D cannot synthesize photoreal human actors natively from Blender, but X-Ray still clones 100% of the pacing, color grade, captions, HUD, transitions, and sound design over supplied plates. |

---

## Routing Decision Rules

1. **If `medium` is `2d-motion-graphics`, `whiteboard-sketch`, or flat `mixed-collage`:** Default to `hyperframes-2d` so beginners get 10× faster renders and sharper vector edges than forcing 2D planes into Blender.
2. **If `medium` is `stylized-3d-pbr`, `toon-3d`, or shadowed `isometric-2.5d`:** Route to `blender-eevee-hyperframes` and generate `moods_generated.py` tailored to the exact measured `luma p5/p50/p95`, shadow chroma, fog, and bloom.
3. **If `medium` is `live-action-hud` or hand-drawn Sakuga anime:** Flag `fidelity_expectation: "hybrid-plates-required"` on the Step 4 Style Card and ask the user whether they want to:
   - Supply their own base footage / AI-generated plates and apply the cloned grade + HUD + pacing + audio, **or**
   - Translate the style into a stylized 3D / 2D-illustrated native version.
