#!/usr/bin/env python3
"""Running-bond paver texture (long side along u, every row shifted by half a stone) -> assets/textures/<out>/{color,normal,roughness,ao}
Surface grain: assets/textures/concrete_016 (CC0). The stone size and the look come from data/config/paver-texture.json. The colour is neutral:
the material's tint gives the shade.   python3 tools/make_paver_texture.py"""
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = json.load(open(os.path.join(ROOT, 'data/config/paver-texture.json'), encoding='utf-8'))
N, cols, rows, L, W = C['pixels'], C['stonesAlong'], C['rows'], C['stone_m'][0], C['stone_m'][1]
size = cols * L
assert abs(size - rows * W) < 1e-9 and rows % 2 == 0, 'the tile must be square with an even number of rows'
px = size / N
x = (np.arange(N) + .5) * px; X, Y = np.meshgrid(x, x[::-1])               # v up
r = np.floor(Y / W).astype(int); Xs = (X + (r % 2) * L / 2) % size
c = np.floor(Xs / L).astype(int)
dx, dy = np.abs((Xs / L) % 1 - .5) * L, np.abs((Y / W) % 1 - .5) * W
edge = np.minimum(L / 2 - dx, W / 2 - dy)                                  # distance to the middle of the joint
face = np.clip((edge - C['joint_m'] / 2) / C['chamfer_m'], 0, 1); joint = np.clip(1 - (edge - C['joint_m'] / 2) / px, 0, 1)
rng = np.random.default_rng(C['seed']); tone = 1 + rng.normal(0, C['toneSpread'], (rows, cols)); shift = rng.integers(0, N, (rows, cols, 2))
grain = np.asarray(Image.open(os.path.join(ROOT, 'assets/textures/concrete_016/color.webp')).convert('L').resize((N, N)), float) / 255
grain -= gaussian_filter(grain, 24, mode='wrap')
yy, xx = np.mgrid[0:N, 0:N]
g = grain[(yy + shift[r, c, 0]) % N, (xx + shift[r, c, 1]) % N]            # every stone a different piece of the concrete
col = C['base'] * tone[r, c] + g * C['grain']
col = col * (1 - joint) + C['jointShade'] * joint; col *= .93 + .07 * face
h = face * C['chamferDepth_m'] + g * C['grainHeight_m']
gy, gx = [np.gradient(np.pad(h, 1, mode='wrap'), px)[k][1:-1, 1:-1] for k in (0, 1)]
n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
ao = 1 - C['aoDepth'] * gaussian_filter(joint, 2, mode='wrap')
out = os.path.join(ROOT, C['out']); os.makedirs(out, exist_ok=True)
im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))
im(np.dstack([col * 1.0, col * .995, col * .98])).save(f'{out}/color.webp', quality=86)
im(n * .5 + .5).save(f'{out}/normal.jpg', quality=88)
im(C['roughness'] + .08 * joint + g * .2).save(f'{out}/roughness.webp', quality=80); im(ao).save(f'{out}/ao.webp', quality=80)
print(C['out'], f'{size} m', f'{px * 1000:.2f} mm/px')
