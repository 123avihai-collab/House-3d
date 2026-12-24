#!/usr/bin/env python3
"""Headroom check (Avihai 24.12.2026, after beam BU-2 was found at 1.80 m over the unit floor): every beam and every wall that hangs
inside a room, the clear height from the finished floor to its underside, and how far it drops under the ceiling slab of that room.
Read-only -> docs/verification/headroom.json (+ printed). Run: python3 tools/headroom_check.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry import Polygon
from skeleton_check import elements
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
FIN = {'unit': -2.60, 'ground': 0.0, 'first': 3.85}      # finished floors: the house plans
SOFFIT = {'unit': -0.40, 'ground': 3.45, 'first': 6.65}  # undersides of the slabs above: K-21, K-31, K-41
if __name__ == '__main__':
    out = []
    EL = elements()
    for r in J('data/architecture/rooms.json')['rooms']:
        fl = r['floor']
        if fl not in FIN or r['type'] in ('court', 'outdoor'): continue
        R = Polygon(r['ringITM']).buffer(-0.03)     # 3 cm in from the wall faces: plaster and drawing tolerance
        for name, g, b, t in EL:
            if not (FIN[fl] + 0.3 < b < SOFFIT[fl] - 0.01): continue
            X = g.intersection(R)
            if X.area < 0.02: continue
            q = X.minimum_rotated_rectangle.exterior.coords; L = max(((q[i][0] - q[i + 1][0]) ** 2 + (q[i][1] - q[i + 1][1]) ** 2) ** .5 for i in range(2))
            c = X.representative_point()
            out.append(dict(room=r['name'] or r['key'], floor=fl, element=name, bottomRel=round(b, 3), clear_m=round(b - FIN[fl], 2), under_ceiling_cm=round((SOFFIT[fl] - b) * 100), length_m=round(L, 2), area_m2=round(X.area, 2), at=[round(c.x, 2), round(c.y, 2)]))
    out.sort(key=lambda o: o['clear_m'])
    json.dump({'_doc': 'tools/headroom_check.py', 'finishedFloor': FIN, 'soffit': SOFFIT, 'items': out}, open(os.path.join(ROOT, 'docs/verification/headroom.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for o in out: print(f"{o['clear_m']:.2f} מ'  {o['floor']:6} {o['element']:42} תחתית {o['bottomRel']:+.2f}  {o['under_ceiling_cm']:4d} ס\"מ מתחת לתקרה, אורך {o['length_m']}, שטח {o['area_m2']}  | {o['room'][:40]}")
