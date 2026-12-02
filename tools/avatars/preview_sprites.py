"""Aperçu des morceaux découpés : le portrait de base avec des combinaisons yeux + bouche.

Usage :
  blender --background --factory-startup --python tools/avatars/preview_sprites.py -- \
      <dossier-sprites> <manifeste.json> <id> <sortie.png> [yeux:bouche ...]
Exemple de combinaison : « fermes:a », « rieurs:sourire », « -:o » (yeux de base).
"""

import json
import os
import sys

import bpy
import numpy as np


def load_rgba(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    buf = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    return buf.reshape(h, w, 4)[::-1].copy()


def over(dst, src, x, y):
    h, w = src.shape[:2]
    a = src[..., 3:4]
    dst[y : y + h, x : x + w, :3] = src[..., :3] * a + dst[y : y + h, x : x + w, :3] * (1 - a)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    sprites, manifest_path, cid, out, *combos = argv
    with open(manifest_path, encoding="utf-8") as f:
        m = json.load(f)[cid]
    base = load_rgba(os.path.join(sprites, cid, "base.webp"))
    combos = combos or ["-:-", "-:a", "-:o", "-:u", "fermes:-", "rieurs:sourire", "surpris:o", "doux:-", "haut:-", "clin:sourire"]
    frames = []
    for combo in combos:
        eyes, mouth = combo.split(":")
        img = base.copy()
        if eyes != "-" and m["yeux"] is not None:
            r = m["yeux"]
            over(img, load_rgba(os.path.join(sprites, cid, f"yeux-{eyes}.webp")), r["x"], r["y"])
        if mouth != "-" and m["bouche"] is not None:
            r = m["bouche"]
            over(img, load_rgba(os.path.join(sprites, cid, f"bouche-{mouth}.webp")), r["x"], r["y"])
        # Visage seulement (haut de l'image), réduit de moitié.
        H, W = img.shape[:2]
        crop = img[int(H * 0.05) : int(H * 0.5), int(W * 0.15) : int(W * 0.85)]
        frames.append(crop[::2, ::2])
    cols = 5
    fh, fw = frames[0].shape[:2]
    rows = (len(frames) + cols - 1) // cols
    sheet = np.ones((rows * fh, cols * fw, 4), np.float32)
    for i, fr in enumerate(frames):
        r, c = divmod(i, cols)
        sheet[r * fh : (r + 1) * fh, c * fw : (c + 1) * fw] = fr
    sheet[..., 3] = 1
    res = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0], alpha=True)
    res.pixels.foreach_set(np.ascontiguousarray(sheet[::-1]).ravel())
    res.filepath_raw = out
    res.file_format = "PNG"
    res.save()
    print("APERÇU", out)


main()
