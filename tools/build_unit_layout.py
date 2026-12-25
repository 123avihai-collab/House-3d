#!/usr/bin/env python3
"""Layout of the two housing units in the basement -> data/architecture/unit-layout.json (partitions, doors, kitchens, sanitary ware, furniture).
In : tools/unit-layout-inputs.json – read off the owner's sketch in the house axes; the concrete of K-11 wins where they differ
     sources/basement/*.pdf (local only) – the thin lines of the furniture and the door swings for the plan; without it the lines of the last run stay
Out: walls in the format of data/architecture/blocks.json, but in a file of their own: not in quantities or tiling; their plaster is derived separately (tools/finishes/derive_finishes.py partitions)
Run: python3 tools/build_unit_layout.py"""
import glob, json, math, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'data/architecture/unit-layout.json')
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
I = J('tools/unit-layout-inputs.json'); F = J('tools/electrical/points-inputs.json')['frame']; O, U, V = F['origin'], F['u'], F['v']; r3 = lambda x: round(x, 3)
itm = lambda p: [r3(O[0] + p[0] * V[0] + p[1] * U[0]), r3(O[1] + p[0] * V[1] + p[1] * U[1])]
loc = lambda p: ((p[0] - O[0]) * V[0] + (p[1] - O[1]) * V[1], (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1])
D = I['door']; walls, doors = [], []
for w in I['walls']:
    a, b = w['axis']; L = math.dist(a, b); ax = 0 if a[1] == b[1] else 1; ops = []
    for d in w.get('doors', []):
        s0, s1 = d['from'] - a[ax], d['to'] - a[ax]; ops.append({'id': d['id'], 'kind': 'door', 's0': r3(s0), 's1': r3(s1), 'z0': I['bottomRel'], 'z1': r3(I['finishRel'] + D['height_m'])})
        m = [a[0], a[1]]; m[ax] = (d['from'] + d['to']) / 2; h = list(m); h[ax] = d[d['hinge']]; leaf = list(h); leaf[1 - ax] += d['side'] * (s1 - s0)
        doors.append({'id': d['id'], 'name': d['name'], 'kind': 'door', 'floor': 'unit', 'wall': w['id'], 'centerITM': itm(m), 'axisITM': U if ax else V, 'width_m': r3(s1 - s0), 'hingeITM': itm(h), 'leafEndITM': itm(leaf), 'leaf_m': D['leaf_m'],
                      'sillRel': I['finishRel'], 'headRel': r3(I['finishRel'] + D['height_m']), 'status': I['status']})
    H = I['topRel'] - I['bottomRel']
    walls.append({'id': w['id'], 'name': w['name'], 'floor': 'unit', 'sketch': True, 'axisITM': [itm(a), itm(b)], 'length_m': r3(L), 'thickness_m': w['t'], 'bottomRel': I['bottomRel'], 'topRel': I['topRel'], 'openings': ops, 'lintels': [], 'courses': math.ceil(H / 0.25),
                  'area_m2': r3(L * H - sum((o['s1'] - o['s0']) * (o['z1'] - o['z0']) for o in ops)), 'status': I['status'], 'source': I['source']})
items, lines = [], {'fixtures': [], 'openings': []}
for t in I['items']:
    for k, b in enumerate(t.get('boxes') or [t['box']]):
        ring = lambda b: [itm(p) for p in ((b[0], b[2]), (b[1], b[2]), (b[1], b[3]), (b[0], b[3]))]
        items.append({'id': t['id'] + (f'-{k + 1}' if t.get('boxes') else ''), 'unit': t['unit'], 'kind': t['kind'], 'name': t['name'], 'ringITM': ring(b),
                      'bottomRel': r3(I['finishRel'] + t['z'][0]), 'topRel': r3(I['finishRel'] + t['z'][1]), **({'note': t['moved']} if t.get('moved') else {}),
                      **({'withChange': {'change': t['with']['change'], 'ringITM': ring(t['with']['box']), 'note': t['with']['note']}} if t.get('with') else {})})   # another place while an owner change is on
if glob.glob(os.path.join(ROOT, 'sources/basement/*.pdf')):
    sys.path.insert(0, os.path.join(ROOT, 'tools/plumbing')); import georef_basement_sketch as S, pymupdf
    T, _ = S.fit(); thin = []
    for d in pymupdf.open(os.path.join(ROOT, S.SKETCH))[0].get_drawings():
        if (d['width'] or 0) >= 0.7: continue   # the heavy lines are the walls
        for i in d['items']:
            if i[0] == 'l': P = i[1:3]
            elif i[0] == 'c': P = i[1:5]
            else: continue
            thin.append([loc(T(q.x, q.y)) for q in P])
    inside = lambda P, b, e=0.02: all(b[0] - e <= v <= b[1] + e and b[2] - e <= u <= b[3] + e for v, u in P); size = lambda P: math.dist(P[0], P[-1])
    curve = lambda P: P if len(P) == 2 else [tuple(sum(c * q[j] for c, q in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), P)) for j in (0, 1)) for t in (0, 0.5, 1)]
    for t in I['items']:
        for b in [t['sketch']] if t.get('sketch') else t.get('boxes') or [t['box']]:
            s = t.get('shift', [0, 0])
            for P in thin:
                if inside(P, b) and size(P) >= t['lines'][0]:
                    q = [(v + s[0], u + s[1]) for v, u in curve(P)]
                    if t.get('clip'): q = [(v, max(u, t['box'][2])) for v, u in q]
                    if math.dist(q[0], q[-1]) > 0.004: lines['fixtures'].append([itm(p) for p in q])
    for b in I['openLines']: lines['openings'] += [[itm(p) for p in curve(P)] for P in thin if inside(P, b) and size(P) > 0.03]
    for g in lines: lines[g] = [json.loads(x) for x in dict.fromkeys(json.dumps(l) for l in lines[g])]
else: lines = J('data/architecture/unit-layout.json')['lines']
json.dump({'_doc': 'חלוקת יחידות הדיור במרתף. נוצר ע"י tools/build_unit_layout.py, לא לערוך ידנית. זמני: אין תוכנית אדריכלית מאושרת לחלוקה.', 'status': I['status'], 'source': I['source'], 'walls': walls, 'doors': doors, 'items': items, 'lines': lines,
           'conflicts': [{**c, 'at': itm(c['at'])} for c in I['conflicts']]}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(walls), 'walls', len(doors), 'doors', len(items), 'items', {k: len(v) for k, v in lines.items()}, os.path.getsize(OUT))
