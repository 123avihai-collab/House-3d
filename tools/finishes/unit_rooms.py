#!/usr/bin/env python3
"""The rooms of the two housing units for the floor tiles: the basement floor (one zone in surfaces.json) cut along the partitions of the owner's
sketch (data/architecture/unit-layout.json) and across the middle of their doors, so every room has its own tile (Avihai 25.12.2026: every bedroom the
same tile, the bathrooms their own, with wall cladding). The walls round each bathroom come out too, in the format of plaster/surfaces.json.
Out: data/finishes/tiling/unit-rooms.json. Usage: python3 tools/finishes/unit_rooms.py [--check]"""
import json, math, os, sys
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
OUT = 'data/finishes/tiling/unit-rooms.json'
REACH = 0.06      # a partition is cut a little past its end, into the wall it stands against (the sketch leaves mm there)
NEAR = 0.2        # an opening belongs to a wall face at most this far from its centre line

base = next(r for r in J('data/finishes/tiling/surfaces.json')['rooms'] if r['room'].startswith('unit@') and r['roomType'] == 'basement')
zone = J('data/finishes/tiling/door-strips.json')['zones'].get(base['room'], base['parts'])
floor = unary_union([Polygon(p['ringITM'], p.get('holesITM') or []).buffer(0) for p in zone])
U = J('data/architecture/unit-layout.json')
cut = []
for w in U['walls']:
    a, b = w['axisITM']; L = math.dist(a, b); d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); t = w['thickness_m'] / 2
    at = lambda q: (a[0] + d[0] * q, a[1] + d[1] * q); x = -REACH
    for o in w['openings']:
        cut.append(LineString([at(x), at(o['s0'])]).buffer(t, cap_style=2)); cut.append(LineString([at(o['s0']), at(o['s1'])]).buffer(0.0005, cap_style=3)); x = o['s1']
    cut.append(LineString([at(x), at(L + REACH)]).buffer(t, cap_style=2))
solid = [LineString(w['axisITM']).buffer(w['thickness_m'] / 2, cap_style=3) for w in U['walls']]      # the walls whole, also across their doors: the wall faces
faces = floor.difference(unary_union(solid)); faces = [g for g in getattr(faces, 'geoms', [faces]) if g.area > 0.5]
parts = floor.difference(unary_union(cut)); parts = [g for g in getattr(parts, 'geoms', [parts]) if g.area > 0.05]

# which room it is: by what stands in it on the sketch
KIND = [('bath', 'חדר רחצה', 'אסלה'), ('bed', 'חדר שינה', 'מיטה'), ('living', 'סלון ומטבח', 'ספה')]
def unit_of(names): return 2 if names & {'UF-01', 'UF-02', 'UF-03', 'UF-05', 'UF-09', 'UF-10', 'UF-11', 'UF-12', 'UF-13'} else 1
OPEN = [dict(c=o['centerITM'], w=o['width_m'], z0=o['sillRel'], z1=o['headRel'], id=o['id']) for o in J('data/architecture/openings.json')['openings'] if o['floor'] == 'unit'] \
     + [dict(c=o['centerITM'], w=o['width_m'], z0=o['sillRel'], z1=o['headRel'], id=o['id']) for o in U['doors']]
r3 = lambda p: [round(v, 3) for v in p]
def ring(c, ccw=True):
    p = [r3(q) for q in c.coords[:-1]]; p = [q for i, q in enumerate(p) if math.dist(q, p[i - 1]) > 0.004]
    s = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))); return p if (s > 0) == ccw else p[::-1]
def walls_of(R):
    out, top = [], next(w['topRel'] for w in U['walls'])
    for i, a in enumerate(R):
        b = R[(i + 1) % len(R)]; L = math.dist(a, b)
        if L < 0.03: continue
        d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); ops = []
        for o in OPEN:
            v = (o['c'][0] - a[0], o['c'][1] - a[1]); s = v[0] * d[0] + v[1] * d[1]; off = abs(v[0] * d[1] - v[1] * d[0])
            s0, s1 = max(0, s - o['w'] / 2), min(L, s + o['w'] / 2)
            if off < NEAR and s1 - s0 > 0.05: ops.append({'id': o['id'], 's0': round(s0, 3), 's1': round(s1, 3), 'z0': o['z0'], 'z1': o['z1']})
        out.append({'a': a, 'b': b, 'normal': [round(-d[1], 3), round(d[0], 3)], 'z0': base['slabTop'], 'z1': top, 'openings': ops, 'owner': f'unit-room#{i}'})
    return out
rooms = []
for g in sorted(parts, key=lambda g: -g.area):
    inside = {i['id'] for i in U['items'] if g.contains(Polygon(i['ringITM']).centroid)}; names = ' '.join(i['name'] for i in U['items'] if i['id'] in inside)
    kind, label, _ = next(k for k in KIND if k[2] in names); n = unit_of(inside)
    R = ring(g.exterior); q = {'room': f"{base['room']}#{kind}{n}", 'parent': base['room'], 'floor': 'unit', 'kind': kind, 'unit': n, 'name': f'{label}, יחידה {n}', 'area': round(g.area, 3),
         'parts': [{'ringITM': R, 'holesITM': [ring(h, False) for h in g.interiors]}], 'skirting_m': 0 if kind == 'bath' else round(sum(max(0, math.dist(w['a'], w['b']) - sum(o['s1'] - o['s0'] for o in w['openings'] if o['z0'] <= base['finishRel'] + 0.01)) for w in walls_of(R)), 2)}
    if kind == 'bath': q['walls'] = walls_of(ring(next(f for f in faces if f.representative_point().within(g)).exterior))
    rooms.append(q)
rooms.sort(key=lambda r: (r['unit'], ['living', 'bed', 'bath'].index(r['kind'])))
assert len(rooms) == 6 and len({r['room'] for r in rooms}) == 6, [r['room'] for r in rooms]
out = {'_doc': 'חדרי יחידות הדיור לריצוף: רצפת המרתף חתוכה לאורך המחיצות ובאמצע הדלתות. נוצר ע"י tools/finishes/unit_rooms.py, לא לערוך ידנית.',
       'source': 'data/architecture/unit-layout.json (סקיצת החלוקה של אביחי); data/finishes/tiling/surfaces.json', 'status': 'provisional', 'ceilingRel': next(w['topRel'] for w in U['walls']),
       'parentArea_m2': round(floor.area, 3), 'partitions_m2': round(floor.area - sum(g.area for g in parts), 3), 'rooms': rooms}
text = json.dumps(out, ensure_ascii=False, indent=1) + '\n'
if '--check' in sys.argv:
    if open(os.path.join(ROOT, OUT), encoding='utf-8').read() != text: sys.exit('unit-rooms.json is not up to date: python3 tools/finishes/unit_rooms.py')
    print('unit rooms: up to date')
else:
    open(os.path.join(ROOT, OUT), 'w', encoding='utf-8').write(text); print([(r['room'][-7:], r['area'], r['skirting_m'], len(r.get('walls', []))) for r in rooms])
