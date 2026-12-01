# VidGen 3D — Story & Shot Script Template

> Save a filled copy to `<topic-name>/resources/SCRIPT.md` before writing 3D scene code.

## 1. Project & Preset Lock
- **Project / Topic Folder:** `<topic-name>` (`kebab-case`)
- **Format / Target Duration:** `1080×1920`, `30 fps`, `<15s | 30s | 60s>` (`<totalFrames>` frames)
- **World Look Tier:** `outlineless-pbr` | `selective-ink` | `hologram-grid`
- **Character Rig Tier:** `peach-tube` | `ivory-stick`
- **Camera Grammar:** `whip-hybrid` | `glider` | `fast-cut`
- **Audio Mode:** `narrated-broadcast (-14 LUFS)` | `narrated-mobile-hot (-11 LUFS)` | `silent`
- **Captions & HUD:** `pop-captions` (`y = 69.5%`) | `pop-captions + dark-glass-hud` | `none`
- **Brand End-Card CTA (User-Supplied Only):** `<none or user headline / pill>`

## 2. Core Facts / Product Truth
- **Premise / Paradox:** <One sentence surprising true fact or relatable product pain>
- **Doubting Rival / Friction:** <Who or what mocks or blocks the hero?>
- **Everyday Analogy:** <Relatable physical situation in a contrasting room/palette>
- **X-Ray / Visual Proof:** <What turns cyan Fresnel X-ray while glowing gold force/flow explains the mechanism?>
- **Callback Twist:** <1-line ending echoing an exact prop or line from Beat 1–3>

## 3. Spoken Narration (~3.2–3.5 words/s)
> Write concise, conversational narration here. Mark intentional `0.3s` comedy pauses with `[beat]` and never describe what is already plainly visible on screen.

## 4. Beat-by-Beat Shot Table

| # | Time (s) | Frames | Mood (`LightingMoodId`) | Camera Move & Grammar | Characters & Expressions (0–3f lead) | Diegetic Props / VFX / HUD | SFX Cue |
|---|---|---|---|---|---|---|---|
| 1 | `0.0–3.0` | `0–90` | `dayPbr` | Hero MCU → slow crane-out | Hero: `determined` | Diegetic 3D sign + hero prop | `wood_thud` |
| 2 | `3.0–12.0` | `90–360` | `dayPbr` | Whip-pan (`12f`) to wide set | Rival: `smug` → `laughing` | Cyan X-ray preview + `StatusPill` | `whip_whoosh`, `comic_pop` |
| 3 | `12.0–24.0` | `360–720` | `overcastAutumn` | Tracking MS + `ProgressMiniMap` | Hero: `deadpan`, Rival: `grin` | Weather/escalation + blooming sparks | `spark_crackle` |
| 4 | `24.0–36.0` | `720–1080` | `rainDesat` | Hard cut → everyday analogy room | Analogy actor: `annoyed` → `shocked` | Contrasting interior prop | `bass_impact` |
| 5 | `36.0–46.0` | `1080–1380` | `hologramGrid` | Macro push-in + cyan X-ray | Hero off-screen or silhouette | Fresnel cyan mesh + gold `ForceArrow3D` | `hologram_hum` |
| 6 | `46.0–55.0` | `1380–1650` | `goldenBacklit` | Kinetic whip-pan + climax crane | Rival: `panicked-iris`, Hero: `smug` | Climax sparks / `PixelBurstSprite` / confetti | `riser`, `metal_clang` |
| 7 | `55.0–60.0` | `1650–1800` | `goldenBacklit` | Hold creep (`0.25%/f`) hero MCU | Hero: `deadpan` + blink | Callback prop + optional user CTA | `[0.3s music mute]`, final SFX |
