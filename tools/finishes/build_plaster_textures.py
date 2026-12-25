#!/usr/bin/env python3
"""The plaster textures (ambientCG, CC0) -> assets/textures/<name>/{color,roughness}.webp, normal.jpg
  plaster_001  Plaster001, trowelled smooth: inside        plaster_003  Plaster003, coarse grain: outside
The colour is brought to a neutral grey (data/finishes/plaster/types.json gives the shade), the large stains are weakened so the tile does not repeat
over a facade, and the relief of the scan (displacement) is added to the colour: the marks then also show on a wall in the shade.
  python3 -I tools/finishes/build_plaster_textures.py <folder with Plaster001/ and Plaster003/, the unpacked 1K-JPG sets>"""
import os, sys
import numpy as np
from PIL import Image
SRC = sys.argv[1]; ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'textures')
# share of the stains kept, gain of the grain, grey levels per sigma of the relief, blur divisor of the relief (larger = finer), mean grey,
# even: the relief is brought to one strength over the tile (its few large lumps would repeat on a facade) and the normal map is made from it
SETS = {'Plaster001': ('plaster_001', 0.3, 1.0, 5.0, 40, 205, 0), 'Plaster003': ('plaster_003', 0.0, 1.0, 15.0, 110, 195, 0.9)}
def low(a, div):   # gaussian blur of the tiled picture (sigma = width / div): stays seamless
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None]; return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * a.shape[1] / div) ** 2 * (fx ** 2 + fy ** 2))).real
for src, (name, large, fine, relief, div, mean, even) in SETS.items():
    f = lambda n: Image.open(f'{SRC}/{src}/{src}_1K-JPG_{n}.jpg'); out = f'{ROOT}/{name}'
    g = np.asarray(f('Color').convert('L'), float); l = low(g, 14); d = np.asarray(f('Displacement').convert('L'), float); r = d - low(d, div)
    if even: r = r / np.sqrt(low(r ** 2, 30)); q = (g - l); g = l + q / np.sqrt(low(q ** 2, 30)) * q.std()
    r /= r.std(); r = np.clip(r, -2.5, 2)
    c = mean + (l - l.mean()) * large + (g - l) * fine + r * relief
    os.makedirs(out, exist_ok=True)
    Image.fromarray(np.clip(c, 0, 255).astype('uint8')).convert('RGB').save(f'{out}/color.webp', quality=80)
    if even:   # OpenGL normal map: +y up
        h = low(r, 700); nx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) / 2 * even; ny = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * even; k = np.sqrt(nx ** 2 + ny ** 2 + 1)
        Image.fromarray(((np.stack([nx / k, ny / k, 1 / k], -1) * 0.5 + 0.5) * 255).astype('uint8')).save(f'{out}/normal.jpg', quality=80)
    else: f('NormalGL').convert('RGB').save(f'{out}/normal.jpg', quality=85)
    f('Roughness').convert('L').save(f'{out}/roughness.webp', quality=80)
# the outside set once more, calmer (25.12.2026): without the long scars of the scan - they repeated over the facades and read as cracks. Only the grain
# stays: broad marks filtered out, the strongest strokes clipped
D = f'{ROOT}/plaster_003'
def calm(a, div, k): a = a - low(a, div); s = a.std(); return np.clip(a, -k * s, k * s)
n = np.asarray(Image.open(f'{D}/normal.jpg').convert('RGB'), float) / 127.5 - 1; nx, ny = calm(n[..., 0], 60, 1.5), calm(n[..., 1], 60, 1.5); k = np.sqrt(nx ** 2 + ny ** 2 + 1)
Image.fromarray(((np.stack([nx / k, ny / k, 1 / k], -1) * 0.5 + 0.5) * 255).astype('uint8')).save(f'{D}/normal.jpg', quality=82)
g = np.asarray(Image.open(f'{D}/color.webp').convert('L'), float); c = g.mean() + calm(g, 60, 1.4)
Image.fromarray(np.clip(c, 0, 255).astype('uint8')).convert('RGB').save(f'{D}/color.webp', quality=80)
