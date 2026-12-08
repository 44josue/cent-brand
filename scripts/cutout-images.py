"""
Cuts product photos out of their studio background, once, into transparent PNGs.

The rack shows transparent PNGs exactly as they are (no in-browser keying), so
running this on new studio shots gives clean edges with no grey shadow rim.

Usage:
    python scripts/cutout-images.py [--trim-hem] <photo> [<photo> ...]

    --trim-hem  for flat-lay shots where the back panel's hem and a cast
                shadow peek out under the front hem (e.g. the Bow tee whites).

Each photo is replaced by a transparent PNG with the same name (".png"), and the
original is kept in assets/images/products/_originals/. Check the results by eye.

How it works:
  1. Model the backdrop as a smooth gradient (quadratic fit to the border), so
     studio vignettes don't read as garment.
  2. Decide what is garment (texture helps: knit fabric has grain, the
     backdrop and its shadow are smooth):
       dark/strong garments  -> clearly different from the backdrop and not a
                                soft neutral shadow;
       light garments        -> lighter than the backdrop, or strongly
                                coloured / dark print. Shadows (neutral, a bit
                                darker than the backdrop) are dropped.
  3. Clean the mask: close small gaps, fill holes (folds and prints inside the
     garment), keep the main piece, drop anything below the hem.
  4. Smooth, anti-aliased edge.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ORIGINALS = Path('assets/images/products/_originals')


def fit_backdrop(rgb):
    """Quadratic surface per channel fitted to a 3% border band."""
    h, w, _ = rgb.shape
    band = max(4, int(min(h, w) * 0.03))
    mask = np.zeros((h, w), bool)
    mask[:band] = mask[-band:] = True
    mask[:, :band] = mask[:, -band:] = True
    ys, xs = np.nonzero(mask)
    step = max(1, len(ys) // 20000)
    ys, xs = ys[::step], xs[::step]
    X, Y = xs / w, ys / h
    A = np.stack([np.ones_like(X), X, Y, X * X, Y * Y, X * Y], 1)
    gy, gx = np.mgrid[0:h, 0:w]
    GX, GY = gx / w, gy / h
    G = np.stack([np.ones_like(GX), GX, GY, GX * GX, GY * GY, GX * GY], -1)
    bg = np.zeros_like(rgb)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, rgb[ys, xs, c], rcond=None)
        bg[..., c] = G @ coef
    return bg


def dilate(m, r):
    return np.asarray(Image.fromarray(m.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(2 * r + 1))) > 127


def erode(m, r):
    return np.asarray(Image.fromarray(m.astype(np.uint8) * 255).filter(ImageFilter.MinFilter(2 * r + 1))) > 127


def flood_from_border(free):
    """Pixels of `free` connected to the image border."""
    h, w = free.shape
    seen = np.zeros_like(free)
    seen[0], seen[-1], seen[:, 0], seen[:, -1] = free[0], free[-1], free[:, 0], free[:, -1]
    while True:
        n = seen.copy()
        n[1:] |= seen[:-1]; n[:-1] |= seen[1:]; n[:, 1:] |= seen[:, :-1]; n[:, :-1] |= seen[:, 1:]
        n &= free
        if (n == seen).all():
            return seen
        seen = n


def grow_from(seed, allowed):
    """Region of `allowed` reachable from `seed` (4-connected, full resolution)."""
    region = seed & allowed
    while True:
        n = region.copy()
        n[1:] |= region[:-1]; n[:-1] |= region[1:]; n[:, 1:] |= region[:, :-1]; n[:, :-1] |= region[:, 1:]
        n &= allowed
        if (n == region).all():
            return region
        region = n


def trim_under_edges(fg, outline, fabric):
    """
    Per column, top to bottom: after an outline pixel with fabric just above
    it, a run of non-fabric pixels that never reaches fabric again before the
    mask ends is a cast shadow under a hem or sleeve — drop it.
    """
    fg = fg.copy()
    h, w = fg.shape
    for x in range(w):
        col, line, fab = fg[:, x], outline[:, x], fabric[:, x]
        y = 0
        while y < h:
            if not (col[y] and line[y] and y >= 3 and fab[y - 3:y].any()):
                y += 1
                continue
            end = y + 1
            while end < h and col[end] and not fab[end]:
                end += 1
            # Ran out of mask after a short run: a cast shadow. (Long runs are
            # shaded fabric, e.g. the body under a sleeve in a side view.)
            if (end >= h or not col[end]) and end - y <= h * 0.05:
                col[y + 1:end] = False
            y = end
    return fg


def trim_below_hem(fg, outline, fabric):
    """
    Flat-lay shots show the back panel's hem (and its shadow) peeking out under
    the front hem. In the bottom 15% of the garment, cut each column at the
    first edge line that has fabric right above it — the front hem.
    """
    fg = fg.copy()
    rows = np.nonzero(fg.any(1))[0]
    if not len(rows):
        return fg
    top, bottom = rows.min(), rows.max()
    zone = bottom - int((bottom - top) * 0.15)
    for x in range(fg.shape[1]):
        ys = np.nonzero(fg[zone:, x])[0]
        if not len(ys):
            continue
        for y in range(zone + ys.min() + 3, bottom + 1):
            if outline[y, x] and fabric[y - 3:y, x].any():
                fg[y + 2:, x] = False
                break
    return fg


def remove_drips(fg):
    """
    Thin vertical slivers left where an edge line had a gap: open the mask with
    a horizontal line (narrow slivers vanish, real edges come back), then
    clamp the hem so no column hangs below its neighbours' median.
    """
    k = max(5, int(fg.shape[1] * 0.016)) | 1
    img = Image.fromarray(fg.astype(np.uint8) * 255)
    opened = img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    a = np.asarray(opened) > 127
    # horizontal opening (PIL filters are square, so do it with shifts)
    r = k // 2
    ero = a.copy()
    for d in range(1, r + 1):
        ero[:, d:] &= a[:, :-d]; ero[:, :-d] &= a[:, d:]
    dil = ero.copy()
    for d in range(1, r + 1):
        dil[:, d:] |= ero[:, :-d]; dil[:, :-d] |= ero[:, d:]
    fg = fg & dil

    bottoms = np.array([np.nonzero(c)[0].max() if c.any() else -1 for c in fg.T])
    w = len(bottoms)
    for x in range(w):
        if bottoms[x] < 0:
            continue
        win = bottoms[max(0, x - 2 * k): x + 2 * k + 1]
        med = int(np.median(win[win >= 0]))
        if bottoms[x] > med + 2:
            fg[med + 3:, x] = False
    return fg


def largest_component(m):
    """Keep the biggest 4-connected blob (iterative flood from its seed)."""
    small = m[::4, ::4]
    labels = np.zeros(small.shape, int)
    best, best_size, k = 0, 0, 0
    for y, x in zip(*np.nonzero(small)):
        if labels[y, x]:
            continue
        k += 1
        seed = np.zeros_like(small); seed[y, x] = True
        region = seed
        while True:
            n = region.copy()
            n[1:] |= region[:-1]; n[:-1] |= region[1:]; n[:, 1:] |= region[:, :-1]; n[:, :-1] |= region[:, 1:]
            n &= small
            if (n == region).all():
                break
            region = n
        labels[region] = k
        if region.sum() > best_size:
            best, best_size = k, region.sum()
    keep_small = labels == best
    keep = np.repeat(np.repeat(keep_small, 4, 0), 4, 1)[:m.shape[0], :m.shape[1]]
    return m & dilate(keep, 4)


def texture(rgb):
    """Local knit/grain energy: fabric is textured, backdrop and shadows are smooth."""
    grey = Image.fromarray(rgb.mean(-1).astype(np.uint8))
    fine = np.abs(np.asarray(grey).astype(float) - np.asarray(grey.filter(ImageFilter.GaussianBlur(1.5))).astype(float))
    fine[fine > 12] = 0      # knit grain is subtle; big jumps are edges (hem lines, outlines), not texture
    energy = Image.fromarray(np.clip(fine * 20, 0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(3))
    return np.asarray(energy).astype(float) / 20


def garment_mask(rgb, bg, trim_hem=False):
    diff = rgb - bg
    dist = np.abs(diff).max(-1)
    lum = diff.mean(-1)                       # + lighter / - darker than backdrop
    sat = rgb.max(-1) - rgb.min(-1)
    noise = np.percentile(dist[:8].ravel(), 95) + 2

    # Garment colour from the middle of the shot, backdrop pixels left out
    # (a side view is narrow, so the middle is mostly backdrop).
    h, w = dist.shape
    mid = (slice(h // 4, 3 * h // 4), slice(w // 4, 3 * w // 4))
    subject = dist[mid] > noise + 6
    garment = np.median(rgb[mid][subject], 0) if subject.sum() > 100 else np.median(rgb[mid].reshape(-1, 3), 0)
    bg_mid = bg[bg.shape[0] // 2, bg.shape[1] // 2]
    contrast = np.abs(garment - bg_mid).max()
    # "Dark" = clearly darker than the backdrop (black/navy/strong colours).
    # Everything else — white, cream, shaded side views — uses fabric texture.
    light = not (garment.mean() < bg_mid.mean() and contrast >= 70)

    if light:
        # Bright or textured fabric (plus prints) marks the garment. Anything
        # that isn't backdrop and lies within a generous hull of it counts —
        # shaded panels included — and the floor shadow, which always sits
        # below the hem (the lowest row of fabric), is cut off.
        # Shaded fabric can match the backdrop's colour exactly — its grain
        # still gives it away. Threshold sits just above the backdrop's own grain.
        tex = texture(rgb)
        border_tex = np.concatenate([tex[:8].ravel(), tex[-8:].ravel(), tex[:, :8].ravel(), tex[:, -8:].ravel()])
        grain = tex > max(0.22, np.percentile(border_tex, 99) * 1.5)
        # Studio light glows on the backdrop right around the garment; only count
        # pixels at least ~half way from the backdrop to the fabric's brightness.
        glow = max(noise + 3, (garment.mean() - bg_mid.mean()) * 0.5)
        bright = (lum > glow) | (sat > 40) | (dist > 130)   # 130: dark ink, not soft floor shadow
        core = bright | grain
        R = max(6, int(max(rgb.shape[:2]) * 0.08))
        hull = erode(dilate(core, R), R)
        hull = ~flood_from_border(~hull)
        # Cast shadow on the backdrop: darker, grey and smooth (no grain).
        # Rendered shadows carry a little noise of their own (texture ~0.6-1.1);
        # knit fabric is coarser (~1.2+), so in darker-than-backdrop areas only
        # strong grain proves fabric.
        cast_shadow = (lum < -noise) & (sat < 25) & (tex < 1.2)
        fg = ((dist > noise) | grain) & ~cast_shadow & dilate(hull, 2)

        # Renders outline the garment with a dark seam/edge line; a cast shadow
        # (even a noisy one) sits outside it. Grow the garment from its bright
        # core without crossing dark grey lines, then add the outline back.
        # (Only for plain flat-lays: dark line-art prints would read as outline.)
        if trim_hem:
            outline = (lum < -40) & (sat < 25)
            inner = grow_from(bright & ~outline & fg, fg & ~outline)
            inner = ~flood_from_border(~inner)              # prints/folds inside
            fg = inner | (outline & fg & dilate(inner, 2))
            fg = trim_under_edges(fg, outline, lum > noise)
            fg = trim_below_hem(fg, outline, lum > noise)
            fg = remove_drips(fg)
        # Hem: walk down from the fullest row to the first row with no bright
        # fabric and almost no grain — the gap above the floor shadow (whose
        # soft banding can read as faint grain). Cut everything below it.
        bright_rows = bright.mean(1)
        grain_rows = grain.mean(1)
        y = int(np.argmax(core.sum(1)))
        while y < h - 1 and not (bright_rows[y] < 0.005 and grain_rows[y] < 0.05):
            y += 1
        if y < h - 1:
            fg[y:] = False
    else:
        # Dark/strong garment: shadow is neutral and much nearer the backdrop.
        shadowish = (lum < 0) & (sat < 25) & (dist < contrast * 0.55)
        fg = (dist > noise + 6) & ~shadowish

    r = max(2, int(max(rgb.shape[:2]) * 0.006))
    fg = erode(dilate(fg, r), r)               # close small gaps
    fg = ~flood_from_border(~fg)               # fill holes (folds, prints)
    fg = erode(fg, 1); fg = dilate(fg, 1)      # drop 1px whiskers
    fg = largest_component(fg)
    return fg


MASK_SIDE = 700   # thresholds are tuned at this size; the mask is scaled up after


def cut(path, trim_hem=False):
    path = Path(path)
    img = Image.open(path).convert('RGB')
    small = img.resize((round(img.width * MASK_SIDE / max(img.size)), round(img.height * MASK_SIDE / max(img.size))), Image.LANCZOS)
    rgb_s = np.asarray(small).astype(float)
    fg = garment_mask(rgb_s, fit_backdrop(rgb_s), trim_hem)

    # Smooth anti-aliased edge: blur the hard mask, scale to full size, sharpen the ramp.
    soft = Image.fromarray(fg.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(1.0)).resize(img.size, Image.BICUBIC)
    alpha = np.clip((np.asarray(soft).astype(float) - 64) * 255 / 128, 0, 255)
    rgb = np.asarray(img)

    ys, xs = np.nonzero(alpha > 8)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    out = np.dstack([rgb, alpha]).astype(np.uint8)[y0:y1, x0:x1]

    rel = path.relative_to('assets/images/products')
    keep = ORIGINALS / rel
    keep.parent.mkdir(parents=True, exist_ok=True)
    if not keep.exists():
        keep.write_bytes(path.read_bytes())
    target = path.with_suffix('.png')
    Image.fromarray(out, 'RGBA').save(target, optimize=True)
    if target != path:
        path.unlink()
    print(f'{rel} -> {target.name} {out.shape[1]}x{out.shape[0]}')


if __name__ == '__main__':
    args = sys.argv[1:]
    trim = '--trim-hem' in args
    for p in (a for a in args if not a.startswith('--')):
        cut(p, trim)
