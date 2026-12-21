# /// script
# requires-python = ">=3.9"
# dependencies = ["pillow>=10", "numpy>=1.26"]
# ///
"""Turn photos into oil paintings. Runs locally, no API key.

    uv run paint.py photo.jpg                              -> photo-impasto.webp
    uv run paint.py a.jpg b.jpg --finish linen --out-dir public/art
    uv run paint.py photo.jpg --edge loose                 unfinished edges, transparent around
    uv run paint.py photo.jpg --crop 0.6,0,0.4,0.4 --width 560 --brush 6

Finishes
  impasto  thick paint: thousands of separate strokes, lit from the side
  linen    thin paint: the weave of the canvas shows through
  grain    flat brush patches under a fine dotted grain, like a printed canvas
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

ANGLES, SHAPES = 32, 5


# ---------- strokes: impasto and linen ----------

def blur(x, r):
    """Two box blurs, for float fields."""
    r = max(1, round(r))
    for _ in range(2):
        for ax in (0, 1):
            n, pad = x.shape[ax], [(0, 0), (0, 0)]
            pad[ax] = (r + 1, r)
            c = np.pad(x, pad, mode="edge").cumsum(ax, dtype=np.float64)
            hi, lo = (c[2 * r + 1:], c[:n]) if ax == 0 else (c[:, 2 * r + 1:], c[:, :n])
            x = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return x


def noise(rng, shape, size):
    return np.asarray(Image.fromarray(rng.random(shape).astype(np.float32)).resize(size, Image.BICUBIC))


def brush_marks(w, rng):
    """Ragged brush marks of width w as (alpha, height), for every angle."""
    length, marks = int(w * 4.2), []
    v, u = np.linspace(-1, 1, w)[:, None], np.linspace(0, 1, length)[None]
    for a in range(ANGLES):
        row = []
        for _ in range(SHAPES):
            bristle = rng.normal(size=(w, 1))
            bristle = bristle + np.roll(bristle, 1, 0) * 0.5
            start, end = 0.06 + 0.05 * rng.random((w, 1)), 0.86 + 0.13 * rng.random((w, 1))
            body = np.clip((1.02 - np.abs(v) ** 2.4 - 0.35 * (np.abs(u - 0.5) * 2) ** 6) * 3, 0, 1)
            alpha = np.clip((u - start) * length / 3, 0, 1) * np.clip((end - u) * length / 4, 0, 1) * body
            # paint piles up at the sides and where the brush lifts
            height = (0.55 + 0.16 * bristle + 0.35 * np.abs(v) ** 3 + 0.35 * np.clip((u - 0.72) * 4, 0, 1)) * alpha
            turned = [np.asarray(Image.fromarray(np.pad(z, 2).astype(np.float32)).rotate(
                a * 180 / ANGLES, Image.BICUBIC, expand=True)).clip(0, 2) for z in (alpha, height)]
            row.append((turned[0].clip(0, 1), turned[1]))
        marks.append(row)
    return marks


def flow(im, rng):
    """Stroke direction for each pixel: along edges, wandering slowly where it is calm."""
    small = im.convert("L").resize((max(8, im.width // 2), max(8, im.height // 2)), Image.BILINEAR)
    k = small.width / 1400
    gy, gx = np.gradient(blur(np.asarray(small, np.float32) / 255, 2 * k))
    xx, yy, xy = (blur(g, 5 * k) for g in (gx * gx, gy * gy, gx * gy))
    calm, e = (noise(rng, (5, 8), small.size) - 0.5) * 2.4, 6e-6
    ang = 0.5 * np.arctan2(2 * xy - e * np.sin(2 * calm), xx - yy - e * np.cos(2 * calm)) + np.pi / 2
    return np.repeat(np.repeat(ang, 2, 0), 2, 1)


def strokes(im, brush, rng, inset=None):
    """Paint from big strokes to small ones, only where the last layer is still off."""
    w0, h0 = im.size
    k = w0 / 2800
    ang = np.pad(flow(im, rng), ((0, 2), (0, 2)), mode="edge")
    soft = lambda r: np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
    paint, height, cover = soft(40 * k).copy(), np.zeros((h0, w0), np.float32), np.zeros((h0, w0), np.float32)
    for layer, (size, off) in enumerate([(46, 0), (24, 0.035), (12, 0.05), (6, 0.06)]):
        w = max(3, round(size * brush / 3 * k))
        marks, step, ref = brush_marks(w, rng), max(2, int(w * (0.95 if layer else 0.8))), soft(max(1, w / 4))
        ys, xs = (g.ravel() for g in np.mgrid[step // 2:h0:step, step // 2:w0:step])
        if layer:
            keep = blur(np.abs(paint - ref).mean(-1), step / 2)[ys, xs] > off
            ys, xs = ys[keep], xs[keep]
        if inset is not None:
            keep = inset[ys, xs] > 0
            ys, xs = ys[keep], xs[keep]
        order = rng.permutation(len(ys))
        n, j = len(order), step // 2
        ys = np.clip(ys[order] + rng.integers(-j, j + 1, n), 0, h0 - 1)
        xs = np.clip(xs[order] + rng.integers(-j, j + 1, n), 0, w0 - 1)
        cols = np.clip(ref[ys, xs] * (1 + rng.normal(0, 0.035, (n, 1))) + rng.normal(0, 0.008, (n, 3)), 0, 1)
        turns = np.round(((-ang[ys, xs] + rng.normal(0, 0.12, n)) % np.pi) / np.pi * ANGLES).astype(int) % ANGLES
        thick = 0.6 + 0.4 * min(w / (24 * k), 2)
        for y, x, c, a, q in zip(ys.tolist(), xs.tolist(), cols.astype(np.float32), turns.tolist(),
                                 rng.integers(0, SHAPES, n).tolist()):
            m, h = marks[a][q]
            y0, x0 = y - m.shape[0] // 2, x - m.shape[1] // 2
            t, l, b, r = max(0, -y0), max(0, -x0), min(m.shape[0], h0 - y0), min(m.shape[1], w0 - x0)
            m, h = m[t:b, l:r] * 0.95, h[t:b, l:r]
            at = (slice(y0 + t, y0 + b), slice(x0 + l, x0 + r))
            p, z, v = paint[at], height[at], cover[at]
            p += (c - p) * m[..., None]
            z += (h * thick - z * 0.75) * m
            v += (1 - v) * m
    return paint, height, cover


def weave(h, w, rng, thread):
    """Plain-weave linen: threads go over and under, none of them quite straight or even."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    grid = (h // 60 + 2, w // 60 + 2)
    x, y = x + noise(rng, grid, (w, h)) * thread * 1.3, y + noise(rng, grid, (w, h)) * thread * 1.3
    ix, iy = (x / thread).astype(int), (y / thread).astype(int)
    sx, sy = np.sin(np.pi * (x / thread - ix)), np.sin(np.pi * (y / thread - iy))
    tx, ty = 0.75 + 0.5 * rng.random(ix.max() + 1), 0.75 + 0.5 * rng.random(iy.max() + 1)
    return np.where((ix + iy) % 2, sy * (0.6 + 0.4 * sx) * ty[iy], sx * (0.6 + 0.4 * sy) * tx[ix]).astype(np.float32)


def light(paint, height, amount, shine):
    """Light from the top left: slopes facing it brighten, the others fall into shade."""
    gy, gx = np.gradient(height)
    pale = np.clip((paint.mean(-1) - 0.55) / 0.35, 0, 1)  # shadows look harsh on pale paint
    d = (np.tanh((gx + gy) * 0.7071 * amount) * (1 - 0.5 * pale))[..., None]
    out = paint * (1 + d * 0.42)
    return np.clip(out + np.clip(d - 0.45, 0, 1) * shine * (1 - out), 0, 1)


def loose_edge(h, w, rng, brush):
    """Where strokes may start, so the outline is left unfinished."""
    band = 0.045 * min(h, w) * brush / 3
    y, x = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y))
    n = max(3, round(14 * h / w))
    return edge - band * (0.9 + 1.5 * noise(rng, (n, 14), (w, h)))


def stroke_paint(im, o):
    rng = np.random.default_rng(o.seed)
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(o.color)).enhance(o.contrast)
    inset = loose_edge(im.height, im.width, rng, o.brush) if o.edge == "loose" else None
    paint, height, cover = strokes(im, o.brush * (1 if o.finish == "impasto" else 0.8), rng, inset)
    if o.finish == "impasto":
        out = light(paint, height, 2.6 * o.relief, 0.35)
    else:
        cloth = weave(im.height, im.width, rng, max(4, 7 * im.width / 2400))
        thin = 0.35 + 0.25 * (1 - paint.mean(-1))  # thin dark paint shows more cloth
        out = light(paint, height * 0.35 + cloth * thin, 1.5 * o.relief, 0.05)
    if inset is not None:
        out = np.dstack([out, np.maximum(np.clip(cover * 1.6 - 0.3, 0, 1), np.clip(inset / 4, 0, 1))])
    return Image.fromarray((out * 255).astype(np.uint8))


# ---------- grain ----------

BAYER = np.array([
    [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
], dtype=np.float32)


def quadrant_means(x, r):
    """Mean of the four (r+1)x(r+1) windows that touch each pixel."""
    rest = ((0, 0),) * (x.ndim - 2)
    c = np.pad(x, ((r, r), (r, r)) + rest, mode="edge").cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)) + rest)
    n, (h, w) = r + 1, x.shape[:2]
    for y in (0, r):
        for z in (0, r):
            yield (c[y + n:y + n + h, z + n:z + n + w] - c[y:y + h, z + n:z + n + w]
                   - c[y + n:y + n + h, z:z + w] + c[y:y + h, z:z + w]) / n ** 2


def grain_paint(im, o, tones=6, lift=0.03):
    # Kuwahara: every pixel takes the mean of its calmest neighbouring window
    a = np.asarray(im, dtype=np.float64) / 255
    lum = a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114
    out, best = np.zeros_like(a), np.full(lum.shape, np.inf)
    for mean, ml, ml2 in zip(*(quadrant_means(x, o.brush) for x in (a, lum, lum ** 2))):
        var = ml2 - ml ** 2
        calmer = var < best
        best[calmer], out[calmer] = var[calmer], mean[calmer]
    im = Image.fromarray((out.clip(0, 1) * 255).astype(np.uint8))
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(o.color)).enhance(o.contrast)
    # Dither each channel on its own, so every hue survives. A shared small palette turns to mud.
    a = lift + np.asarray(im, dtype=np.float32) / 255 * (1 - lift)
    h, w = a.shape[:2]
    t = np.tile((BAYER + 0.5) / 64 - 0.5, (h // 8 + 1, w // 8 + 1))[:h, :w, None]
    q = np.clip(np.round(a * (tones - 1) + t), 0, tones - 1) / (tones - 1)
    return Image.fromarray((q * 255).astype(np.uint8)).resize((w * 2, h * 2), Image.NEAREST)


# ---------- files ----------

def load(path):
    im = ImageOps.exif_transpose(Image.open(path))
    if im.mode in ("RGBA", "LA") or "transparency" in im.info:
        print(f"note: {path} has transparency, painted on white", file=sys.stderr)
        im = im.convert("RGBA")
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    return im.convert("RGB")


def paint(src, dst, o):
    im = load(src)
    if o.crop:
        x, y, w, h = o.crop
        im = im.crop((round(im.width * x), round(im.height * y), round(im.width * (x + w)), round(im.height * (y + h))))
    width = min(o.width, im.width)
    if width < o.width:
        print(f"note: {src} is only {im.width}px wide after cropping, a larger photo will look better", file=sys.stderr)
    out_w = width if o.finish == "grain" else width * 2
    im = im.resize((out_w, max(1, round(im.height * out_w / im.width))), Image.LANCZOS)
    im = grain_paint(im, o) if o.finish == "grain" else stroke_paint(im, o)
    dst.parent.mkdir(parents=True, exist_ok=True)
    ext = dst.suffix.lower()
    if ext == ".webp":  # grain has few colours: lossless is sharper and far smaller
        opts = {"lossless": True, "quality": 80} if o.finish == "grain" else {"quality": o.quality, "method": 5}
    elif ext in (".jpg", ".jpeg"):
        opts = {"quality": o.quality, "optimize": True, "progressive": True}
    else:
        opts = {}
    im.save(dst, **opts)
    print(f"{dst}  {im.width}x{im.height}  {dst.stat().st_size // 1024} KB")


def crop_box(s):
    v = [float(p) for p in s.split(",")]
    if len(v) != 4 or min(v) < 0 or v[2] <= 0 or v[3] <= 0 or v[0] + v[2] > 1.0001 or v[1] + v[3] > 1.0001:
        raise argparse.ArgumentTypeError("use x,y,width,height as fractions of the photo, e.g. 0.5,0,0.5,0.4")
    return v


def main():
    p = argparse.ArgumentParser(description="Turn photos into oil paintings.")
    p.add_argument("photos", nargs="+", type=Path)
    p.add_argument("-f", "--finish", choices=["impasto", "linen", "grain"], default="impasto")
    p.add_argument("-o", "--out", type=Path, help="output file, for a single photo (.webp, .png or .jpg)")
    p.add_argument("--out-dir", type=Path, help="output folder (default: next to the photo)")
    p.add_argument("--width", type=int, default=1200, help="display width; the file is twice as wide (default 1200)")
    p.add_argument("--brush", type=int, default=3, help="brush size: 2 fine, 3 default, 4-5 loose, 6-7 textures")
    p.add_argument("--edge", choices=["full", "loose"], default="full", help="loose: unfinished edges on a transparent ground")
    p.add_argument("--relief", type=float, default=1, help="how thick the paint looks: 0.5 calm, 1 default, 1.5 heavy")
    p.add_argument("--color", type=float, default=1.1, help="saturation (default 1.1)")
    p.add_argument("--contrast", type=float, default=1.06, help="contrast (default 1.06)")
    p.add_argument("--crop", type=crop_box, help="x,y,width,height as fractions of the photo")
    p.add_argument("--quality", type=int, default=80, help="WebP and JPEG quality; grain is saved lossless in WebP (default 80)")
    p.add_argument("--seed", type=int, default=7, help="another number gives another hand")
    o = p.parse_args()
    if o.out and len(o.photos) > 1:
        p.error("--out takes one photo; use --out-dir for several")
    if o.brush < 1 or o.width < 16:
        p.error("--brush must be 1 or more, --width 16 or more")
    if o.edge == "loose" and o.finish == "grain":
        p.error("--edge loose works with impasto and linen")
    for src in o.photos:
        dst = o.out or (o.out_dir or src.parent) / f"{src.stem}-{o.finish}.webp"
        if dst.resolve() == src.resolve():
            p.error(f"refusing to overwrite the original: {src}")
        if o.edge == "loose" and dst.suffix.lower() in (".jpg", ".jpeg"):
            p.error("--edge loose needs transparency: use .webp or .png")
        paint(src, dst, o)


if __name__ == "__main__":
    main()
