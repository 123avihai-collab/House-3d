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
G, WB = I['gypsum'], I['wcBox']


def gypsum(w, L, ops, z0, z1):
    """the parts of a gypsum wall, [kind, s0, s1, z0, z1, t0, t1] along the wall / height / across (+ = left of the axis): studs and tracks, boards on both faces"""
    out, t, st, fl, bd, tr = [], w['t'], G['stud_m'], G['studFlange_m'], G['board_m'], G['track_m']; n = 2 if t > 0.15 else 1; add = lambda *a: out.append([a[0], *map(r3, a[1:])])
    rows = [(k * st - n * st / 2, (k + 1) * st - n * st / 2) for k in range(n)]; clear = lambda s: all(s + fl <= o['s0'] - fl + 1e-6 or s >= o['s1'] + fl - 1e-6 for o in ops)
    for a, b in rows:
        solid, s = [], 0
        for o in ops: solid.append((s, o['s0'])); s = o['s1']
        for x, y in solid + [(s, L)]:
            if y - x > 0.03: add('steel', x, y, z0, z0 + tr / 8, a, b)          # the floor track, open at the doors
        add('steel', 0, L, z1 - tr / 8, z1, a, b)
        at = [0, L - fl] + [k * G['spacing_m'] for k in range(1, int(L / G['spacing_m']) + 1) if k * G['spacing_m'] < L - 2 * fl]
        for s in at:
            o = next((o for o in ops if s + fl > o['s0'] - fl and s < o['s1'] + fl), None)
            if not o: add('steel', s, s + fl, z0, z1, a, b)
            elif s >= o['s0'] and s + fl <= o['s1']: add('steel', s, s + fl, o['z1'], z1, a, b)     # over a door: from the head up
        for o in ops:
            add('steel', max(0, o['s0'] - fl), o['s0'], z0, z1, a, b); add('steel', o['s1'], min(L, o['s1'] + fl), z0, z1, a, b); add('steel', o['s0'], o['s1'], o['z1'], o['z1'] + tr, a, b)
    for sd in (1, -1):
        cuts = sorted({0, L, *(k * G['boardWidth_m'] for k in range(1, int(L / G['boardWidth_m']) + 1) if L - k * G['boardWidth_m'] > 0.05), *(min(L, x) for q in w.get('wet', []) if q[0] == sd for x in q[1:]), *(o[k] for o in ops for k in ('s0', 's1'))})
        for k in range(n):
            lo, hi = n * st / 2 + k * bd, n * st / 2 + (k + 1) * bd
            for x, y in zip(cuts, cuts[1:]):
                if y - x < 0.004: continue
                m = (x + y) / 2; o = next((o for o in ops if o['s0'] < m < o['s1']), None); wet = any(q[0] == sd and q[1] < m < q[2] for q in w.get('wet', []))
                add('wet' if wet else 'board', x, y, o['z1'] if o else z0, z1, *((lo, hi) if sd > 0 else (-hi, -lo)))
    return out


def place(t, b):
    """origin and directions of the body of a toilet / basin / shower: the middle of the box on the wall it stands against (a shower: the corner)"""
    into = {'W': (-1, 0), 'E': (1, 0), 'S': (0, -1), 'N': (0, 1)}[t['against']]
    along = {'W': (0, 1), 'E': (0, -1), 'S': (-1, 0), 'N': (1, 0)}[t['against']]
    v = b[0] if t['against'] == 'W' else b[1] if t['against'] == 'E' else (b[0] + b[1]) / 2; u = b[2] if t['against'] == 'S' else b[3] if t['against'] == 'N' else (b[2] + b[3]) / 2
    if t['kind'] == 'shower': u = b[2]
    if t['kind'] == 'wc': v, u = v - into[0] * WB['depth_m'], u - into[1] * WB['depth_m']
    itmd = lambda d: [round(d[0] * V[k] + d[1] * U[k], 6) for k in (0, 1)]
    out = dict(originITM=itm((v, u)), alongDir=itmd(along), intoDir=itmd(into), finishRel=I['finishRel'], mirror=False)
    if t['kind'] == 'basin': out['width_m'] = r3(b[3] - b[2] if into[0] else b[1] - b[0])
    return out


for w in I['walls']:
    a, b = w['axis']; L = math.dist(a, b); ax = 0 if a[1] == b[1] else 1; ops = []
    for d in w.get('doors', []):
        s0, s1 = d['from'] - a[ax], d['to'] - a[ax]; ops.append({'id': d['id'], 'kind': 'door', 's0': r3(s0), 's1': r3(s1), 'z0': I['bottomRel'], 'z1': r3(I['finishRel'] + D['height_m'])})
        m = [a[0], a[1]]; m[ax] = (d['from'] + d['to']) / 2; h = list(m); h[ax] = d[d['hinge']]; leaf = list(h); leaf[1 - ax] += d['side'] * (s1 - s0)
        doors.append({'id': d['id'], 'name': d['name'], 'kind': 'door', 'floor': 'unit', 'wall': w['id'], 'centerITM': itm(m), 'axisITM': U if ax else V, 'width_m': r3(s1 - s0), 'hingeITM': itm(h), 'leafEndITM': itm(leaf), 'leaf_m': D['leaf_m'],
                      'sillRel': I['finishRel'], 'headRel': r3(I['finishRel'] + D['height_m']), 'status': I['status']})
    H = I['topRel'] - I['bottomRel']; parts = gypsum(w, L, ops, I['bottomRel'], I['topRel'])
    walls.append({'id': w['id'], 'name': w['name'], 'floor': 'unit', 'sketch': True, 'axisITM': [itm(a), itm(b)], 'length_m': r3(L), 'thickness_m': w['t'], 'gypsum': parts, 'bottomRel': I['bottomRel'], 'topRel': I['topRel'], 'openings': ops, 'lintels': [], 'courses': math.ceil(H / 0.25),
                  'area_m2': r3(L * H - sum((o['s1'] - o['s0']) * (o['z1'] - o['z0']) for o in ops)), 'status': I['status'], 'source': I['source']})
items, lines = [], {'fixtures': [], 'openings': []}
for t in I['items']:
    for k, b in enumerate(t.get('boxes') or [t['box']]):
        ring = lambda b: [itm(p) for p in ((b[0], b[2]), (b[1], b[2]), (b[1], b[3]), (b[0], b[3]))]
        items.append({**({'body': place(t, b)} if t.get('against') else {}), 'id': t['id'] + (f'-{k + 1}' if t.get('boxes') else ''), 'unit': t['unit'], 'kind': t['kind'], 'name': t['name'], 'ringITM': ring(b),
                      'bottomRel': r3(I['finishRel'] + t['z'][0]), 'topRel': r3(I['finishRel'] + t['z'][1]), **({'note': t['moved']} if t.get('moved') else {}),
                      **({'withChange': {'change': t['with']['change'], 'ringITM': ring(t['with']['box']), **({'body': place(t, t['with']['box'])} if t.get('against') else {}), 'note': t['with']['note']}} if t.get('with') else {})})   # another place while an owner change is on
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
           'gypsum': {k: v for k, v in G.items() if k[0] != '_'}, 'gypsumNote': G['_why'], 'wcBox': {k: v for k, v in WB.items() if k[0] != '_'}, 'wcBoxNote': WB['_why'],
           'conflicts': [{**c, 'at': itm(c['at'])} for c in I['conflicts']]}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(walls), 'walls', len(doors), 'doors', len(items), 'items', {k: len(v) for k, v in lines.items()}, os.path.getsize(OUT))
