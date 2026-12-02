"""Découpe les morceaux animés d'un prof (yeux, bouche) à partir de ses variantes.

Chaque variante est le portrait de base retouché par Codex (seulement la bouche ou les yeux).
Pour chacune : alignement sur le portrait de base (échelle et décalage), différence avec la base,
masque adouci, couleurs égalisées, puis découpe dans la boîte de la région. Sortie :

  <sortie>/<id>/base.webp            portrait de base
  <sortie>/<id>/yeux-<variante>.webp morceaux des yeux (avec transparence)
  <sortie>/<id>/bouche-<variante>.webp
  <manifeste>                        boîtes et variantes de chaque prof (JSON)

Usage (Blender, pour numpy et l'écriture WebP) :
  blender --background --factory-startup --python tools/avatars/process_sprites.py -- \
      <dossier-base> <dossier-variantes> <sortie> <manifeste.json> <id> [<id>...]
"""

import json
import os
import sys

import bpy
import numpy as np

MOUTH = ["a", "e", "i", "o", "u", "f", "sourire"]
EYES = ["fermes", "mi", "rieurs", "surpris", "doux", "haut", "clin"]


def load_rgb(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    buf = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    return buf.reshape(h, w, 4)[::-1, :, :3].copy()


def save_rgba(path, rgba, quality=88):
    h, w = rgba.shape[:2]
    img = bpy.data.images.new("out", w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).ravel())
    img.filepath_raw = path
    img.file_format = "WEBP"
    img.save(filepath=path, quality=quality)
    bpy.data.images.remove(img)


def gray(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def box_blur(a, r):
    """Flou carré séparable (rayon r), par sommes cumulées."""
    if r <= 0:
        return a
    out = a
    for axis in (0, 1):
        pad = [(0, 0)] * out.ndim
        pad[axis] = (r + 1, r)
        p = np.pad(out, pad, mode="edge")
        c = np.cumsum(p, axis=axis)
        n = out.shape[axis]
        hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
        lo = np.take(c, np.arange(0, n), axis=axis)
        out = (hi - lo) / (2 * r + 1)
    return out


def downsample(a, f):
    h, w = a.shape[:2]
    h2, w2 = h // f, w // f
    a = a[: h2 * f, : w2 * f]
    return a.reshape(h2, f, w2, f, *a.shape[2:]).mean(axis=(1, 3))


def warp(img, s, dx, dy, cx, cy):
    """Échantillonnage bilinéaire : sortie(x, y) = img((x - cx - dx) / s + cx, (y - cy - dy) / s + cy)."""
    h, w = img.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    sx = (xs - cx - dx) / s + cx
    sy = (ys - cy - dy) / s + cy
    x0 = np.clip(np.floor(sx).astype(np.int32), 0, w - 2)
    y0 = np.clip(np.floor(sy).astype(np.int32), 0, h - 2)
    fx = np.clip(sx - x0, 0, 1)
    fy = np.clip(sy - y0, 0, 1)
    if img.ndim == 3:
        fx = fx[..., None]
        fy = fy[..., None]
    a = img[y0, x0]
    b = img[y0, x0 + 1]
    c = img[y0 + 1, x0]
    d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def phase_corr(a, b):
    """Décalage (dy, dx) à appliquer à b pour retrouver a, et force du pic."""
    h, w = a.shape
    win = np.outer(np.hanning(h), np.hanning(w))
    A = np.fft.fft2((a - a.mean()) * win)
    B = np.fft.fft2((b - b.mean()) * win)
    r = A * np.conj(B)
    r /= np.abs(r) + 1e-9
    corr = np.fft.ifft2(r).real
    iy, ix = np.unravel_index(np.argmax(corr), corr.shape)
    dy = iy - h if iy > h // 2 else iy
    dx = ix - w if ix > w // 2 else ix
    return float(dy), float(dx), float(corr.max())


def align(base, var):
    """Échelle et décalage qui ramènent la variante sur la base (recherche à basse résolution)."""
    f = 4
    gb = gray(downsample(base, f))
    gv = gray(downsample(var, f))
    h, w = gb.shape
    cx, cy = w / 2, h / 2
    best = (0.0, 1.0, 0.0, 0.0)
    for s in np.arange(0.93, 1.0701, 0.01):
        warped = warp(gv, s, 0, 0, cx, cy)
        dy, dx, peak = phase_corr(gb, warped)
        if peak > best[0]:
            best = (peak, float(s), dx, dy)
    _, s0, _, _ = best
    for s in np.arange(s0 - 0.008, s0 + 0.0081, 0.002):
        warped = warp(gv, s, 0, 0, cx, cy)
        dy, dx, peak = phase_corr(gb, warped)
        if peak > best[0]:
            best = (peak, float(s), dx, dy)
    _, s, dx, dy = best
    H, W = base.shape[:2]
    return s, dx * f, dy * f, W / 2, H / 2


def refine(base, var, box):
    """Petit décalage local (pleine résolution) autour de la région."""
    x0, y0, x1, y1 = box
    m = 40
    sl = (slice(max(0, y0 - m), y1 + m), slice(max(0, x0 - m), x1 + m))
    dy, dx, _ = phase_corr(gray(base[sl]), gray(var[sl]))
    if abs(dx) > 12 or abs(dy) > 12:
        return 0.0, 0.0
    return dx, dy


def change_map(base, var):
    d = np.abs(base - var).sum(axis=2)
    return box_blur(d, 3)


def bbox(mask, pad, H, W):
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    return (
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(W, int(xs.max()) + pad),
        min(H, int(ys.max()) + pad),
    )


def region_box(base, aligned, names, band, thr):
    """Boîte qui couvre les changements des variantes d'une région, dans une bande du visage."""
    H, W = base.shape[:2]
    total = np.zeros((H, W), np.float32)
    for n in names:
        total = np.maximum(total, change_map(base, aligned[n]))
    y0, y1 = int(band[0] * H), int(band[1] * H)
    x0, x1 = int(0.22 * W), int(0.78 * W)
    roi = np.zeros_like(total, dtype=bool)
    roi[y0:y1, x0:x1] = True
    mask = (total > thr) & roi
    # On ne garde que l'amas principal (le plus fort) : ligne et colonne médianes pondérées.
    return bbox(mask, 18, H, W), total


def feather(h, w, r):
    yy = np.minimum(np.arange(h), np.arange(h)[::-1])[:, None]
    xx = np.minimum(np.arange(w), np.arange(w)[::-1])[None, :]
    return np.clip(np.minimum(yy, xx) / r, 0, 1)


def cut(base, var, box, thr):
    x0, y0, x1, y1 = box
    b = base[y0:y1, x0:x1]
    v = var[y0:y1, x0:x1].copy()
    d = np.abs(b - v).sum(axis=2)
    still = box_blur(d, 2) < thr * 0.5
    if still.sum() > 50:
        offset = (b[still] - v[still]).mean(axis=0)
        v = np.clip(v + offset, 0, 1)
    d = box_blur(np.abs(b - v).sum(axis=2), 3)
    alpha = np.clip((d - thr * 0.35) / (thr * 0.65), 0, 1)
    alpha = np.clip(box_blur(alpha, 9) * 2.2, 0, 1)
    alpha = box_blur(alpha, 3) * feather(y1 - y0, x1 - x0, 10)
    rgba = np.concatenate([v, alpha[..., None]], axis=2)
    return rgba.astype(np.float32)


def process(base_dir, var_dir, out_dir, cid):
    base = load_rgb(os.path.join(base_dir, f"{cid}.png"))
    H, W = base.shape[:2]
    aligned = {}
    for name in [f"m-{m}" for m in MOUTH] + [f"y-{e}" for e in EYES]:
        path = os.path.join(var_dir, cid, f"{name}.png")
        if not os.path.exists(path):
            print(f"  manque {cid}/{name}")
            continue
        var = load_rgb(path)
        if var.shape != base.shape:
            print(f"  taille différente {cid}/{name} : {var.shape}")
            continue
        s, dx, dy, cx, cy = align(base, var)
        aligned[name] = warp(var, s, dx, dy, cx, cy)
        print(f"  {cid}/{name} : échelle {s:.3f}, décalage {dx:+.0f} {dy:+.0f}")
    thr = 0.35
    mouths = [f"m-{m}" for m in MOUTH if f"m-{m}" in aligned]
    eyes = [f"y-{e}" for e in EYES if f"y-{e}" in aligned]
    mouth_box, _ = region_box(base, aligned, mouths, (0.26, 0.48), thr)
    eyes_box, _ = region_box(base, aligned, eyes, (0.12, 0.36), thr)
    print(f"  boîte bouche {mouth_box}, boîte yeux {eyes_box}")
    os.makedirs(os.path.join(out_dir, cid), exist_ok=True)
    save_rgba(os.path.join(out_dir, cid, "base.webp"), np.concatenate([base, np.ones((H, W, 1), np.float32)], axis=2), 86)
    result = {"width": W, "height": H}
    bg = np.median(np.concatenate([base[:40, :40].reshape(-1, 3), base[:40, -40:].reshape(-1, 3)]), axis=0)
    result["background"] = "#%02x%02x%02x" % tuple(int(round(c * 255)) for c in bg)
    for region, names, box, prefix in (("bouche", mouths, mouth_box, "m-"), ("yeux", eyes, eyes_box, "y-")):
        if box is None:
            result[region] = None
            continue
        variants = []
        for n in names:
            dx, dy = refine(base, aligned[n], box)
            var = aligned[n] if dx == 0 and dy == 0 else warp(aligned[n], 1.0, dx, dy, 0, 0)
            rgba = cut(base, var, box, thr)
            v = n[len(prefix):]
            save_rgba(os.path.join(out_dir, cid, f"{region}-{v}.webp"), rgba)
            variants.append(v)
        x0, y0, x1, y1 = box
        result[region] = {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0, "variants": variants}
    return result


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    base_dir, var_dir, out_dir, manifest_path, *ids = argv
    manifest = {}
    if os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as f:
            manifest = json.load(f)
    for cid in ids:
        print(f"Prof {cid}")
        manifest[cid] = process(base_dir, var_dir, out_dir, cid)
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"Manifeste : {manifest_path}")


main()
