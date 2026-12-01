---
name: vidgen-3d-cinema
description: >-
  Blender EEVEE camera choreography, optical DOF tracking, shutter motion blur, Shader-Node
  holographic cyan Fresnel X-ray & volumetric beams, PLUS the Remotion `<OffthreadVideo>`
  2D compositor for instant-edit pop captions, dark-glass HUD pills, progress mini-maps,
  transitions, and end-card CTAs. Use when directing 3D camera moves, whip-pans, X-ray
  explainers, or compositing 2D overlays over rendered Blender plates.
---

# VidGen 3D Cinema — Blender Camera/VFX + Remotion 2D Compositor

Split 3D cinematography and 2D motion overlays cleanly so each tool does what it does best:
- **Blender EEVEE (`templates/blender/cinema_vfx.py`)** handles continuous 3D camera choreography, real optical Depth of Field, true shutter motion blur on whip-pans, Shader-Node Holographic Cyan Fresnel X-Ray materials, and volumetric light cones.
- **Remotion (`templates/remotion/VidGenComposite.tsx` + `overlays.tsx` + `transitions.tsx`)** layers crisp 2D Reels pop captions, dark-glass status pills, progress mini-maps, optical transitions, and brand CTAs over the rendered EEVEE `.mp4` plate via `<OffthreadVideo>` — allowing instant copy/caption/CTA iterations in seconds with **zero 3D re-rendering**.

## 1. Blender Camera & Shader VFX (`templates/blender/cinema_vfx.py`)
Deep specs in [`references/CAMERA_AND_TRANSITIONS.md`](./references/CAMERA_AND_TRANSITIONS.md) and [`references/XRAY_VFX_HUD.md`](./references/XRAY_VFX_HUD.md).

- **`setup_camera_with_dof(scene, location, target_loc, lens_mm=38, fstop=3.2)`** — Locks the vertical camera onto a trackable `VidGen_CamTarget` Empty so optical DOF automatically stays razor-sharp on the hero while melting foreground & far background into creamy bokeh.
- **`keyframe_camera_move(cam, target, frame, cam_loc, target_loc, lens_mm, interpolation)`** — Use `"BEZIER"` for smooth glides (`18–35 f`), creeping holds (`0.15–0.35%/f`), and kinetic motion-blurred whip-pans (`7–16 f`, EEVEE `use_motion_blur=True`); use `"CONSTANT"` for crisp hard cuts.
- **`make_hologram_xray_material()`** — True Blender Shader-Node Fresnel Cyan X-Ray (`Layer Weight -> ColorRamp -> Emission + Transparent BSDF`) that blooms through the EEVEE Fog Glow compositor.
- **`add_volumetric_beam()`** — Soft Fresnel-faded golden sun shafts or dusk searchlight cones.

## 2. Remotion 2D Compositor Over Blender Plates (`templates/remotion/`)
Copy `templates/remotion/VidGenComposite.tsx`, `templates/overlays.tsx`, and `templates/transitions.tsx` into `_workspace/scripts/remotion-studio/src/videos/<project>/` and drop the rendered EEVEE plate into `_workspace/scripts/remotion-studio/public/plates/<name>.mp4`:

- **`<VidGenComposite config={...} />`** mounts `<OffthreadVideo src={staticFile(config.plateSrc)} muted />` underneath:
  1. **Environmental 2D Transitions:** `FogWipeOverlay`, `SunGlareWhiteout`, `BinocularApertureMask` (`binocular` / `iris`), `WhiteFlashOverlay` (`4 f`), `TimelapseStrobe`.
  2. **`<ProgressMiniMap />`** inside top safe band (`y = 6%–13%`).
  3. **`<StatusPill />`** dark-glass `#1A222F` neon-bordered capsules (`cyan`, `red`, `green`, `gold`, crisp SVG icons — never emoji).
  4. **`<PopCaptions />`** centered at `y = 69.5%` (safe band `68.5–71.5%`, never colliding with Reels bottom UI `y > 78%`), 1–3 words, white Extra-Bold + thick black stroke, 3-frame overshoot (`1.13 → 1.05 → 1.00`) or `hard-cut`.
  5. **`<EndCardCta />`** brand-agnostic optional closing CTA.

*(Legacy Three.js camera/VFX fallback templates remain in `templates/cameraRig.ts` and `templates/xrayAndVfx.ts`.)*

## 3. Verification Checklist
1. Confirm zero frozen camera holds (`>= 12 f` dead static) — every hold creeps subtly toward/around the subject.
2. Confirm Remotion `<OffthreadVideo>` plate duration matches composition `durationInFrames` at `30 fps`.
3. Confirm captions stay cleanly in `y = 68.5–71.5%` and top pills stay in `y = 8–16%` without covering character eyes.
