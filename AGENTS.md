# Project Rules — Vid Gen

This workspace is used to generate videos and content for various purposes. Keep the directory clean, organized, and strictly aligned with the structure below.

## Directory Structure

```text
vidgen-3d/
├── .agents/
│   └── skills/
│       ├── vidgen-3d/             # Master VidGen 3D orchestrator skill
│       ├── vidgen-3d-world/       # 3-layer PBR worlds, CC0 kits, HDRIs & 9 lighting moods
│       ├── vidgen-3d-characters/  # Solidify-outlined 3D rigs, hats & 18 PIL face decals
│       ├── vidgen-3d-cinema/      # EEVEE camera/X-ray VFX & Remotion 2D compositor
│       ├── vidgen-3d-audio-qa/    # 4-layer soundscapes, headless render & QA auditor
│       └── xray/                  # Ground-up multi-video style reverse-engineering engine
├── _workspace/                    # Shared agent workspace (reusable scripts, pulled tools, shared assets, temp files)
│   ├── assets/                    # Reusable shared assets (CC0 HDRIs, PBR textures, 3D kits, fonts, overlays)
│   ├── downloads/                 # External tools & binaries pulled for general use (e.g. portable Blender 4.5 LTS)
│   ├── scripts/                   # Reusable generation, bootstrap, asset-fetch & Remotion studio scripts
│   └── temp/                      # Scratch/intermediate working files (safe to clean up)
├── docs/                          # Documentation assets (e.g. original EEVEE look-dev previews)
├── <topic-name>/                  # One folder per distinct content purpose/topic (kebab-case, e.g. `product-launch`)
│   ├── resources/                 # Topic-specific inputs, prompts, drafts, raw clips, audio, working files
│   └── contents/                  # Final rendered videos and ready-to-publish outputs ONLY
├── AGENTS.md                      # These workspace conventions
├── LICENSE                        # MIT License
├── README.md                      # Human-readable project overview
└── SETUP.md                       # Installation & environment verification guide
```

## Workflow Rules

1. **New vs. Existing Topic Check**
   - Whenever starting a new content generation task, **ask the user** whether it is for a new purpose/topic.
   - If **yes**: create a new `<topic-name>/` folder (using lowercase `kebab-case`) containing `resources/` and `contents/`.
   - If **same topic** we are already working on: **do not ask**—continue storing files inside that existing topic folder.

2. **Strict Separation of Files**
   - **Shared/reusable items** (general scripts, pulled libraries, shared templates, scratch work) go inside `_workspace/`.
   - **Topic working files** (prompts, raw footage, voiceovers, intermediate renders, topic-specific scripts) go inside `<topic-name>/resources/`.
   - **Final deliverables ONLY** (finished videos, thumbnails, final exports) go inside `<topic-name>/contents/`.
   - Never leave loose or temporary files in the project root.

3. **Cleanliness**
   - Use clear, descriptive filenames (e.g. `v1-draft.mp4` in `resources/`, `final-reel-1080x1920.mp4` in `contents/`).
   - Clean up unneeded scratch files in `_workspace/temp/` when finished.
