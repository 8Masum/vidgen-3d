# VidGen 3D — Setup & Verification Guide

This guide walks through installing the external toolchain, restoring the CC0 3D asset library, and verifying every stage of the VidGen 3D pipeline. Most setups take **5–10 minutes** on a standard connection.

Back to project overview: [`README.md`](README.md).

---

## 1. Hardware Baseline

VidGen 3D is tuned to run reliably even on modest laptops and workstations—no discrete workstation GPU is required:

- **CPU:** 6-core modern desktop/laptop CPU (or higher)
- **GPU:** **2 GB integrated GPU** (e.g., AMD Radeon Vega / Intel Iris) or any Vulkan/OpenGL-capable discrete GPU supporting Blender 4.5 EEVEE Next
- **RAM:** 8 GB minimum (16 GB recommended when running Blender and HyperFrames renders back-to-back)
- **Disk Space:** ~2 GB free for portable Blender 4.5 LTS and the fetched CC0 3D asset pack
- **Default Render Target:** **`720×1280` (`9:16`), `30 fps`, `24` EEVEE samples**, `volumetric_tile_size="8"`, and **1K** HDRIs/PBR maps—keeps VRAM comfortably under 2 GB while rendering single look-dev stills in a few seconds. Optional `1080×1920` output is supported on systems with 4 GB+ VRAM.

---

## 2. Required External Software

Install these core tools before running the bootstrap script or manual steps:

| Tool | Required Version | Official Download | Setup Notes |
|---|---|---|---|
| **Blender 4.5 LTS** | `4.5.x LTS` *(4.2+ EEVEE Next compatible)* | [blender.org/download/lts/4-5](https://www.blender.org/download/lts/4-5/) | Extract portable ZIP into `_workspace/downloads/blender/` **or** install onto system `PATH` |
| **Python** | `3.11+` *(3.12 verified)* | [python.org/downloads](https://www.python.org/downloads/) | Ensure `python` and `pip` are on `PATH`; installs `numpy`, `scipy`, `pillow` |
| **Node.js & npm** | `20+ LTS` | [nodejs.org](https://nodejs.org/) | Runs the HyperFrames CLI (2D compositor) and the `.mjs` render scripts |
| **HyperFrames skill** | latest | [https://github.com/heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Install the `hyperframes` agent skill; it provides `plugin-cli.mjs`, which `render_video.mjs` / `render_stills.mjs` call (override with `HYPERFRAMES_CLI_LAUNCHER`) |
| **FFmpeg & FFprobe** | `6.0+` | [ffmpeg.org/download.html](https://ffmpeg.org/download.html) | Both `ffmpeg` and `ffprobe` must be available on `PATH` |

### Quick Install Tips

- **Blender 4.5 LTS (Portable Recommended on Windows):**
  1. Download the **Windows Portable (`.zip`)** archive from [blender.org/download/lts/4-5](https://www.blender.org/download/lts/4-5/).
  2. Extract the **contents** of the inner `blender-4.5.x-windows-x64/` folder directly into `_workspace/downloads/blender/` so that `_workspace/downloads/blender/blender.exe` exists at that exact path.
  3. *(Alternative)* Install Blender system-wide (`blender` on `PATH`, or default Windows `C:\Program Files\Blender Foundation\Blender 4.5\`). `render_blender.py` checks `_workspace/downloads/blender/blender.exe` first, then `PATH`, then `Program Files`.
- **FFmpeg:**
  - **Windows:** `winget install Gyan.FFmpeg` (restart terminal afterward so `PATH` refreshes)
  - **macOS:** `brew install ffmpeg`
  - **Ubuntu / Debian:** `sudo apt update && sudo apt install -y ffmpeg`

---

## 3. Option A — Fast Path (Optional Bootstrap Script)

Once Blender, Python, Node.js, and FFmpeg are installed, you can verify your environment and install all repository dependencies with a single command.

### Windows (PowerShell)

```powershell
# 1. Dry-run prerequisite check (installs nothing)
powershell -ExecutionPolicy Bypass -File _workspace/scripts/setup.ps1 -CheckOnly

# 2. Full bootstrap (Python deps + HyperFrames check + CC0 3D assets)
powershell -ExecutionPolicy Bypass -File _workspace/scripts/setup.ps1
```

### macOS / Linux (Bash)

```bash
# 1. Dry-run prerequisite check (installs nothing)
bash _workspace/scripts/setup.sh --check-only

# 2. Full bootstrap (Python deps + HyperFrames check + CC0 3D assets)
bash _workspace/scripts/setup.sh
```

What the bootstrapper automates:
1. Verifies `python` (3.11+), `node` (20+), `npm`, `ffmpeg`, and Blender 4.5 LTS (`_workspace/downloads/blender/` or `PATH`).
2. Installs Python packages from [`_workspace/scripts/requirements.txt`](_workspace/scripts/requirements.txt) (`numpy>=1.26`, `scipy>=1.11`, `pillow>=10.0`).
3. Checks that the HyperFrames CLI launcher (`plugin-cli.mjs` from the `hyperframes` skill) is installed.
4. Executes [`_workspace/scripts/fetch_cc0_assets.py`](_workspace/scripts/fetch_cc0_assets.py) to populate `_workspace/assets/` and write `_workspace/assets/CATALOG.json`.

*(Both scripts also accept `--CheckOnly` / `--check-only` as well as `--skip-python`, `--skip-hyperframes` (old `--skip-remotion` still works), and `--skip-assets` to run individual stages selectively.)*

---

## 4. Option B — Manual Step-by-Step Setup

If you prefer running each step manually (or inside a dedicated Python virtual environment):

### Step 1: Verify Core Binaries

```bash
python --version
node --version
npm --version
ffmpeg -version
ffprobe -version
```

Check Blender (portable path on Windows, or `blender --version` if on `PATH`):

```powershell
# Windows portable check
.\_workspace\downloads\blender\blender.exe --version

# Cross-platform PATH check
blender --version
```

### Step 2: Install Python Dependencies

*(Optional)* Create and activate a virtual environment first (`.venv/` is gitignored):

```bash
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS / Linux:      source .venv/bin/activate
```

Install the three required libraries (`numpy`, `scipy`, `pillow`):

```bash
pip install -r _workspace/scripts/requirements.txt
```

### Step 3: Install the HyperFrames Skill

Install the [`hyperframes`](https://github.com/heygen-com/hyperframes) agent skill into your user skills folder (`~/.agents/skills`, `~/.claude/skills` or `~/.gemini/config/skills`). Then confirm the renderers can find its CLI:

```bash
node .agents/skills/vidgen-3d-audio-qa/scripts/render_stills.mjs --help
```

### Step 4: Download CC0 3D Kits, 1K HDRIs & PBR Textures

```bash
python _workspace/scripts/fetch_cc0_assets.py
```

This pulls 100% CC0 Public Domain assets from Poly Haven's public API and official KenneyNL GitHub starter kits into `_workspace/assets/` and generates `_workspace/assets/CATALOG.json`:

- **6 Poly Haven 1K HDRIs** (`day_clear`, `golden_sunset`, `golden_urban`, `night_starry`, `overcast_soft`, `warm_indoor`)
- **6 Poly Haven 1K PBR Texture Sets** (`cobblestone`, `wood_planks`, `plaster_wall`, `grass_ground`, `asphalt_road`, `brick_wall` — diffuse, normal, roughness)
- **4 Sculpted 3D Model Kits / 51 Models** (`city-builder`, `racing-vehicles`, `platformer-nature` `.glb` packs + `polyhaven-props` `.gltf` models)

Re-running `fetch_cc0_assets.py` is idempotent: existing files are skipped cleanly and any interrupted download is retried.

---

## 5. Smoke-Test Verification

Run these commands from the repository root to verify every pipeline script parses, resolves dependencies, and compiles cleanly:

### Python & Node CLI Help Checks

```bash
python .agents/skills/vidgen-3d-audio-qa/scripts/render_blender.py --help
python .agents/skills/vidgen-3d-audio-qa/scripts/audio_engine.py --help
python .agents/skills/vidgen-3d-audio-qa/scripts/qa_audit.py --help
python .agents/skills/xray/scripts/xray_scan.py --help
python .agents/skills/xray/scripts/xray_build_pack.py --help
python .agents/skills/xray/scripts/xray_compare.py --help
node .agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs --help
```

Every command above should print usage instructions and exit with status `0`.

### HyperFrames Compositor Check

```bash
node .agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs --help
node .agents/skills/vidgen-3d-audio-qa/scripts/render_stills.mjs --help
```

Both should print usage and exit `0`. A "HyperFrames launcher (plugin-cli.mjs) not found" error at render time means the `hyperframes` skill isn't installed.

### Asset Catalog Sanity Check

Confirm `_workspace/assets/CATALOG.json` was generated and lists your local assets:

```bash
python -c "import json; d = json.load(open('_workspace/assets/CATALOG.json')); print(d['counts'])"
```

Expected output:

```text
{'hdri': 6, 'textures': 6, 'model_kits': 4, 'total_glb_models': 51}
```

---

## 6. Windows & Cross-Platform Troubleshooting

### PowerShell `.cmd` Wrappers & Script Execution Policy
- If PowerShell blocks `npm` or `npx` with `running scripts is disabled on this system`, invoke the `.cmd` binaries directly (`npm.cmd`, `npx.cmd`).
- To run the Windows bootstrapper without permanently changing your system execution policy, pass `-ExecutionPolicy Bypass`:
  ```powershell
  powershell -ExecutionPolicy Bypass -File _workspace/scripts/setup.ps1
  ```

### Sandbox, Temp & EEVEE Shader Cache Paths
- **`render_blender.py`** isolates Blender's config and GPU shader disk cache inside `_workspace/downloads/blender/.user/` (`BLENDER_USER_CONFIG`, `BLENDER_USER_CACHE`, `AMD_SHADER_DISK_CACHE_DIR`, etc.) and points `TEMP`/`TMP` to `_workspace/temp/blender-tmp/`. This ensures:
  1. Sandboxed or restricted terminals never fail trying to write to protected user profile folders.
  2. Cleaning `_workspace/temp/` between renders never wipes compiled EEVEE shaders.
- **`render_video.mjs`** renders the video-only pass through the HyperFrames CLI into your OS temp folder (`hf-video-only-*.mp4`), muxes `--audio` with your system `ffmpeg`, then removes the temp file.

### HyperFrames Render Problems
- **`HyperFrames launcher (plugin-cli.mjs) not found`:** install the `hyperframes` skill, or point `HYPERFRAMES_CLI_LAUNCHER` at its `scripts/plugin-cli.mjs`.
- **Preflight fails:** `render_video.mjs` runs `hyperframes check --json` first; fix what it reports, or pass `--skip-check` to render anyway.
- **Slow iteration:** use `--quality draft` while editing captions/HUD, `delivery` for the final export:
  ```powershell
  node .agents/skills/vidgen-3d-audio-qa/scripts/render_video.mjs `
    --project "<topic>/resources/composite" `
    --audio "<topic>/resources/master_audio.wav" `
    --quality draft `
    --out "<topic>/contents/final-short.mp4"
  ```

### Portable Blender Extracted One Folder Too Deep
- Blender's Windows ZIP contains a nested `blender-4.5.x-windows-x64/` directory. Verify that `blender.exe` sits directly at `_workspace/downloads/blender/blender.exe` (not `_workspace/downloads/blender/blender-4.5.x-windows-x64/blender.exe`), or pass `--blender <path-to-blender.exe>` to `render_blender.py`.

### Pillow (`PIL`) Inside Blender's Bundled Python
- Blender 4.5 bundles its own Python 3.11 interpreter without third-party packages. You do **not** need to install `pillow` into Blender's internal Python—`face_decals.py` automatically detects missing `PIL` and falls back to invoking your system `python` to render the `512×512` transparent expression PNGs.

### `fetch_cc0_assets.py` Network / Proxy Retries
- `fetch_cc0_assets.py` requires outbound HTTPS access to `api.polyhaven.com` and `github.com`. On Windows 10/11 it uses the built-in `curl.exe` (not PowerShell's `Invoke-WebRequest` alias). If any asset fails due to transient network timeouts, simply re-run `python _workspace/scripts/fetch_cc0_assets.py`—already-downloaded assets are skipped automatically.
