#!/usr/bin/env python3
"""Slab outlines that the extraction read wrong -> data/structure/floor-ground.json, from data/structure/slab-fixes.json (fill a notch / cut a
strip that is not in the plan). Idempotent; runs in `npm run extract` after apply_missing_walls.py.   python3 tools/apply_slab_fixes.py [--check]
Then: tools/derive_slab_display.py, derive_joints.py, tools/finishes/*, tools/plans/sync_floors.py"""
import json, os, sys
from shapely.geometry import Polygon
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
r3 = lambda v: round(float(v), 3)
F = J('data/structure/slab-fixes.json'); (E0, N0), U, V = F['house']['origin'], F['house']['u'], F['house']['v']
itm = lambda x, y: (E0 + x * U[0] + y * V[0], N0 + x * U[1] + y * V[1])
stale = []
for path in sorted({f['file'] for f in F['fixes']}):
    D = J(path); slabs = {s['id']: s for s in (D['slab'] or []) + D['ceiling']['slab']}; changed = False
    for f in (f for f in F['fixes'] if f['file'] == path):
        s = slabs[f['slab']]; x0, y0, x1, y1 = f['box']; box = Polygon([itm(x0, y0), itm(x1, y0), itm(x1, y1), itm(x0, y1)])
        P = Polygon(s['footprintITM'], s.get('holesITM') or []); left = box.difference(P).area if f['op'] == 'fill' else box.intersection(P).area
        if left < 0.004: continue
        Q = (P.union(box.buffer(0.002, join_style=2)) if f['op'] == 'fill' else P.difference(box)).simplify(0.003)
        if Q.geom_type != 'Polygon': Q = max(Q.geoms, key=lambda g: g.area)
        s['footprintITM'] = [[r3(a), r3(b)] for a, b in Q.exterior.coords[:-1]]; s['holesITM'] = [[[r3(a), r3(b)] for a, b in h.coords[:-1]] for h in Q.interiors]
        stale.append(f"{f['slab']} {f['op']} {P.area:.3f} -> {Q.area:.3f}"); s['area_m2'] = r3(Q.area); changed = True
        if f['why'] not in (s.get('note') or ''): s['note'] = f"{s.get('note') or ''} {f['why']} ({f['asked']})".strip()
    if changed and '--check' not in sys.argv:
        with open(os.path.join(ROOT, path), 'w', encoding='utf-8') as o: json.dump(D, o, ensure_ascii=False, indent=1); o.write('\n')
for f in F.get('walls') or []:          # a wall whose underside is not written on the sheet
    D = J(f['file']); w = next(w for w in D['walls'] if w['id'] == f['wall'])
    if abs(w['bottomRel'] - f['bottomRel']) < 1e-6 and f['note'] in w['note']: continue
    stale.append(f"{f['wall']} bottom {w['bottomRel']} -> {f['bottomRel']}"); w['bottomRel'] = f['bottomRel']; w['status'] = f['status']
    if f['note'] not in w['note']: w['note'] = f"{f['note']} {w['note']}"
    if '--check' not in sys.argv:
        with open(os.path.join(ROOT, f['file']), 'w', encoding='utf-8') as o: json.dump(D, o, ensure_ascii=False, indent=1); o.write('\n')
if '--check' in sys.argv: print('slab fixes:', 'OUT OF DATE ' + str(stale) if stale else 'up to date'); sys.exit(1 if stale else 0)
print(stale or 'nothing to do')
