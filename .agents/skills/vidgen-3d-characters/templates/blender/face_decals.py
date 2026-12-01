"""
VidGen 3D — High-DPI Transparent Face Decal PNG Generator (PIL, 512x512).
Renders crisp vector-style cartoon eyes, brows, mouths, sclera, rosy blush, freckles,
mustache, glasses/goggles, and sweat drops onto transparent PNGs for Blender UV decals
so 3D skin shading and 3D hat shadows remain rich underneath.
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

EXPRESSIONS = (
    "neutral",
    "smug",
    "grin",
    "laughing",
    "deadpan",
    "shocked",
    "panicked-iris",
    "angry-teeth",
    "annoyed",
    "sleepy",
    "happy-arcs",
    "skeptical",
    "determined",
    "cringing",
    "holding-nose",
    "yelling",
    "sad",
    "blinking",
)

INK = (24, 14, 22, 255)
WHITE = (252, 250, 248, 255)
MOUTH_DARK = (48, 22, 28, 255)
TONGUE = (224, 102, 102, 255)
BLUSH_PEACH = (246, 128, 92, 115)
BLUSH_IVORY = (240, 148, 152, 95)
SWEAT = (118, 214, 248, 235)
GOLD = (226, 178, 66, 255)


def render_face_decal_png(
    out_path: Path,
    expression: str = "neutral",
    skin_style: str = "peach-tube",
    blush: bool = True,
    freckles: bool = False,
    mustache: bool = False,
    glasses: bool = False,
    goggles: bool = False,
    sweat_drop: bool = False,
    size: int = 512,
) -> Path:
    """Render a transparent 512x512 cartoon face decal PNG for Blender Principled BSDF."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    s = size / 512.0

    def pt(x: float, y: float) -> tuple[float, float]:
        return (x * s, y * s)

    # 1. Soft rosy cheek blush
    if blush:
        bc = BLUSH_PEACH if skin_style == "peach-tube" else BLUSH_IVORY
        d.ellipse([pt(102, 266), pt(178, 310)], fill=bc)
        d.ellipse([pt(334, 266), pt(410, 310)], fill=bc)

    if freckles:
        for fx, fy in ((134, 284), (154, 296), (126, 300), (358, 284), (378, 296), (386, 300)):
            d.ellipse([pt(fx - 4, fy - 4), pt(fx + 4, fy + 4)], fill=(155, 86, 48, 180))

    # 2. Eyes (bold & crisp for mobile readability)
    use_sclera = skin_style == "peach-tube" or expression in ("shocked", "panicked-iris", "skeptical", "angry-teeth")
    for side, cx in ((-1, 188), (1, 324)):
        cy = 226
        if expression == "happy-arcs":
            d.arc([pt(cx - 32, cy - 20), pt(cx + 32, cy + 24)], start=190, end=350, fill=INK, width=int(12 * s))
        elif expression == "blinking" or expression == "sleepy":
            d.line([pt(cx - 30, cy + 2), pt(cx + 30, cy + 2)], fill=INK, width=int(11 * s))
        elif expression == "cringing" or expression == "laughing":
            if side < 0:
                d.line([pt(cx - 26, cy - 18), pt(cx + 22, cy), pt(cx - 26, cy + 18)], fill=INK, width=int(11 * s), joint="curve")
            else:
                d.line([pt(cx + 26, cy - 18), pt(cx - 22, cy), pt(cx + 26, cy + 18)], fill=INK, width=int(11 * s), joint="curve")
        elif use_sclera:
            rx = 32 if expression in ("shocked", "panicked-iris") else 28
            ry = 34 if expression in ("shocked", "panicked-iris") else 30
            d.ellipse([pt(cx - rx, cy - ry), pt(cx + rx, cy + ry)], fill=WHITE, outline=INK, width=int(8 * s))
            pr = 8 if expression == "panicked-iris" else 13
            px = cx + (7 if expression == "skeptical" else 0)
            d.ellipse([pt(px - pr, cy - pr), pt(px + pr, cy + pr)], fill=INK)
            # Half-lidded top cut for smug/skeptical/annoyed
            if expression in ("smug", "annoyed", "deadpan", "skeptical"):
                lid_y = cy - 6 if (expression != "skeptical" or side < 0) else cy - 18
                d.rectangle([pt(cx - rx - 3, cy - ry - 5), pt(cx + rx + 3, lid_y)], fill=(0, 0, 0, 0))
                d.line([pt(cx - rx, lid_y), pt(cx + rx, lid_y)], fill=INK, width=int(10 * s))
        else:
            d.ellipse([pt(cx - 18, cy - 20), pt(cx + 18, cy + 20)], fill=INK)

    # 3. Expressive Brows
    if expression in ("angry-teeth", "determined"):
        d.line([pt(148, 174), pt(222, 196)], fill=INK, width=int(12 * s))
        d.line([pt(364, 174), pt(290, 196)], fill=INK, width=int(12 * s))
    elif expression in ("sad", "panicked-iris"):
        d.line([pt(152, 192), pt(220, 172)], fill=INK, width=int(10 * s))
        d.line([pt(360, 192), pt(292, 172)], fill=INK, width=int(10 * s))
    elif expression == "skeptical":
        d.line([pt(154, 186), pt(222, 186)], fill=INK, width=int(10 * s))
        d.arc([pt(288, 158), pt(360, 196)], start=190, end=350, fill=INK, width=int(10 * s))
    elif expression == "shocked":
        d.arc([pt(154, 158), pt(222, 190)], start=190, end=350, fill=INK, width=int(10 * s))
        d.arc([pt(290, 158), pt(358, 190)], start=190, end=350, fill=INK, width=int(10 * s))

    # 4. Mouths
    my = 330
    if expression in ("grin", "laughing"):
        d.chord([pt(194, my - 24), pt(318, my + 48)], start=0, end=180, fill=MOUTH_DARK, outline=INK, width=int(9 * s))
        d.rectangle([pt(208, my - 12), pt(304, my + 6)], fill=WHITE)
        d.arc([pt(218, my + 18), pt(294, my + 44)], start=180, end=360, fill=TONGUE, width=int(12 * s))
    elif expression in ("happy-arcs", "neutral", "smug"):
        dx = 14 if expression == "smug" else 0
        d.arc([pt(210 + dx, my - 20), pt(302 + dx, my + 28)], start=15, end=165, fill=INK, width=int(11 * s))
    elif expression in ("angry-teeth", "cringing"):
        d.rounded_rectangle([pt(196, my - 16), pt(316, my + 30)], radius=14 * s, fill=WHITE, outline=INK, width=int(9 * s))
        d.line([pt(198, my + 7), pt(314, my + 7)], fill=INK, width=int(6 * s))
        for vx in (226, 256, 286):
            d.line([pt(vx, my - 14), pt(vx, my + 28)], fill=INK, width=int(6 * s))
    elif expression in ("shocked", "yelling"):
        rx = 32 if expression == "shocked" else 40
        ry = 36 if expression == "shocked" else 42
        d.ellipse([pt(256 - rx, my - ry + 8), pt(256 + rx, my + ry + 8)], fill=MOUTH_DARK, outline=INK, width=int(9 * s))
    elif expression in ("panicked-iris", "sad", "holding-nose"):
        d.arc([pt(210, my), pt(302, my + 40)], start=195, end=345, fill=INK, width=int(11 * s))
    else:
        # deadpan / skeptical / annoyed / sleepy
        d.line([pt(210, my + 6), pt(302, my + 2)], fill=INK, width=int(10 * s))

    # 5. Optional Accessories
    if mustache:
        d.polygon([pt(256, 294), pt(204, 286), pt(170, 308), pt(218, 314), pt(256, 308)], fill=INK)
        d.polygon([pt(256, 294), pt(308, 286), pt(342, 308), pt(294, 314), pt(256, 308)], fill=INK)

    if glasses or goggles:
        fill_col = (28, 34, 48, 185) if goggles else (220, 240, 255, 72)
        frame_col = GOLD if goggles else INK
        for cx in (188, 324):
            d.ellipse([pt(cx - 42, 184), pt(cx + 42, 268)], fill=fill_col, outline=frame_col, width=int(9 * s))
        d.line([pt(230, 224), pt(282, 224)], fill=frame_col, width=int(9 * s))

    if sweat_drop:
        d.polygon([pt(396, 146), pt(376, 192), pt(416, 192)], fill=SWEAT)
        d.ellipse([pt(376, 174), pt(416, 214)], fill=SWEAT, outline=INK, width=int(6 * s))

    img.save(out_path)
    return out_path


if __name__ == "__main__":
    import argparse
    import json

    p = argparse.ArgumentParser(description="Generate a 512x512 transparent cartoon face decal PNG.")
    p.add_argument("--out", required=True)
    p.add_argument("--expression", default="neutral")
    p.add_argument("--skin-style", default="peach-tube")
    p.add_argument("--kwargs-json", default="{}")
    args = p.parse_args()
    extra = json.loads(args.kwargs_json)
    render_face_decal_png(Path(args.out), expression=args.expression, skin_style=args.skin_style, **extra)

