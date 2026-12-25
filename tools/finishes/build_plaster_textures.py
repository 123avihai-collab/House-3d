#!/usr/bin/env python3
"""The plaster texture (ambientCG Plaster001, CC0) -> assets/textures/plaster_001/{color,roughness}.webp, normal.jpg
Trowelled plaster. The colour is brought to a neutral grey (data/finishes/plaster/types.json gives the shade), the large stains are weakened so the tile
does not repeat over a facade, and the relief of the scan (displacement) is added to the colour: the trowel marks then also show on a wall in the shade.
  python3 -I tools/finishes/build_plaster_textures.py <folder of the unpacked 1K-JPG set>"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'textures', 'plaster_001')
LARGE, FINE, RELIEF, MEAN = 0.35, 1.3, 9.0, 205     # share of the stains kept, gain of the grain, grey levels per sigma of the relief, mean grey
f = lambda n: Image.open(f'{SRC}/Plaster001_1K-JPG_{n}.jpg')
def low(a, div):   # blur of the tiled picture: stays seamless
    w = a.shape[1]; t = Image.fromarray(np.tile(a, (3, 3)).astype('uint8')).filter(ImageFilter.GaussianBlur(w / div)); return np.asarray(t, float)[w:2 * w, w:2 * w]
g = np.asarray(f('Color').convert('L'), float); l = low(g, 14); d = np.asarray(f('Displacement').convert('L'), float); r = d - low(d, 40); r /= r.std()
c = MEAN + (l - l.mean()) * LARGE + (g - l) * FINE + np.clip(r, -3, 2) * RELIEF
os.makedirs(OUT, exist_ok=True)
Image.fromarray(np.clip(c, 0, 255).astype('uint8')).convert('RGB').save(f'{OUT}/color.webp', quality=82)
f('NormalGL').convert('RGB').save(f'{OUT}/normal.jpg', quality=85)
f('Roughness').convert('L').save(f'{OUT}/roughness.webp', quality=80)
