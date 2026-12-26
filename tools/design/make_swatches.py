#!/usr/bin/env python3
"""Small pictures for the colour fan (data/config/tv-fan.json): every textured option with its tint -> assets/swatches/<role>-<id>.webp."""
import json, os
from PIL import Image
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); out = os.path.join(R, 'assets/swatches'); os.makedirs(out, exist_ok=True)
lin = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
srgb = lambda v: round(255 * min(1, v * 12.92 if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055))
for r in json.load(open(os.path.join(R, 'data/config/tv-fan.json')))['roles']:
    for o in r['options']:
        if 'texture' not in o: continue
        im = Image.open(os.path.join(R, o['texture'], 'color.webp')).convert('RGB'); w, h = im.size; s = min(w, h); im = im.crop((0, 0, s, s)).resize((144, 144), Image.LANCZOS)
        t = [lin(int(o['tint'][i:i + 2], 16) / 255) * o.get('gain', 1) / k for i, k in zip((1, 3, 5), o.get('mean', (1, 1, 1)))]
        im = Image.merge('RGB', [c.point([srgb(lin(v / 255) * k) for v in range(256)]) for c, k in zip(im.split(), t)]); im.save(os.path.join(out, f"{r['id']}-{o['id']}.webp"), quality=82)
print(len(os.listdir(out)), 'swatches')
