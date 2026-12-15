#!/usr/bin/env python3
"""Builds the optimized WebP images of the app from the raw output of the image models.

Spec: .specs/sprint-i2/spec.md, section 2 (pipeline) and 3 (nine-slice). Runbook: docs/runbooks/art-assets.md.

Run from the repository root (needs Python 3, Pillow 12.2.0 and NumPy 2.4.3; nothing else):

    python -I tools/art/build_ui_assets.py [--source-dir DIR] [--only FILE] [--preview DIR]

  --source-dir  folder with the raw images (default docs/arte/i2, ignored by git). In a git worktree the
                raw images are not there: point to the docs/arte/i2 of the main checkout.
  --only FILE   process just this entry of provenance.json (its "file", e.g. ui/frame.webp); repeatable.
  --preview DIR write PNGs to inspect the result (leather mosaic, nine-slice pieces assembled at three
                sizes on dark and light backgrounds, icon and brand sheets). Never inside the repository.

Reads apps/web/src/assets/provenance.json (what to build and with which parameters), checks the sha256
of every raw image, writes the WebP files next to it and writes back the values it measures (final size
and nine-slice values) into the same json. The output is deterministic for a given Pillow version.
Exit code 1 when a raw image does not match its sha256, a field is missing or the budget is exceeded.

Processing order of each entry (spec 2.5): crop, defringe, trim, compact, tile, fit, resize, encode.

The browser icons (spec 8) are entries whose "file" starts with "../../public/" (favicon.ico and
apple-touch-icon.png). They are built from the same raw image and the same json, by `build_icon`.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
import PIL
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = ROOT / "apps" / "web" / "src" / "assets"
PUBLIC_PREFIX = "../../public/"  # "file" of the browser icons: apps/web/public, next to src/
PROVENANCE = ASSETS_DIR / "provenance.json"
DEFAULT_SOURCE_DIR = ROOT / "docs" / "arte" / "i2"

# Spec 2.3 + S1 DP-12 (keep in sync with apps/web/src/assets/assets.test.ts).
BUDGET_BYTES = {"ui": 40 * 1024, "icons": 12 * 1024, "brand": 60 * 1024, "scene": 260 * 1024}
BUDGET_BYTES_FILE = {
    "ui/leather.webp": 60 * 1024,
    "scene/title-layer-sky.webp": 110 * 1024,
    "scene/title-layer-hills.webp": 80 * 1024,
    "scene/title-layer-keep.webp": 150 * 1024,
    "scene/title-layer-foreground.webp": 130 * 1024,
}
BUDGET_SCENE_LAYERS = 420 * 1024  # S1 DP-12: sum of the 4 parallax layers <= 420 KB
BUDGET_TOTAL = 1_200_000  # 1.2 MB
# The browser icons are served from public/ with `no-cache` (not hashed), so they stay small.
BUDGET_BYTES_ICON = {"favicon.ico": 16 * 1024, "apple-touch-icon.png": 64 * 1024}
ALPHA_FLOOR = 16  # alpha below this becomes 0 (spec 2.5, step 3)
BLEED_ITERATIONS = 10
WIDTH_LIMIT = 100  # Biome line width, used when writing the json back

REQUIRED = ("file", "kind", "source", "sourceSha256", "prompt", "model", "generatedAt", "approvedAt")


class BuildError(Exception):
    pass


# ----------------------------------------------------------------------------------------------
# Image helpers
# ----------------------------------------------------------------------------------------------


def to_array(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGBA"), dtype=np.uint8).copy()


def to_image(arr: np.ndarray) -> Image.Image:
    return Image.fromarray(np.ascontiguousarray(arr.clip(0, 255).astype(np.uint8)), "RGBA")


def alpha_bbox(arr: np.ndarray, min_run: int = 1) -> tuple[int, int, int, int]:
    """Bounding box (x0, y0, x1, y1) of the pixels with alpha > 0. Rows and columns with fewer than
    `min_run` such pixels are ignored (isolated specks at the edge of the raw images)."""
    mask = arr[..., 3] > 0
    cols = np.where(mask.sum(0) >= min_run)[0]
    rows = np.where(mask.sum(1) >= min_run)[0]
    if cols.size == 0 or rows.size == 0:
        raise BuildError("the image has no opaque pixel")
    return int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1


def chroma_key_magenta(arr: np.ndarray) -> np.ndarray:
    """Extracts alpha from a pure #FF00FF magenta background and removes JPEG magenta spill.

    In the Searud warm earth/ink palette (art bible 2.3), no foreground pixel has B > G + 4 while
    R > G + 4; pure magenta has min(R, B) - G = 255. Any pixel with magenta spill is seeded with
    warm ink (#0e0a08) and marked non-solid so `defringe` bleeds solid neighbors over the edge,
    preventing both pink halos and green unmixing artifacts on thin 1 px twigs."""
    rgba = arr.astype(np.float32).copy()
    r, g, b = rgba[..., 0], rgba[..., 1], rgba[..., 2]
    mag_excess = np.minimum(r, b) - g
    alpha = np.clip((110.0 - mag_excess) / (110.0 - 12.0), 0.0, 1.0) * 255.0
    spill = (mag_excess > 4.0) | ((b > g + 4.0) & (r > g + 4.0))
    alpha = np.where(spill, np.minimum(alpha, 235.0), alpha)
    alpha = np.where(alpha < 20.0, 0.0, alpha)
    out = np.stack([r, g, b, alpha], axis=-1).clip(0, 255).astype(np.uint8)
    out[spill, 0] = 14
    out[spill, 1] = 10
    out[spill, 2] = 8
    cleaned = defringe(out)
    # Final warm-palette clamp on any residual border pixel with B > G and R > G.
    cr, cg, cb = cleaned[..., 0], cleaned[..., 1], cleaned[..., 2]
    residual = (cb > cg) & (cr > cg) & (cleaned[..., 3] > 0)
    cleaned[..., 2] = np.where(residual, cg, cb)
    return cleaned


def defringe(arr: np.ndarray) -> np.ndarray:
    """Spec 2.5, step 3: alpha under 16 becomes 0 and every pixel that is not solid takes the color of
    the nearest solid neighbor (color bleed), so the background that leaks into the edge is gone."""
    out = arr.copy()
    alpha = out[..., 3]
    alpha[alpha < ALPHA_FLOOR] = 0
    solid = alpha > 240
    rgb = out[..., :3].astype(np.float32)
    height, width = alpha.shape
    known = solid.copy()
    for _ in range(BLEED_ITERATIONS):
        if known.all():
            break
        weight = known.astype(np.float32)
        padded_rgb = np.pad(rgb * weight[..., None], ((1, 1), (1, 1), (0, 0)))
        padded_w = np.pad(weight, 1)
        total = np.zeros_like(rgb)
        count = np.zeros(weight.shape, np.float32)
        for dy in range(3):
            for dx in range(3):
                if dy == 1 and dx == 1:
                    continue
                total += padded_rgb[dy : dy + height, dx : dx + width]
                count += padded_w[dy : dy + height, dx : dx + width]
        fresh = (~known) & (count > 0)
        # Pixels that are not solid and not reached yet keep their color; only the first ring that
        # touches a solid pixel is replaced, and `known` grows so the next rings follow.
        rgb[fresh] = total[fresh] / count[fresh][:, None]
        known |= fresh
    # Pixels with partial alpha that are NOT solid take the bled color; solid pixels stay untouched.
    out[..., :3] = np.where(solid[..., None], out[..., :3], rgb.round().astype(np.uint8))
    return out


def resize_rgba(arr: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """Lanczos. Pillow premultiplies the alpha of RGBA images when resizing, so the edge does not darken."""
    return to_array(to_image(arr).resize(size, Image.LANCZOS))


def paste(canvas: np.ndarray, piece: np.ndarray, x: int, y: int) -> None:
    canvas[y : y + piece.shape[0], x : x + piece.shape[1]] = piece


def fit_square(arr: np.ndarray, size: int, margin: int = 0) -> np.ndarray:
    """A transparent size x size canvas with the picture reduced to fit inside the margin, centered."""
    inner = size - 2 * margin
    h, w = arr.shape[:2]
    k = inner / max(h, w)
    small = resize_rgba(arr, (max(1, round(w * k)), max(1, round(h * k))))
    canvas = np.zeros((size, size, 4), np.uint8)
    paste(canvas, small, (size - small.shape[1]) // 2, (size - small.shape[0]) // 2)
    return canvas


def tile_across(tile: np.ndarray, count: int, axis: int) -> np.ndarray:
    return np.concatenate([tile] * count, axis=axis)


# ----------------------------------------------------------------------------------------------
# Nine-slice: compact (spec 3.3)
# ----------------------------------------------------------------------------------------------


def compact(arr: np.ndarray, params: dict) -> tuple[np.ndarray, dict]:
    """Rewrites the piece as corner + N periods + corner (spec 3.3) with a flat middle.

    All coordinates in `params` are in pixels of the image after crop (before trim). The grid of the
    result is 3x3: the middle column is N * tile.top.length wide and the middle row N * tile.left.length
    tall. Returns the new image and the sizes of the grid (left, middle, right, top, middle, bottom).
    """
    periods = int(params.get("periods", 1))
    cut = params["cut"]
    tile = params["tile"]
    # `bounds` pins the outer box (several pieces of one sheet must end up with the same grid).
    x0, y0, x1, y1 = params.get("bounds") or alpha_bbox(arr)
    cl, cr, ct, cb = cut["left"], cut["right"], cut["top"], cut["bottom"]
    if not (x0 < cl < cr < x1 and y0 < ct < cb < y1):
        raise BuildError("cut lines are outside the piece")

    mid_w = tile["top"]["length"]  # the period of the top edge rules the middle column
    mid_h = tile["left"]["length"]  # the period of the left edge rules the middle row
    left_w, right_w = cl - x0, x1 - cr
    top_h, bottom_h = ct - y0, y1 - cb

    def source(spec: dict) -> int:
        # A tile is one period of the edge. `from` (optional) takes it from another period with the same
        # phase, e.g. a clean one, when the period next to the corner has a crack or a stain.
        return spec.get("from", spec["start"])

    def horizontal(spec: dict, rows: slice) -> np.ndarray:
        part = arr[rows, source(spec) : source(spec) + spec["length"]]
        if spec["length"] != mid_w:  # top and bottom periods differ by a few percent: resample
            part = resize_rgba(part, (mid_w, part.shape[0]))
        return tile_across(part, periods, 1)

    def vertical(spec: dict, cols: slice) -> np.ndarray:
        part = arr[source(spec) : source(spec) + spec["length"], cols]
        if spec["length"] != mid_h:
            part = resize_rgba(part, (part.shape[1], mid_h))
        return tile_across(part, periods, 0)

    total_w = left_w + periods * mid_w + right_w
    total_h = top_h + periods * mid_h + bottom_h
    canvas = np.zeros((total_h, total_w, 4), np.uint8)

    # Corners.
    paste(canvas, arr[y0:ct, x0:cl], 0, 0)
    paste(canvas, arr[y0:ct, cr:x1], left_w + periods * mid_w, 0)
    paste(canvas, arr[cb:y1, x0:cl], 0, top_h + periods * mid_h)
    paste(canvas, arr[cb:y1, cr:x1], left_w + periods * mid_w, top_h + periods * mid_h)
    # Edges.
    paste(canvas, horizontal(tile["top"], slice(y0, ct)), left_w, 0)
    paste(canvas, horizontal(tile["bottom"], slice(cb, y1)), left_w, top_h + periods * mid_h)
    paste(canvas, vertical(tile["left"], slice(x0, cl)), 0, top_h)
    paste(canvas, vertical(tile["right"], slice(cr, x1)), left_w + periods * mid_w, top_h)
    # Middle: flat color (median of the original middle) or transparent.
    if params.get("fill", "median") == "median":
        inner = arr[ct:cb, cl:cr].reshape(-1, 4)
        inner = inner[inner[:, 3] == 255]
        color = np.median(inner, axis=0).astype(np.uint8)
    else:
        color = np.zeros(4, np.uint8)
    canvas[top_h : top_h + periods * mid_h, left_w : left_w + periods * mid_w] = color
    heal = int(params.get("heal", 10))
    if heal > 0:
        xs = [left_w + k * mid_w for k in range(periods + 1)]
        ys = [top_h + k * mid_h for k in range(periods + 1)]
        heal_seams(canvas, xs, (0, top_h), heal, axis=1)
        heal_seams(canvas, xs, (top_h + periods * mid_h, total_h), heal, axis=1)
        heal_seams(canvas, ys, (0, left_w), heal, axis=0)
        heal_seams(canvas, ys, (left_w + periods * mid_w, total_w), heal, axis=0)
    grid = {
        "left": left_w,
        "middleX": periods * mid_w,
        "right": right_w,
        "top": top_h,
        "middleY": periods * mid_h,
        "bottom": bottom_h,
    }
    return canvas, {**grid, "originY": y0}


def heal_seams(canvas: np.ndarray, seams: list[int], band: tuple[int, int], reach: int, axis: int) -> None:
    """Softens the brightness step at the joints of an edge strip (corner|tile, tile|tile, tile|corner).

    Pieces taken from different places of the raw image do not match exactly where they touch. For each
    seam, the difference between the two sides is measured row by row and split in half, spread linearly
    over `reach` pixels on each side. Only the slow component changes, so rivets, cracks and outlines keep
    their detail. `axis` 1 = seams are vertical lines (top and bottom strips), 0 = horizontal lines.
    `band` is the span of rows (axis 1) or columns (axis 0) of the strip."""
    view = canvas if axis == 1 else canvas.transpose(1, 0, 2)  # a view: writes reach the canvas
    lo, hi = band
    window = 6
    for seam in seams:
        gaps = [abs(seam - other) for other in seams if other != seam]
        r = min(reach, max(1, min(gaps) // 3)) if gaps else reach  # never reach past a third of a tile
        a = view[lo:hi, seam - window : seam].astype(np.float32)
        b = view[lo:hi, seam : seam + window].astype(np.float32)
        valid = (a[..., 3] == 255).all(1) & (b[..., 3] == 255).all(1)
        delta = np.where(valid[:, None], b[..., :3].mean(1) - a[..., :3].mean(1), 0.0)
        kernel = np.ones(7) / 7  # the correction must not streak from row to row
        weight = np.convolve(valid.astype(np.float32), kernel, mode="same")
        delta = np.stack([np.convolve(delta[:, c], kernel, mode="same") for c in range(3)], 1)
        delta = delta / np.maximum(weight, 1e-6)[:, None] * valid[:, None]
        for d in range(r):
            ramp = 1 - (d + 0.5) / r
            for col, sign in ((seam - 1 - d, 1), (seam + d, -1)):
                px = view[lo:hi, col]
                opaque = (px[:, 3] == 255)[:, None]
                moved = (px[:, :3].astype(np.float32) + sign * delta / 2 * ramp).clip(0, 255).round()
                px[:, :3] = np.where(opaque, moved, px[:, :3]).astype(np.uint8)


# ----------------------------------------------------------------------------------------------
# Leather: seamless tile (spec 2.5, step 6)
# ----------------------------------------------------------------------------------------------


def make_tileable(rgb: np.ndarray, blend: float) -> np.ndarray:
    """tile = img * w + roll(img, w/2, h/2) * (1 - w), with w = 1 in the middle and 0 at the borders.

    The original seam lands in the middle of the shifted copy, where its weight is 0; the borders of the
    result come from the shifted copy, which is continuous there. `blend` (0..1) is the width of the
    soft transition as a fraction of half the side."""
    height, width = rgb.shape[:2]
    shifted = np.roll(rgb, (height // 2, width // 2), axis=(0, 1)).astype(np.float32)

    def ramp(n: int) -> np.ndarray:
        t = np.abs((np.arange(n) + 0.5) / n * 2 - 1)  # 1 at the borders, 0 in the middle
        edge = 1 - blend
        s = np.clip((t - edge) / blend, 0, 1) if blend > 0 else (t > edge).astype(float)
        return 1 - (s * s * (3 - 2 * s))  # smoothstep: 1 in the middle, 0 at the borders

    w = np.minimum(ramp(height)[:, None], ramp(width)[None, :])  # 0 near any border
    w = w[..., None].astype(np.float32)
    return (rgb.astype(np.float32) * w + shifted * (1 - w)).round().astype(np.uint8)


# ----------------------------------------------------------------------------------------------
# Entry processing
# ----------------------------------------------------------------------------------------------


def sha256_of(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_source(entry: dict, source_dir: Path) -> Image.Image:
    path = source_dir / entry["source"]
    if not path.is_file():
        raise BuildError(f"{entry['file']}: raw image not found: {path}")
    found = sha256_of(path)
    if found != entry["sourceSha256"]:
        raise BuildError(
            f"{entry['file']}: sha256 of {entry['source']} does not match provenance.json "
            f"(expected {entry['sourceSha256']}, found {found})"
        )
    img = Image.open(path)
    img.load()
    return img


def relative_luminance_p95(arr: np.ndarray) -> tuple[float, int]:
    """95th percentile of the WCAG relative luminance (0..1) and of the 8-bit luma of an RGB array."""
    srgb = arr[..., :3].astype(np.float64) / 255
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    lum = 0.2126 * linear[..., 0] + 0.7152 * linear[..., 1] + 0.0722 * linear[..., 2]
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    return float(np.percentile(lum, 95)), int(round(float(np.percentile(luma, 95))))


def process(entry: dict, source_dir: Path) -> tuple[Image.Image, dict]:
    """Returns the final image and the measured values ({"slice": {...}, "width": w, "height": h})."""
    proc = entry.setdefault("processing", {})
    measured: dict = {}
    img = load_source(entry, source_dir)
    arr = to_array(img)

    if proc.get("crop"):
        x0, y0, x1, y1 = proc["crop"]
        arr = arr[y0:y1, x0:x1]
    if proc.get("chromaKey") == "magenta":
        arr = chroma_key_magenta(arr)
    if proc.get("defringe"):
        arr = defringe(arr)
    trim = proc.get("trim")
    if trim is not None:
        x0, y0, x1, y1 = alpha_bbox(arr, min_run=5)
        m = int(trim)
        h, w = arr.shape[:2]
        arr = arr[max(0, y0 - m) : min(h, y1 + m), max(0, x0 - m) : min(w, x1 + m)]

    grid = None
    if proc.get("compact"):
        if trim is not None:
            raise BuildError(f"{entry['file']}: compact uses coordinates after crop; do not combine it with trim")
        arr, grid = compact(arr, proc["compact"])

    if proc.get("tile"):
        rgb = make_tileable(arr[..., :3], float(proc["tile"].get("blend", 0.5)))
        arr = np.dstack([rgb, np.full(rgb.shape[:2], 255, np.uint8)])
        measured["luminanceP95"] = relative_luminance_p95(arr)

    fit = proc.get("fit")
    if fit:  # square canvas with the picture centered and a margin (icons)
        arr = fit_square(arr, int(fit["size"]), int(fit.get("margin", 0)))
    else:
        resize = proc.get("resize") or {}
        h, w = arr.shape[:2]
        if grid is not None and "scale" in resize:
            s = float(resize["scale"])
            sizes = {k: max(1, round(v * s)) for k, v in grid.items() if k != "originY"}
            width = sizes["left"] + sizes["middleX"] + sizes["right"]
            height = sizes["top"] + sizes["middleY"] + sizes["bottom"]
            measured["slice"] = {
                "top": sizes["top"],
                "right": sizes["right"],
                "bottom": sizes["bottom"],
                "left": sizes["left"],
            }
            measured["tile"] = {"x": sizes["middleX"], "y": sizes["middleY"]}
            band = proc.get("titleBand")  # rows of the raw image (after crop) where the title sits
            if band:
                k = sizes["top"] / grid["top"]  # the top row is resampled as a whole
                top = round((band["top"] - grid["originY"]) * k)
                measured["titleBand"] = {
                    "top": top,
                    "height": round((band["bottom"] - grid["originY"]) * k) - top,
                }
        elif "scale" in resize:
            width, height = round(w * float(resize["scale"])), round(h * float(resize["scale"]))
        elif "maxSide" in resize:
            k = int(resize["maxSide"]) / max(h, w)
            width, height = max(1, round(w * k)), max(1, round(h * k))
        else:
            width, height = w, h
        if (width, height) != (w, h):
            arr = resize_rgba(arr, (width, height))

    measured["width"], measured["height"] = int(arr.shape[1]), int(arr.shape[0])
    has_alpha = bool((arr[..., 3] < 255).any())
    out = to_image(arr)
    return (out if has_alpha else out.convert("RGB")), measured


def encode(img: Image.Image, proc: dict) -> bytes:
    buffer = io.BytesIO()
    options = {"quality": int(proc["quality"]), "method": 6}
    if img.mode == "RGBA":
        options["alpha_quality"] = int(proc.get("alphaQuality", 90))
    img.save(buffer, "WEBP", **options)
    return buffer.getvalue()


# ----------------------------------------------------------------------------------------------
# Browser icons: favicon.ico and apple-touch-icon.png (spec 8)
# ----------------------------------------------------------------------------------------------

LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def is_icon(entry: dict) -> bool:
    return entry["file"].startswith(PUBLIC_PREFIX)


def hexagon_alpha(width: int, height: int, supersample: int = 4) -> np.ndarray:
    """Alpha (uint8) of the pointy-top hexagon that touches the four sides of a width x height box,
    antialiased by supersampling (the raw emblem is a hexagon of this shape, so a crop box is also
    the box of the hexagon)."""
    w, h = width * supersample, height * supersample
    right, bottom = w - 1, h - 1
    mask = Image.new("L", (w, h), 0)
    corners = [(right / 2, 0), (right, bottom / 4), (right, bottom * 3 / 4)]
    corners += [(right / 2, bottom), (0, bottom * 3 / 4), (0, bottom / 4)]
    ImageDraw.Draw(mask).polygon(corners, fill=255)
    return np.asarray(mask.resize((width, height), Image.BOX), dtype=np.uint8).copy()


def apply_curve(arr: np.ndarray, curve: dict) -> np.ndarray:
    """The levels curve of spec 8: an S-curve on the luminance, so the dark ink lines sink and the
    stone lifts, plus a saturation boost. The three channels are scaled by the same ratio, which keeps
    the hue. `pivot` is the luminance (0..1) that stays in the middle, `strength` is the slope of the
    sigmoid and `saturation` above 1 saturates (the rune gets hotter)."""
    pivot, strength = float(curve["pivot"]), float(curve["strength"])
    saturation = float(curve.get("saturation", 1.0))
    rgb = arr[..., :3].astype(np.float32) / 255
    lum = (rgb * LUMA).sum(-1, keepdims=True)

    def sigmoid(x):
        return 1 / (1 + np.exp(-strength * (x - pivot)))

    low, high = sigmoid(np.float32(0)), sigmoid(np.float32(1))
    target = (sigmoid(lum) - low) / (high - low)
    rgb = (rgb * target / np.maximum(lum, 1e-4)).clip(0, 1)
    gray = (rgb * LUMA).sum(-1, keepdims=True)
    rgb = (gray + (rgb - gray) * saturation).clip(0, 1)
    out = arr.copy()
    out[..., :3] = (rgb * 255).round().astype(np.uint8)
    return out


def icon_frame(arr: np.ndarray, spec: dict, bounds: tuple[int, int, int, int]) -> np.ndarray:
    """One square frame. `shape` "core" is the tight crop on the d20 hexagon without the iron ring of
    fine detail (`box`, in px of the raw image after defringe, includes the dark ink outline); "emblem"
    is the whole emblem. Then the curve and, if there is a `background`, the composite over it."""
    size, margin = int(spec["size"]), int(spec.get("margin", 0))
    if spec["shape"] == "core":
        x0, y0, x1, y1 = spec["box"]
        region = arr[y0:y1, x0:x1].copy()
        region[..., 3] = hexagon_alpha(x1 - x0, y1 - y0)
        frame = fit_square(region, size, margin)
    elif spec["shape"] == "emblem":
        x0, y0, x1, y1 = bounds
        frame = fit_square(arr[y0:y1, x0:x1], size, margin)
    else:
        raise BuildError(f"unknown icon shape: {spec['shape']}")
    if "curve" in spec:
        frame = apply_curve(frame, spec["curve"])
    if "background" in spec:
        red, green, blue = (int(spec["background"].lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
        base = Image.new("RGBA", (size, size), (red, green, blue, 255))
        base.alpha_composite(to_image(frame))
        frame = to_array(base)
    return frame


def build_icon(entry: dict, source_dir: Path) -> tuple[bytes, list[tuple[int, Image.Image]], dict]:
    """Returns the bytes of the file, its frames (size and image) and the measured values."""
    proc = entry["processing"]
    icon = proc["icon"]
    arr = to_array(load_source(entry, source_dir))
    if proc.get("crop"):
        x0, y0, x1, y1 = proc["crop"]
        arr = arr[y0:y1, x0:x1]
    if proc.get("chromaKey") == "magenta":
        arr = chroma_key_magenta(arr)
    if proc.get("defringe"):
        arr = defringe(arr)
    bounds = alpha_bbox(arr, min_run=5)
    frames = [to_image(icon_frame(arr, spec, bounds)) for spec in icon["frames"]]
    buffer = io.BytesIO()
    if icon["format"] == "ico":
        # One frame per size, each made on its own (Pillow would otherwise shrink the largest one).
        largest = max(frames, key=lambda frame: frame.width)
        others = [frame for frame in frames if frame is not largest]
        largest.save(buffer, "ICO", sizes=[frame.size for frame in frames], append_images=others)
    elif icon["format"] == "png":
        if len(frames) != 1:
            raise BuildError(f"{entry['file']}: a png icon has exactly one frame")
        frames[0].convert("RGB").save(buffer, "PNG", optimize=True)
    else:
        raise BuildError(f"{entry['file']}: unknown icon format: {icon['format']}")
    largest = max(frames, key=lambda frame: frame.width)
    return buffer.getvalue(), [(frame.width, frame) for frame in frames], {"width": largest.width, "height": largest.height}


# ----------------------------------------------------------------------------------------------
# Preview (spec 2.4: --preview)
# ----------------------------------------------------------------------------------------------

DARK = (4, 4, 4)
LIGHT = (201, 175, 152)


def on_background(arr: np.ndarray, color: tuple[int, int, int]) -> Image.Image:
    base = Image.new("RGBA", (arr.shape[1], arr.shape[0]), color + (255,))
    base.alpha_composite(to_image(arr))
    return base.convert("RGB")


def render_nine_slice(file_arr: np.ndarray, slc: dict, size: tuple[int, int]) -> np.ndarray:
    """Draws the piece the way `border-image` does with `round` and `fill` (borders = slice, file px)."""
    top, right, bottom, left = slc["top"], slc["right"], slc["bottom"], slc["left"]
    fh, fw = file_arr.shape[:2]
    mw, mh = fw - left - right, fh - top - bottom
    width, height = size
    out = np.zeros((height, width, 4), np.uint8)
    avail_w, avail_h = max(1, width - left - right), max(1, height - top - bottom)

    def repeat_round(tile: np.ndarray, length: int, axis: int) -> np.ndarray:
        n = max(1, round(length / tile.shape[axis]))
        edges = [round(i * length / n) for i in range(n + 1)]
        parts = []
        for i in range(n):
            span = edges[i + 1] - edges[i]
            new = (span, tile.shape[0]) if axis == 1 else (tile.shape[1], span)
            parts.append(resize_rgba(tile, new))
        return np.concatenate(parts, axis=axis)

    paste(out, file_arr[:top, :left], 0, 0)
    paste(out, file_arr[:top, fw - right :], width - right, 0)
    paste(out, file_arr[fh - bottom :, :left], 0, height - bottom)
    paste(out, file_arr[fh - bottom :, fw - right :], width - right, height - bottom)
    paste(out, repeat_round(file_arr[:top, left : fw - right], avail_w, 1), left, 0)
    paste(out, repeat_round(file_arr[fh - bottom :, left : fw - right], avail_w, 1), left, height - bottom)
    paste(out, repeat_round(file_arr[top : fh - bottom, :left], avail_h, 0), 0, top)
    paste(out, repeat_round(file_arr[top : fh - bottom, fw - right :], avail_h, 0), width - right, top)
    center = file_arr[top : fh - bottom, left : fw - right]
    if center[..., 3].max() > 0 and mw > 0 and mh > 0:
        paste(out, resize_rgba(center, (avail_w, avail_h)), left, top)
    return out


def write_preview(entry: dict, img: Image.Image, measured: dict, preview_dir: Path) -> None:
    name = entry["file"].replace("/", "-").removesuffix(".webp")
    arr = to_array(img)
    slc = measured.get("slice")
    if slc:
        tile = measured["tile"]
        fw, fh = img.size
        sizes = [
            (fw, fh),
            (slc["left"] + slc["right"] + round(3.4 * tile["x"]), slc["top"] + slc["bottom"] + round(3.4 * tile["y"])),
            (slc["left"] + slc["right"] + round(8.3 * tile["x"]), fh),
        ]
        rows = []
        for size in sizes:
            piece = render_nine_slice(arr, slc, size)
            rows.append((on_background(piece, DARK), on_background(piece, LIGHT)))
        width = sum(max(a.width, b.width) for a, b in rows[:1]) * 2 + 40
        width = max(width, max(a.width for a, _ in rows) * 2 + 60)
        height = sum(a.height + 20 for a, _ in rows) + 20
        sheet = Image.new("RGB", (width, height), (90, 90, 90))
        y = 20
        for dark, light in rows:
            sheet.paste(dark, (20, y))
            sheet.paste(light, (20 + dark.width + 20, y))
            y += dark.height + 20
        sheet.save(preview_dir / f"{name}-nineslice.png")
    elif entry["kind"] == "ui" and entry["file"].endswith("leather.webp"):
        rgb = np.asarray(img.convert("RGB"))
        mosaic = np.tile(rgb, (3, 3, 1))
        Image.fromarray(mosaic).save(preview_dir / f"{name}-mosaic.png")
    else:
        pair = (on_background(arr, DARK), on_background(arr, LIGHT)) if img.mode == "RGBA" else None
        if pair:
            sheet = Image.new("RGB", (pair[0].width * 2 + 60, pair[0].height + 40), (90, 90, 90))
            sheet.paste(pair[0], (20, 20))
            sheet.paste(pair[1], (40 + pair[0].width, 20))
            sheet.save(preview_dir / f"{name}-backgrounds.png")
        else:
            img.save(preview_dir / f"{name}.png")


TAB_DARK = (32, 33, 36)  # tab strip of a dark and of a light browser theme
TAB_LIGHT = (222, 225, 230)


def write_icon_preview(entry: dict, frames: list[tuple[int, Image.Image]], preview_dir: Path) -> None:
    """favicon.ico: every frame at 1x and enlarged (nearest neighbor, to see the pixels) on a dark and
    a light tab. apple-touch-icon.png: the file at 1x and with the rounded corners iOS applies."""
    name = Path(entry["file"]).stem
    if entry["processing"]["icon"]["format"] == "png":
        size, frame = frames[0]
        rounded = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(rounded).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), size * 4 * 0.2237, fill=255)
        mask = rounded.resize((size, size), Image.LANCZOS)
        sheet = Image.new("RGB", (size * 2 + 60, size + 40), (90, 90, 90))
        sheet.paste(frame.convert("RGB"), (20, 20))
        sheet.paste(frame.convert("RGB"), (40 + size, 20), mask)
        sheet.save(preview_dir / f"{name}.png")
        return
    rows = []
    for size, frame in sorted(frames, key=lambda item: item[0]):
        scale = max(1, 192 // size)
        cells = []
        for color in (TAB_DARK, TAB_LIGHT):
            base = Image.new("RGBA", frame.size, color + (255,))
            base.alpha_composite(frame)
            tab = base.convert("RGB")
            cells += [tab, tab.resize((size * scale, size * scale), Image.NEAREST)]
        rows.append(cells)
    width = max(sum(cell.width + 16 for cell in cells) for cells in rows) + 24
    height = sum(max(cell.height for cell in cells) + 16 for cells in rows) + 24
    sheet = Image.new("RGB", (width, height), (90, 90, 90))
    y = 16
    for cells in rows:
        x = 16
        for cell in cells:
            sheet.paste(cell, (x, y))
            x += cell.width + 16
        y += max(cell.height for cell in cells) + 16
    sheet.save(preview_dir / f"{name}.png")


# ----------------------------------------------------------------------------------------------
# provenance.json (Biome-compatible output: 2 spaces, 100 columns, short flat objects inline)
# ----------------------------------------------------------------------------------------------


def _scalar(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def dump(value, indent: int = 0, prefix_len: int = 0) -> str:
    pad = "  " * indent
    if isinstance(value, dict):
        if not value:
            return "{}"
        flat = all(not isinstance(v, (dict, list)) for v in value.values())
        if flat:
            inline = "{ " + ", ".join(f"{_scalar(k)}: {_scalar(v)}" for k, v in value.items()) + " }"
            # + 1 for the trailing comma that may follow
            if len(pad) + prefix_len + len(inline) + 1 <= WIDTH_LIMIT:
                return inline
        lines = []
        for k, v in value.items():
            key = f"{_scalar(k)}: "
            lines.append(f"{pad}  {key}{dump(v, indent + 1, len(key))}")
        return "{\n" + ",\n".join(lines) + f"\n{pad}}}"
    if isinstance(value, list):
        inline = "[" + ", ".join(_scalar(v) if not isinstance(v, (dict, list)) else "" for v in value) + "]"
        if all(not isinstance(v, (dict, list)) for v in value) and len(pad) + prefix_len + len(inline) + 1 <= WIDTH_LIMIT:
            return inline
        lines = [f"{pad}  {dump(v, indent + 1)}" for v in value]
        return "[\n" + ",\n".join(lines) + f"\n{pad}]"
    return _scalar(value)


# ----------------------------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------------------------


def check_entry(entry: dict) -> None:
    missing = [k for k in REQUIRED if not entry.get(k)]
    if missing:
        raise BuildError(f"{entry.get('file', '?')}: missing field(s) in provenance.json: {', '.join(missing)}")
    if is_icon(entry):
        icon = entry.get("processing", {}).get("icon")
        if not icon or not icon.get("frames") or icon.get("format") not in ("ico", "png"):
            raise BuildError(f"{entry['file']}: processing.icon needs a format (ico or png) and frames")
        if Path(entry["file"]).name not in BUDGET_BYTES_ICON:
            raise BuildError(f"{entry['file']}: no budget for this browser icon (BUDGET_BYTES_ICON)")
        return
    if not entry["file"].startswith(("ui/", "icons/", "brand/", "scene/")):
        raise BuildError(f"{entry['file']}: only ui/, icons/, brand/, scene/ and public/ are built by this script")
    if "quality" not in entry.get("processing", {}):
        raise BuildError(f"{entry['file']}: processing.quality is missing")


def budget_limit(entry: dict) -> int:
    return BUDGET_BYTES_FILE.get(entry["file"], BUDGET_BYTES[entry["kind"]])


def build_icon_entry(entry: dict, source_dir: Path, preview_dir: Path | None) -> None:
    payload, frames, measured = build_icon(entry, source_dir)
    name = Path(entry["file"]).name
    if len(payload) > BUDGET_BYTES_ICON[name]:
        raise BuildError(f"{entry['file']}: {len(payload)} bytes is over the budget of {BUDGET_BYTES_ICON[name]} bytes")
    out_path = (ASSETS_DIR / entry["file"]).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(payload)
    entry["processing"]["resize"] = measured
    sizes = ", ".join(str(size) for size, _ in sorted(frames, key=lambda item: item[0]))
    print(f"{name:<26} frames {sizes:<10} {len(payload):>7} B")
    if preview_dir:
        write_icon_preview(entry, frames, preview_dir)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source-dir", type=Path, default=DEFAULT_SOURCE_DIR)
    parser.add_argument("--only", action="append", default=[], metavar="FILE")
    parser.add_argument("--preview", type=Path, metavar="DIR")
    args = parser.parse_args(argv)

    data = json.loads(PROVENANCE.read_text(encoding="utf-8"))
    pipeline = data["pipeline"]
    if pipeline.get("pillow") != PIL.__version__ or pipeline.get("numpy") != np.__version__:
        print(
            f"warning: provenance.json pins Pillow {pipeline.get('pillow')} and NumPy {pipeline.get('numpy')}, "
            f"found {PIL.__version__} and {np.__version__}; the bytes may differ",
            file=sys.stderr,
        )
    if args.preview:
        repo = ROOT.resolve()
        target = args.preview.resolve()
        if target == repo or repo in target.parents:
            raise BuildError("--preview must point outside the repository")
        target.mkdir(parents=True, exist_ok=True)

    entries = data["assets"]
    selected = [e for e in entries if not args.only or e["file"] in args.only]
    unknown = set(args.only) - {e["file"] for e in entries}
    if unknown:
        raise BuildError(f"unknown entry in --only: {', '.join(sorted(unknown))}")

    for entry in selected:
        check_entry(entry)
        if is_icon(entry):
            build_icon_entry(entry, args.source_dir, args.preview)
            continue
        img, measured = process(entry, args.source_dir)
        proc = entry["processing"]
        payload = encode(img, proc)
        limit = budget_limit(entry)
        if len(payload) > limit:
            raise BuildError(f"{entry['file']}: {len(payload)} bytes is over the budget of {limit} bytes")
        out_path = ASSETS_DIR / entry["file"]
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(payload)

        resize = proc.setdefault("resize", {})
        resize["width"], resize["height"] = measured["width"], measured["height"]
        if "slice" in measured:
            slc = entry.setdefault("slice", {})
            for side in ("top", "right", "bottom", "left"):
                slc[side] = measured["slice"][side]
            slc.setdefault("fill", True)
        if "titleBand" in measured:
            entry["titleBand"] = measured["titleBand"]
        note = ""
        if "luminanceP95" in measured:
            lum, luma = measured["luminanceP95"]
            note = f"  p95 relative luminance {lum:.4f} (luma {luma}/255)"
        slice_text = ""
        if "slice" in measured:
            s = measured["slice"]
            slice_text = f"  slice {s['top']} {s['right']} {s['bottom']} {s['left']}"
            if "titleBand" in measured:
                slice_text += f"  titleBand {measured['titleBand']['top']}+{measured['titleBand']['height']}"
        print(f"{entry['file']:<26} {measured['width']:>4}x{measured['height']:<4} {len(payload):>7} B{slice_text}{note}")
        if args.preview:
            write_preview(entry, Image.open(io.BytesIO(payload)), measured, args.preview)

    scene_layers = list((ASSETS_DIR / "scene").glob("title-layer-*.webp"))
    if scene_layers:
        layers_total = sum(p.stat().st_size for p in scene_layers)
        print(f"total of title parallax layers: {layers_total} bytes (limit {BUDGET_SCENE_LAYERS})")
        if layers_total > BUDGET_SCENE_LAYERS:
            raise BuildError(
                f"title parallax layers total {layers_total} bytes is over the budget of {BUDGET_SCENE_LAYERS} bytes"
            )

    total = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*.webp"))
    print(f"total of src/assets: {total} bytes (limit {BUDGET_TOTAL})")
    if total > BUDGET_TOTAL:
        raise BuildError(f"the total of {total} bytes is over the budget of {BUDGET_TOTAL} bytes")

    text = dump(data) + "\n"
    if text != PROVENANCE.read_text(encoding="utf-8"):
        PROVENANCE.write_text(text, encoding="utf-8", newline="\n")
        print("provenance.json updated with the measured values")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except BuildError as error:
        print(f"error: {error}", file=sys.stderr)
        sys.exit(1)
