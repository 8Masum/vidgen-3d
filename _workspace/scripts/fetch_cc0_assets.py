"""
VidGen 3D — CC0 Asset Library Fetcher
Downloads curated CC0 1K HDRIs & PBR textures from Poly Haven's public API
and CC0 stylized 3D model kits (.glb) from Kenney into `_workspace/assets/`,
then writes `_workspace/assets/CATALOG.json` for zero-guesswork scene building.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]
ASSETS_ROOT = WORKSPACE_ROOT / "_workspace" / "assets"
TEMP_ROOT = WORKSPACE_ROOT / "_workspace" / "temp" / "asset-downloads"
CURL_BIN = shutil.which("curl.exe") or shutil.which("curl")

USER_AGENT = "VidGen3DAssetFetcher/1.0"

# Curated Poly Haven CC0 1K HDRIs (small ~1.5 MB each, massive lighting quality boost)
POLYHAVEN_HDRIS = {
    "day_clear": "kloofendal_48d_partly_cloudy_puresky",
    "golden_sunset": "sunflowers_puresky",
    "golden_urban": "sunset_jhbcentral",
    "night_starry": "dikhololo_night",
    "overcast_soft": "kloofendal_overcast_puresky",
    "warm_indoor": "brown_photostudio_02",
}

# Curated Poly Haven CC0 1K PBR texture sets (diffuse + nor_gl + rough)
POLYHAVEN_TEXTURES = {
    "cobblestone": "cobblestone_floor_08",
    "wood_planks": "wood_planks",
    "plaster_wall": "painted_plaster_wall",
    "grass_ground": "forest_leaves_02",
    "asphalt_road": "asphalt_02",
    "brick_wall": "red_brick",
}

# Official KenneyNL GitHub CC0 3D Starter Kits (direct zipballs containing crisp .glb models)
KENNEY_GITHUB_KITS = {
    "city-builder": "https://github.com/KenneyNL/Starter-Kit-City-Builder/archive/refs/heads/main.zip",
    "racing-vehicles": "https://github.com/KenneyNL/Starter-Kit-Racing/archive/refs/heads/main.zip",
    "platformer-nature": "https://github.com/KenneyNL/Starter-Kit-3D-Platformer/archive/refs/heads/main.zip",
}

# Keywords for selecting curated lightweight CC0 1K 3D models (.blend/.gltf) from Poly Haven API
POLYHAVEN_MODEL_KEYWORDS = (
    "table",
    "chair",
    "bench",
    "lamp",
    "plant",
    "tree",
    "rock",
    "barrel",
    "crate",
    "sign",
)


def http_get_json(url: str) -> dict:
    if CURL_BIN:
        res = subprocess.run(
            [CURL_BIN, "-fsSL", "--connect-timeout", "8", "--max-time", "18", "-A", USER_AGENT, url],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            raise RuntimeError(res.stderr.strip() or f"curl exit {res.returncode}")
        return json.loads(res.stdout)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=18) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        print(f"  [skip] {dest.name} already exists", flush=True)
        return True
    if CURL_BIN:
        res = subprocess.run(
            [CURL_BIN, "-fsSL", "--connect-timeout", "8", "--max-time", "45", "-A", USER_AGENT, url, "-o", str(dest)],
            capture_output=True,
            text=True,
        )
        if res.returncode == 0 and dest.exists() and dest.stat().st_size > 1024:
            print(f"  [ok]   {dest.name} ({dest.stat().st_size // 1024} KB)", flush=True)
            return True
        print(f"  [warn] failed {url}: {(res.stderr or '').strip()[:120]}", flush=True)
    else:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=45) as resp, open(dest, "wb") as dst:
                shutil.copyfileobj(resp, dst)
            if dest.exists() and dest.stat().st_size > 1024:
                print(f"  [ok]   {dest.name} ({dest.stat().st_size // 1024} KB)", flush=True)
                return True
        except Exception as exc:
            print(f"  [warn] failed {url}: {str(exc)[:120]}", flush=True)
    if dest.exists():
        dest.unlink(missing_ok=True)
    return False


def fetch_polyhaven_hdris() -> dict[str, str]:
    out_dir = ASSETS_ROOT / "hdri"
    out_dir.mkdir(parents=True, exist_ok=True)
    found: dict[str, str] = {}
    print("\n=== Fetching Poly Haven CC0 1K HDRIs ===")
    for alias, asset_id in POLYHAVEN_HDRIS.items():
        try:
            meta = http_get_json(f"https://api.polyhaven.com/files/{asset_id}")
            hdri_1k = meta.get("hdri", {}).get("1k", {})
            info = hdri_1k.get("hdr") or hdri_1k.get("exr")
            if not info or "url" not in info:
                print(f"  [warn] No 1k HDRI url for {asset_id}")
                continue
            ext = ".hdr" if "hdr" in hdri_1k else ".exr"
            dest = out_dir / f"{alias}{ext}"
            if download_file(info["url"], dest):
                found[alias] = str(dest.relative_to(ASSETS_ROOT)).replace("\\", "/")
        except Exception as exc:
            print(f"  [warn] HDRI {asset_id}: {exc}")
    return found


def fetch_polyhaven_textures() -> dict[str, dict[str, str]]:
    out_dir = ASSETS_ROOT / "textures"
    out_dir.mkdir(parents=True, exist_ok=True)
    found: dict[str, dict[str, str]] = {}
    print("\n=== Fetching Poly Haven CC0 1K PBR Textures ===")
    for alias, asset_id in POLYHAVEN_TEXTURES.items():
        try:
            meta = http_get_json(f"https://api.polyhaven.com/files/{asset_id}")
            tex_dir = out_dir / alias
            tex_dir.mkdir(parents=True, exist_ok=True)
            maps: dict[str, str] = {}
            for map_key, out_name in [
                ("Diffuse", "albedo"),
                ("nor_gl", "normal"),
                ("Rough", "roughness"),
            ]:
                entry = meta.get(map_key, {}).get("1k", {})
                fmt = entry.get("jpg") or entry.get("png")
                if not fmt or "url" not in fmt:
                    continue
                ext = ".jpg" if "jpg" in entry else ".png"
                dest = tex_dir / f"{out_name}{ext}"
                if download_file(fmt["url"], dest):
                    maps[out_name] = str(dest.relative_to(ASSETS_ROOT)).replace("\\", "/")
            if maps:
                found[alias] = maps
        except Exception as exc:
            print(f"  [warn] Texture {asset_id}: {exc}")
    return found


def fetch_kenney_kits() -> dict[str, list[str]]:
    out_root = ASSETS_ROOT / "3d"
    out_root.mkdir(parents=True, exist_ok=True)
    TEMP_ROOT.mkdir(parents=True, exist_ok=True)
    catalog: dict[str, list[str]] = {}
    print("\n=== Fetching Official KenneyNL GitHub CC0 3D Kits (.glb) ===", flush=True)
    for kit_slug, zip_url in KENNEY_GITHUB_KITS.items():
        kit_dir = out_root / kit_slug
        existing_glbs = sorted(kit_dir.glob("*.glb")) if kit_dir.exists() else []
        has_tex = (kit_dir / "Textures" / "colormap.png").exists()
        if len(existing_glbs) >= 5 and has_tex:
            print(f"  [skip] {kit_slug} already extracted ({len(existing_glbs)} GLBs + colormap)", flush=True)
            catalog[kit_slug] = [
                str(p.relative_to(ASSETS_ROOT)).replace("\\", "/") for p in existing_glbs
            ]
            continue

        zip_path = TEMP_ROOT / f"{kit_slug}.zip"
        if not download_file(zip_url, zip_path):
            continue

        kit_dir.mkdir(parents=True, exist_ok=True)
        extracted: list[str] = []
        try:
            with zipfile.ZipFile(zip_path, "r") as zf:
                for member in zf.infolist():
                    low = member.filename.lower()
                    if member.is_dir():
                        continue
                    if low.endswith(".glb"):
                        target = kit_dir / Path(member.filename).name
                        with zf.open(member) as src, open(target, "wb") as dst:
                            shutil.copyfileobj(src, dst)
                        rel = str(target.relative_to(ASSETS_ROOT)).replace("\\", "/")
                        if rel not in extracted:
                            extracted.append(rel)
                    elif low.endswith((".png", ".jpg")) and ("texture" in low or "colormap" in low):
                        tex_dir = kit_dir / "Textures"
                        tex_dir.mkdir(parents=True, exist_ok=True)
                        target = tex_dir / Path(member.filename).name
                        with zf.open(member) as src, open(target, "wb") as dst:
                            shutil.copyfileobj(src, dst)
            extracted.sort()
            if extracted:
                catalog[kit_slug] = extracted
                print(f"  [ok]   Extracted {len(extracted)} .glb models into 3d/{kit_slug}/", flush=True)
        except Exception as exc:
            print(f"  [warn] Zip extract failed for {kit_slug}: {exc}", flush=True)
        finally:
            zip_path.unlink(missing_ok=True)

    # Also fetch 8 curated lightweight CC0 1K glTF props directly from Poly Haven API
    print("\n=== Fetching Poly Haven CC0 1K 3D Props (.gltf) ===", flush=True)
    ph_dir = out_root / "polyhaven-props"
    ph_dir.mkdir(parents=True, exist_ok=True)
    ph_models: list[str] = []
    try:
        all_models = http_get_json("https://api.polyhaven.com/assets?type=models")
        picked: list[str] = []
        for kw in POLYHAVEN_MODEL_KEYWORDS:
            for mid in sorted(all_models.keys()):
                if kw in mid.lower() and mid not in picked:
                    picked.append(mid)
                    break
            if len(picked) >= 8:
                break

        for mid in picked:
            mdir = ph_dir / mid
            gltf_dest = mdir / f"{mid}.gltf"
            if gltf_dest.exists() and gltf_dest.stat().st_size > 500:
                ph_models.append(str(gltf_dest.relative_to(ASSETS_ROOT)).replace("\\", "/"))
                print(f"  [skip] {mid}.gltf already exists", flush=True)
                continue
            files = http_get_json(f"https://api.polyhaven.com/files/{mid}")
            g1k = files.get("gltf", {}).get("1k", {}).get("gltf")
            if not g1k or "url" not in g1k:
                continue
            mdir.mkdir(parents=True, exist_ok=True)
            if not download_file(g1k["url"], gltf_dest):
                continue
            # Download included bin + 1k texture dependencies referenced by the gltf
            ok_deps = True
            for rel_dep, dep_info in (g1k.get("include") or {}).items():
                dep_url = dep_info.get("url")
                if dep_url:
                    if not download_file(dep_url, mdir / rel_dep):
                        ok_deps = False
            if ok_deps:
                ph_models.append(str(gltf_dest.relative_to(ASSETS_ROOT)).replace("\\", "/"))
    except Exception as exc:
        print(f"  [warn] Poly Haven models fetch: {exc}", flush=True)

    if ph_models:
        catalog["polyhaven-props"] = sorted(ph_models)

    return catalog


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Download curated CC0 1K HDRIs & PBR textures (Poly Haven) and CC0 3D kits "
            "(KenneyNL + Poly Haven) into _workspace/assets/ and write CATALOG.json."
        )
    )
    parser.parse_args(argv)

    # Fast fail if outbound HTTPS is unavailable
    try:
        http_get_json("https://api.polyhaven.com/types")
    except Exception as exc:
        print(f"[error] Network unavailable: {exc}", file=sys.stderr)
        return 1

    hdris = fetch_polyhaven_hdris()
    textures = fetch_polyhaven_textures()
    models = fetch_kenney_kits()

    catalog = {
        "license": "CC0 1.0 Universal (Poly Haven + Kenney)",
        "assets_root": str(ASSETS_ROOT.relative_to(WORKSPACE_ROOT)).replace("\\", "/"),
        "hdri": hdris,
        "textures": textures,
        "models_3d": models,
        "counts": {
            "hdri": len(hdris),
            "textures": len(textures),
            "model_kits": len(models),
            "total_glb_models": sum(len(v) for v in models.values()),
        },
    }

    catalog_path = ASSETS_ROOT / "CATALOG.json"
    catalog_path.write_text(json.dumps(catalog, indent=2), encoding="utf-8")
    shutil.rmtree(TEMP_ROOT, ignore_errors=True)
    print(f"\n[done] Wrote {catalog_path}")
    print(json.dumps(catalog["counts"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
