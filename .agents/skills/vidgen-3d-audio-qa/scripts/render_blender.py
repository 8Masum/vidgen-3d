"""
VidGen 3D — Cross-Platform Headless Blender EEVEE Render Wrapper.
Resolves portable Blender under `_workspace/downloads/blender/` (or system PATH),
supports fast single-frame look-dev stills (`--frame 15`) and full PNG-sequence + system FFmpeg
H.264 video plate encoding (`--start 1 --end 180 --out plate.mp4`).
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parents[4]
PORTABLE_BLENDER_DIR = WORKSPACE_ROOT / "_workspace" / "downloads" / "blender"
PORTABLE_BLENDER = PORTABLE_BLENDER_DIR / ("blender.exe" if os.name == "nt" else "blender")


def resolve_blender(override: str | None = None) -> Path:
    if override:
        p = Path(override)
        if p.exists():
            return p
    env_blender = os.environ.get("BLENDER_EXECUTABLE")
    if env_blender:
        p = Path(env_blender)
        if p.exists():
            return p
    for cand in (
        PORTABLE_BLENDER_DIR / "blender.exe",
        PORTABLE_BLENDER_DIR / "blender",
        PORTABLE_BLENDER_DIR / "Blender.app" / "Contents" / "MacOS" / "Blender",
    ):
        if cand.exists():
            return cand
    which = shutil.which("blender")
    if which:
        return Path(which)
    if os.name == "nt":
        prog = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Blender Foundation"
        if prog.exists():
            found = sorted(prog.glob("Blender*/blender.exe"), reverse=True)
            if found:
                return found[0]
    elif sys.platform == "darwin":
        mac_app = Path("/Applications/Blender.app/Contents/MacOS/Blender")
        if mac_app.exists():
            return mac_app
    raise FileNotFoundError(
        f"Blender not found under {PORTABLE_BLENDER_DIR} or PATH. Install Blender 4.2+/4.5 LTS first."
    )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Render a VidGen 3D Blender EEVEE still or H.264 video plate.")
    p.add_argument("--script", required=True, help="Path to the Blender bpy scene builder script (.py)")
    p.add_argument("--out", required=True, help="Output file path (.png for --frame still, or .mp4 for sequence)")
    p.add_argument("--frame", type=int, default=None, help="Render a single look-dev still frame (fast!)")
    p.add_argument("--start", type=int, default=1, help="Start frame for animation render")
    p.add_argument("--end", type=int, default=180, help="End frame for animation render (inclusive)")
    p.add_argument("--fps", type=int, default=30, help="Output FPS for MP4 encode")
    p.add_argument("--crf", type=int, default=16, help="x264 CRF quality (default 16)")
    p.add_argument("--blender", default=None, help="Optional explicit path to blender executable")
    p.add_argument("--extra", nargs=argparse.REMAINDER, default=[], help="Extra args passed after `--` to scene script")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    blender = resolve_blender(args.blender)
    script = Path(args.script).resolve()
    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if not script.exists():
        print(f"[render_blender] Scene script not found: {script}", file=sys.stderr)
        return 1

    # Inject VidGen 3D Blender template dirs onto sys.path cleanly even under --factory-startup
    skills_root = WORKSPACE_ROOT / ".agents" / "skills"
    extra_py = [
        str(skills_root / "vidgen-3d-world" / "templates" / "blender"),
        str(skills_root / "vidgen-3d-characters" / "templates" / "blender"),
        str(skills_root / "vidgen-3d-cinema" / "templates" / "blender"),
    ]
    sys_path_expr = f"import sys; sys.path[:0] = {extra_py!r}"
    env = os.environ.copy()
    tmp_cache = WORKSPACE_ROOT / "_workspace" / "temp" / "blender-tmp"
    # Store Blender user config/shader cache under downloads/blender/.user so cleaning _workspace/temp never wipes compiled EEVEE shaders
    user_cache = WORKSPACE_ROOT / "_workspace" / "downloads" / "blender" / ".user"
    tmp_cache.mkdir(parents=True, exist_ok=True)
    user_cache.mkdir(parents=True, exist_ok=True)
    for sub in ("config", "datafiles", "cache", "appdata", "localappdata", "amd-cache"):
        (user_cache / sub).mkdir(parents=True, exist_ok=True)
    env["TEMP"] = str(tmp_cache)
    env["TMP"] = str(tmp_cache)
    env["TMPDIR"] = str(tmp_cache)
    if os.name == "nt":
        env["APPDATA"] = str(user_cache / "appdata")
        env["LOCALAPPDATA"] = str(user_cache / "localappdata")
    env["AMD_SHADER_DISK_CACHE_DIR"] = str(user_cache / "amd-cache")
    env["BLENDER_USER_CONFIG"] = str(user_cache / "config")
    env["BLENDER_USER_DATAFILES"] = str(user_cache / "datafiles")
    env["BLENDER_USER_CACHE"] = str(user_cache / "cache")

    # Single-frame look-dev still mode
    if args.frame is not None:
        out_prefix = out_path.with_suffix("")
        cmd = [
            str(blender),
            "--background",
            "--factory-startup",
            "--python-exit-code", "1",
            "--python-expr", sys_path_expr,
            "--python", str(script),
            "--render-output", str(out_prefix) + "_",
            "--render-format", "PNG",
            "--render-frame", str(args.frame),
            "--",
            *args.extra,
        ]
        print(f"[render_blender] Still f={args.frame} via {blender.name}...")
        res = subprocess.run(cmd, env=env)
        if res.returncode != 0:
            return res.returncode
        rendered = Path(f"{out_prefix}_{args.frame:04d}.png")
        if rendered.exists() and rendered != out_path:
            if out_path.exists():
                out_path.unlink()
            rendered.rename(out_path)
        print(f"[render_blender] Still ready -> {out_path}")
        return 0

    # Full animation PNG sequence -> system FFmpeg H.264 encode
    seq_dir = Path(tempfile.mkdtemp(prefix="eevee-seq-", dir=str(tmp_cache)))
    try:
        cmd = [
            str(blender),
            "--background",
            "--factory-startup",
            "--python-exit-code", "1",
            "--python-expr", sys_path_expr,
            "--python", str(script),
            "--render-output", str(seq_dir / "frame_"),
            "--render-format", "PNG",
            "--frame-start", str(args.start),
            "--frame-end", str(args.end),
            "--render-anim",
            "--",
            *args.extra,
        ]
        print(f"[render_blender] Rendering frames {args.start}..{args.end} via {blender.name}...")
        res = subprocess.run(cmd, env=env)
        if res.returncode != 0:
            return res.returncode

        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            print("[render_blender] ffmpeg not found on PATH", file=sys.stderr)
            return 1

        ff_cmd = [
            ffmpeg, "-y",
            "-framerate", str(args.fps),
            "-start_number", str(args.start),
            "-i", str(seq_dir / "frame_%04d.png"),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-crf", str(args.crf),
            "-movflags", "+faststart",
            "-an",
            str(out_path),
        ]
        print(f"[render_blender] Encoding H.264 plate -> {out_path}")
        enc = subprocess.run(ff_cmd)
        if enc.returncode != 0:
            return enc.returncode
        print(f"[render_blender] Plate ready -> {out_path}")
        return 0
    finally:
        shutil.rmtree(seq_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
