#!/usr/bin/env python3
"""The air conditioners as meshes for the model: data/hvac/bodies.json.
Input: the export of the 3D Builds design (its text sources: tools/hvac/units-3d/): python3 tools/hvac/pack_units.py <built.json>
Millimetres in, metres out (int16 of 0.1 mm). Axes of a unit: x along its width (the pipes at +x), y from the front (0 = where the air leaves) to the back, z up from its underside."""
import base64, json, os, struct, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
# group: (assembly in the design, its origin there in mm, the parts taken)
IN = ('case', 'box', 'collar', 'filter', 'hangers', 'drain', 'coil', 'pipes'); OUT = ('case', 'lid', 'feet', 'grille', 'fan', 'coil', 'guard', 'valves')
G = {'in_big': ('in_big', (0, 0, 1795), IN), 'in_slim': ('in_slim', (-2400, -3700, 1820), IN),
     'out_big': ('out_big', (2450, 0, 0), OUT), 'out_mid': ('out_mid', (-750, -3700, 0), OUT), 'out_small': ('out_small', (2350, -3700, 0), OUT),
     'jet': ('sup_big', (-2700, -1920, 1920), ('ring_1', 'ball_1', 'seal_1', 'band_1')), 'diffuser': ('sup_big', (1500, -100, 1500), ('diffuser_1',)),
     'slot': ('sup_slim', (-2400, -4990, 1500), ('slot',)), 'side_grille': ('sup_side', (700, -4000, 1670), ('grille',)),
     'service_big': ('sup_big', (0, 0, 1500), ('rim', 'leaf')), 'service_slim': ('sup_slim', (-2400, -3700, 1500), ('rim', 'leaf')), 'service_side': ('sup_side', (700, -3700, 1500), ('rim', 'leaf'))}
METAL = {'Galvanized steel', '304 stainless', '360 brass', 'Copper', 'Aluminum fin block', '1018 steel', 'Insulated sheet steel', 'Painted sheet steel'}
src = json.load(open(sys.argv[1])); WIDE = {'in_wide': ('in_slim', 400)}   # the same slim unit in the maker's wider size: its middle grows by so many mm, the ends keep their shape
for g, (a, _) in WIDE.items(): G[g] = G[a]
B = {b['id'].split('#')[1]: b for b in src['bodies']}; b64 = lambda f, v: base64.b64encode(struct.pack(f'<{len(v)}{f}', *v)).decode(); parts = []
un = lambda f, s: struct.unpack(f'<{len(base64.b64decode(s)) // 4}{f}', base64.b64decode(s))
for g, (asm, o, names) in G.items():
    for n in names:
        b = B[f'{asm}.{n}']; s, m = src['shapes'][b['shape']], b['matrix']; P, N, X = un('f', s['positions']), un('f', s['normals']), un('I', s['indices'])
        turn = lambda q, i, t: [m[r] * q[i] + m[4 + r] * q[i + 1] + m[8 + r] * q[i + 2] + (m[12 + r] - o[r] if t else 0) for r in range(3)]
        grow = lambda c, i, k=WIDE.get(g, (0, 0))[1] / 2: c + k * max(-1, min(1, c / 300)) if i == 0 else c
        pos = [round(grow(c, j) * 10) for i in range(0, len(P), 3) for j, c in enumerate(turn(P, i, 1))]; nrm = [round(max(-1, min(1, c)) * 127) for i in range(0, len(N), 3) for c in turn(N, i, 0)]
        assert max(map(abs, pos)) < 32768 and len(P) // 3 < 65536
        parts.append({'id': n.removesuffix('_1'), 'group': g, 'name': b['path'][-1], 'color': b['color'], 'metal': b['material'] in METAL, 'min_m': [min(pos[i::3]) / 1e4 for i in range(3)], 'max_m': [max(pos[i::3]) / 1e4 for i in range(3)], 'pos': b64('h', pos), 'nrm': b64('b', nrm), 'idx': b64('H', X)})
json.dump({'_doc': 'מזגנים, מדחסים, ג\'טים, מפזרים וגרילים: גופים תלת-ממדיים. נבנו ב-3D Builds (המקור: tools/hvac/units-3d/), נארזו ב-tools/hvac/pack_units.py. לא לערוך ידנית.',
           'source': 'מידות חוץ: דגמי הייחוס (data/hvac/hvac.json, equipment). חלק ששמו כולל "להמחשה" הוא צורה בלבד, לאמת בדף היצרן', 'status': 'provisional', 'unit_m': 0.0001, 'parts': parts}, open(os.path.join(R, 'data/hvac/bodies.json'), 'w'), ensure_ascii=False)
for g in G: q = [p for p in parts if p['group'] == g]; print(g, [round(max(p['max_m'][i] for p in q) - min(p['min_m'][i] for p in q), 3) for i in range(3)], sum(len(base64.b64decode(p['idx'])) // 6 for p in q), 'triangles')
