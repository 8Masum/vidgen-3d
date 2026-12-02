#!/usr/bin/env bash
# ==============================================================================
# VidGen 3D — Optional macOS / Linux Environment Check & Dependency Bootstrapper
#
# Verifies required tools (Python 3.11+, Node.js 20+, npm, FFmpeg, Blender
# 4.2+/4.5 LTS), installs Python packages from _workspace/scripts/requirements.txt,
# installs Remotion Studio dependencies + Headless Chromium, and downloads the
# CC0 3D asset library (6 Poly Haven 1K HDRIs, 6 PBR sets, 51 Kenney 3D models)
# into _workspace/assets/.
#
# Usage:
#   ./_workspace/scripts/setup.sh --check-only
#   ./_workspace/scripts/setup.sh
# ==============================================================================

set -euo pipefail

CHECK_ONLY=0
SKIP_PYTHON=0
SKIP_REMOTION=0
SKIP_ASSETS=0

usage() {
    cat <<'EOF'
VidGen 3D macOS / Linux Setup Bootstrapper

Usage:
  ./_workspace/scripts/setup.sh [options]

Options:
  --check-only, --CheckOnly   Verify environment prerequisites without installing anything
  --skip-python               Skip installing Python packages (requirements.txt)
  --skip-remotion             Skip installing Remotion Studio packages & Chromium
  --skip-assets               Skip downloading CC0 HDRIs, PBR textures & 3D models
  -h, --help                  Show this help message
EOF
}

while [ "$#" -gt 0 ]; do
    case "$1" in
        --check-only|--CheckOnly|-CheckOnly)
            CHECK_ONLY=1
            ;;
        --skip-python)
            SKIP_PYTHON=1
            ;;
        --skip-remotion)
            SKIP_REMOTION=1
            ;;
        --skip-assets)
            SKIP_ASSETS=1
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "[ERROR] Unknown argument: $1" >&2
            echo "Run './_workspace/scripts/setup.sh --help' for usage." >&2
            exit 2
            ;;
    esac
    shift
done

# --- Resolve repository paths dynamically (zero hardcoded paths) --------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
REQUIREMENTS_FILE="${SCRIPT_DIR}/requirements.txt"
REMOTION_DIR="${SCRIPT_DIR}/remotion-studio"
ASSET_FETCHER="${SCRIPT_DIR}/fetch_cc0_assets.py"
CATALOG_PATH="${REPO_ROOT}/_workspace/assets/CATALOG.json"
BLENDER_URL="https://www.blender.org/download/lts/4-5/"

log_section() { printf '\n=== %s ===\n' "$1"; }
log_ok()      { printf '  [OK]      %s\n' "$1"; }
log_warn()    { printf '  [WARN]    %s\n' "$1"; }
log_fail()    { printf '  [MISSING] %s\n' "$1"; }

echo "VidGen 3D Setup (macOS / Linux)"
echo "Repository root: ${REPO_ROOT}"
if [ "${CHECK_ONLY}" -eq 1 ]; then
    echo "Mode: --check-only (read-only verification, no changes will be made)"
fi

# ==============================================================================
# 1. Prerequisite Checks
# ==============================================================================
log_section "Checking Prerequisites"

MISSING_COUNT=0
MISSING_LIST=""
BLENDER_MISSING=0

add_missing() {
    MISSING_COUNT=$((MISSING_COUNT + 1))
    if [ -z "${MISSING_LIST}" ]; then
        MISSING_LIST="$1"
    else
        MISSING_LIST="${MISSING_LIST}, $1"
    fi
}

# --- Python 3.11+ ---
PYTHON_BIN=""
PYTHON_OK=0
for cand in python3 python; do
    if command -v "${cand}" >/dev/null 2>&1; then
        ver="$("${cand}" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}")' 2>/dev/null || true)"
        if [ -n "${ver}" ]; then
            PYTHON_BIN="$(command -v "${cand}")"
            maj="${ver%%.*}"
            rest="${ver#*.}"
            min="${rest%%.*}"
            if [ "${maj}" -gt 3 ] || { [ "${maj}" -eq 3 ] && [ "${min}" -ge 11 ]; }; then
                PYTHON_OK=1
                log_ok "Python ${ver} (${PYTHON_BIN})"
            else
                log_fail "Python ${ver} found at ${PYTHON_BIN}, but Python 3.11+ is required."
                add_missing "Python 3.11+"
            fi
            break
        fi
    fi
done
if [ -z "${PYTHON_BIN}" ]; then
    log_fail "Python 3.11+ not found on PATH. Install from https://www.python.org/downloads/"
    add_missing "Python 3.11+"
fi

# --- Node.js 20+ ---
NODE_OK=0
if command -v node >/dev/null 2>&1; then
    node_ver="$(node --version 2>/dev/null || true)"
    node_maj="$(printf '%s' "${node_ver}" | sed -nE 's/^v([0-9]+)\..*/\1/p')"
    if [ -n "${node_maj}" ] && [ "${node_maj}" -ge 20 ] 2>/dev/null; then
        NODE_OK=1
        log_ok "Node.js ${node_ver} ($(command -v node))"
    else
        log_fail "Node.js ${node_ver:-unknown} found, but Node.js 20+ is required."
        add_missing "Node.js 20+"
    fi
else
    log_fail "Node.js 20+ not found on PATH. Install from https://nodejs.org/"
    add_missing "Node.js 20+"
fi

# --- npm & npx ---
NPM_OK=0
if command -v npm >/dev/null 2>&1; then
    npm_ver="$(npm --version 2>/dev/null || true)"
    if [ -n "${npm_ver}" ]; then
        NPM_OK=1
        log_ok "npm ${npm_ver} ($(command -v npm))"
    else
        log_fail "npm found on PATH but failed to report version."
        add_missing "npm"
    fi
else
    log_fail "npm not found on PATH (bundled with Node.js 20+)."
    add_missing "npm"
fi

# --- FFmpeg & FFprobe ---
if command -v ffmpeg >/dev/null 2>&1; then
    ffmpeg_line="$(ffmpeg -version 2>/dev/null | head -n 1 || true)"
    log_ok "FFmpeg (${ffmpeg_line})"
else
    log_fail "FFmpeg not found on PATH. Install via Homebrew ('brew install ffmpeg') or your package manager."
    add_missing "FFmpeg"
fi

if command -v ffprobe >/dev/null 2>&1; then
    log_ok "FFprobe ($(command -v ffprobe))"
else
    log_warn "FFprobe not found on PATH (usually bundled with FFmpeg; required by qa_audit.py and xray_scan.py)."
fi

# --- Blender 4.2+ / 4.5 LTS ---
BLENDER_BIN=""
for candidate in \
    "${REPO_ROOT}/_workspace/downloads/blender/blender" \
    "${REPO_ROOT}/_workspace/downloads/blender/Blender.app/Contents/MacOS/Blender" \
    "${REPO_ROOT}/_workspace/downloads/blender/blender.exe" \
    "/Applications/Blender.app/Contents/MacOS/Blender"; do
    if [ -x "${candidate}" ]; then
        BLENDER_BIN="${candidate}"
        break
    fi
done
if [ -z "${BLENDER_BIN}" ] && command -v blender >/dev/null 2>&1; then
    BLENDER_BIN="$(command -v blender)"
fi

if [ -n "${BLENDER_BIN}" ]; then
    blender_line="$("${BLENDER_BIN}" --version 2>/dev/null | head -n 1 || true)"
    b_ver="$(printf '%s' "${blender_line}" | sed -nE 's/^Blender[[:space:]]+([0-9]+\.[0-9]+).*/\1/p')"
    if [ -n "${b_ver}" ]; then
        b_maj="${b_ver%%.*}"
        b_min="${b_ver#*.}"
        if [ "${b_maj}" -gt 4 ] || { [ "${b_maj}" -eq 4 ] && [ "${b_min}" -ge 2 ]; }; then
            log_ok "${blender_line} (${BLENDER_BIN})"
        else
            log_fail "${blender_line} found at ${BLENDER_BIN}, but Blender 4.2+ / 4.5 LTS is required."
            BLENDER_MISSING=1
            add_missing "Blender 4.5 LTS"
        fi
    else
        log_fail "Blender found at ${BLENDER_BIN} but failed version check."
        BLENDER_MISSING=1
        add_missing "Blender 4.5 LTS"
    fi
else
    log_fail "Blender 4.2+ / 4.5 LTS not found in _workspace/downloads/blender/ or on PATH."
    echo "            Download official Blender 4.5 LTS: ${BLENDER_URL}"
    echo "            Extract portable Blender into: _workspace/downloads/blender/"
    echo "            (Linux: _workspace/downloads/blender/blender | macOS: /Applications/Blender.app or on PATH)"
    BLENDER_MISSING=1
    add_missing "Blender 4.5 LTS"
fi

# ==============================================================================
# 2. Check-Only Workspace State Report
# ==============================================================================
if [ "${CHECK_ONLY}" -eq 1 ]; then
    log_section "Checking Workspace Dependencies (Read-Only)"

    if [ "${PYTHON_OK}" -eq 1 ]; then
        py_pkgs="$("${PYTHON_BIN}" -c 'import numpy, scipy, PIL; print(f"numpy {numpy.__version__}, scipy {scipy.__version__}, pillow {PIL.__version__}")' 2>/dev/null || true)"
        if [ -n "${py_pkgs}" ]; then
            log_ok "Python packages installed: ${py_pkgs}"
        else
            log_warn "Python packages pending (run setup without --check-only, or: pip install -r _workspace/scripts/requirements.txt)"
        fi
    fi

    if [ -d "${REMOTION_DIR}/node_modules" ]; then
        log_ok "Remotion Studio node_modules present (${REMOTION_DIR}/node_modules)"
    else
        log_warn "Remotion Studio node_modules not installed yet (_workspace/scripts/remotion-studio/node_modules)"
    fi

    if [ -f "${CATALOG_PATH}" ]; then
        log_ok "CC0 Asset Library populated (${CATALOG_PATH})"
    else
        log_warn "CC0 Asset Library not fetched yet (run: python3 _workspace/scripts/fetch_cc0_assets.py)"
    fi

    if [ -f "${REPO_ROOT}/.agents/skills/xray/scripts/xray_scan.py" ]; then
        log_ok "X-Ray Style Reverse-Engineering skill present (.agents/skills/xray/)"
    else
        log_warn "X-Ray skill scripts not found under .agents/skills/xray/scripts/"
    fi

    log_section "Check-Only Summary"
    if [ "${MISSING_COUNT}" -eq 0 ]; then
        log_ok "All core prerequisites are ready!"
        exit 0
    else
        log_fail "Missing prerequisites: ${MISSING_LIST}"
        exit 1
    fi
fi

# ==============================================================================
# 3. Install Python Dependencies
# ==============================================================================
if [ "${SKIP_PYTHON}" -eq 0 ]; then
    log_section "Installing Python Dependencies"
    if [ "${PYTHON_OK}" -ne 1 ]; then
        log_fail "Cannot install Python dependencies without Python 3.11+."
        exit 1
    fi
    if [ ! -f "${REQUIREMENTS_FILE}" ]; then
        log_fail "Requirements file not found: ${REQUIREMENTS_FILE}"
        exit 1
    fi
    echo "  Running: ${PYTHON_BIN} -m pip install -r ${REQUIREMENTS_FILE}"
    "${PYTHON_BIN}" -m pip install -r "${REQUIREMENTS_FILE}"
    log_ok "Python packages installed from requirements.txt"
else
    log_warn "Skipping Python dependencies (--skip-python)"
fi

# ==============================================================================
# 4. Install Remotion Studio Dependencies & Headless Chromium
# ==============================================================================
if [ "${SKIP_REMOTION}" -eq 0 ]; then
    log_section "Installing Remotion Studio Dependencies"
    if [ "${NODE_OK}" -ne 1 ] || [ "${NPM_OK}" -ne 1 ]; then
        log_fail "Cannot install Remotion Studio without Node.js 20+ and npm."
        exit 1
    fi
    if [ ! -f "${REMOTION_DIR}/package.json" ]; then
        log_fail "Remotion Studio package.json not found in ${REMOTION_DIR}"
        exit 1
    fi
    (
        cd "${REMOTION_DIR}"
        if [ -f "package-lock.json" ]; then
            echo "  Running: npm ci (in _workspace/scripts/remotion-studio)"
            npm ci
        else
            echo "  Running: npm install (in _workspace/scripts/remotion-studio)"
            npm install
        fi
        echo "  Running: npx remotion browser ensure"
        npx remotion browser ensure
    )
    log_ok "Remotion Studio packages and Headless Chromium ready"
else
    log_warn "Skipping Remotion Studio setup (--skip-remotion)"
fi

# ==============================================================================
# 5. Populate CC0 3D Asset Library
# ==============================================================================
if [ "${SKIP_ASSETS}" -eq 0 ]; then
    log_section "Populating CC0 3D Asset Library (6 HDRIs, 6 PBR Sets, 51 3D Models)"
    if [ "${PYTHON_OK}" -ne 1 ]; then
        log_fail "Cannot run fetch_cc0_assets.py without Python 3.11+."
        exit 1
    fi
    if [ ! -f "${ASSET_FETCHER}" ]; then
        log_fail "Asset fetcher not found: ${ASSET_FETCHER}"
        exit 1
    fi
    echo "  Running: ${PYTHON_BIN} ${ASSET_FETCHER}"
    "${PYTHON_BIN}" "${ASSET_FETCHER}"
    log_ok "CC0 Asset Library populated in _workspace/assets/"
else
    log_warn "Skipping CC0 asset download (--skip-assets)"
fi

# ==============================================================================
# 6. Final Summary
# ==============================================================================
log_section "Bootstrap Complete"
if [ "${MISSING_COUNT}" -gt 0 ]; then
    log_warn "Automated steps finished, but these external prerequisites still need manual installation: ${MISSING_LIST}"
    if [ "${BLENDER_MISSING}" -eq 1 ]; then
        echo "  Blender 4.5 LTS download: ${BLENDER_URL}"
        echo "  Extract portable Blender into: _workspace/downloads/blender/"
    fi
    echo "  Re-run './_workspace/scripts/setup.sh --check-only' once installed."
    exit 1
fi

log_ok "VidGen 3D environment is fully bootstrapped and ready!"
echo "  Next step: review SETUP.md for smoke-test verification commands."
exit 0
