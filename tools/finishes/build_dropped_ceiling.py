#!/usr/bin/env python3
"""The dropped ceilings as they are built: data/finishes/dropped-ceiling.json -> data/finishes/dropped-ceiling-build.json.
For every area: gypsum boards (with the openings of the lamps and the grilles), joints between the boards, the vertical faces where the ceiling
ends in the open or changes level, wall tracks, main and cross profiles and the hangers up to the concrete. Run after propose_points / propose_hvac.
--check: fails when the stored file is not up to date."""
import json, math, os, sys
from collections import defaultdict
from shapely.geometry import Polygon, Point, LineString, MultiPolygon, box
from shapely.ops import unary_union
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
D = J('data/finishes/dropped-ceiling.json'); F, B = D['frame'], D['build']; H0 = J('data/electrical/points.json'); PTS = H0['points']; HV = J('data/hvac/hvac.json'); LAMP = J('data/electrical/display.json')['points']['ceilingR_m']
Z0 = J('data/site/origin.json').get('H0', 280.5); Z0 = Z0 if isinstance(Z0, (int, float)) else 280.5
r3 = lambda x: round(x + 0.0, 3)
loc = lambda p: ((p[0] - F['origin'][0]) * F['v'][0] + (p[1] - F['origin'][1]) * F['v'][1], (p[0] - F['origin'][0]) * F['u'][0] + (p[1] - F['origin'][1]) * F['u'][1])
itm = lambda q: [r3(F['origin'][k] + q[0] * F['v'][k] + q[1] * F['u'][k]) for k in (0, 1)]
polys = lambda g: [g] if g.geom_type == 'Polygon' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']
lines = lambda g: [] if g.is_empty else [g] if g.geom_type == 'LineString' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'LineString']
rect = lambda r: box(r[0], r[2], r[1], r[3])
C = []
for c in J('data/finishes/plaster/surfaces.json')['ceilings']:
    p = Polygon([loc(q) for q in c['ringITM']]).buffer(0)
    for h in c.get('holesITM') or []: p = p.difference(Polygon([loc(q) for q in h]))
    C.append(dict(poly=p, floor=c['floor'], z=c['z'], type=c.get('roomType')))
pieces = []   # poly, level of the gypsum, concrete above it
for k, A in D['floors'].items():
    if A.get('rect'): pieces.append(dict(area=k, poly=rect(A['rect']), h=A['height_rel'], z=A['soffitRel'], wet=False, out=True)); continue
    for c in C:
        if c['floor'] != A['floor'] or c['type'] in A.get('excludeRoomTypes', []) or (A.get('onlyRoomTypes') and c['type'] not in A['onlyRoomTypes']) or not (A.get('aboveRel', -9) < c['z'] < A.get('belowRel', 99)): continue
        p = c['poly'].intersection(unary_union([rect(r) for r in A['only']])) if A.get('only') else c['poly']
        for r in A.get('regions', []):
            q = p.intersection(rect(r['rect'])); p = p.difference(rect(r['rect']))
            pieces += [dict(area=k, poly=x, h=r['height_rel'], z=c['z'], wet=c['type'] == 'wet', region=r['id']) for x in polys(q) if x.area > 0.02]
        pieces += [dict(area=k, poly=x, h=A['height_rel'], z=c['z'], wet=c['type'] == 'wet') for x in polys(p) if x.area > 0.02]
out = {}
for k, A in D['floors'].items():
    mine = [p for p in pieces if p['area'] == k]; bd, se, sk, tr, ma, cr, hg = [], [], [], [], [], [], []
    for p in mine:
        P, h = p['poly'], p['h']; cut = []
        for q in PTS:
            if q['mount'] == 'ceiling' and q.get('inDrop') and q['role'] != 'coveFeed' and q['floor'] == A['floor'] and abs(q['ceilingRel'] - h) < 0.01 and P.contains(Point(q['loc'])): cut.append(Point(q['loc']).buffer(LAMP, 12))
        av = []   # what hangs above the gypsum: no hanger goes through it
        for it in HV['items']:
            if it['floor'] != A['floor'] or it['layer'] not in ('hvacUnits', 'hvacDucts', 'hvacGrilles'): continue
            gb = [s for s in it['shapes'] if s['t'] == 'box']
            if it['layer'] == 'hvacGrilles' and gb and min(s['c'][2] - s['s'][1] / 2 for s in gb) - Z0 < h + 0.02 and abs(min(s['c'][2] - s['s'][1] / 2 for s in gb) - Z0 - h) < 0.03:
                q = [loc(s['c']) for s in gb]; bb = box(min(a[0] - s['s'][0] / 2 for a, s in zip(q, gb)), min(a[1] - s['s'][2] / 2 for a, s in zip(q, gb)), max(a[0] + s['s'][0] / 2 for a, s in zip(q, gb)), max(a[1] + s['s'][2] / 2 for a, s in zip(q, gb)))
                if P.intersects(bb): cut.append(bb)
            for s in it['shapes']:
                if s['m'] in ('steel', 'rubber', 'grille'): continue
                if s['t'] == 'box': c = loc(s['c']); av.append(box(c[0] - s['s'][0] / 2, c[1] - s['s'][2] / 2, c[0] + s['s'][0] / 2, c[1] + s['s'][2] / 2).buffer(0.03))
                elif s['t'] == 'tube' and len(s['pts']) > 1: av.append(LineString([loc(x) for x in s['pts']]).buffer(s['d'] / 2 + 0.02))
        cuts = unary_union(cut) if cut else Polygon(); avoid = unary_union(av) if av else Polygon(); G = P.difference(cuts)
        for x in polys(G): bd.append(dict(ringITM=[itm(q) for q in x.exterior.coords[:-1]], holesITM=[[itm(q) for q in i.coords[:-1]] for i in x.interiors], h=h, z=p['z'], wet=p['wet'], area=r3(x.area), **({'region': p['region']} if p.get('region') else {})))
        v0, u0, v1, u1 = P.bounds; L = u1 - u0 >= v1 - v0   # boards and main profiles along the long side
        bw, bl = B['boardSize_m']; a0, a1, b0, b1 = (v0, v1, u0, u1) if L else (u0, u1, v0, v1); mk = (lambda s, t0, t1: LineString([(s, t0), (s, t1)])) if L else (lambda s, t0, t1: LineString([(t0, s), (t1, s)])); mk2 = (lambda s, t0, t1: LineString([(t0, s), (t1, s)])) if L else (lambda s, t0, t1: LineString([(s, t0), (s, t1)]))
        inn = G.buffer(-0.012)
        n = math.ceil((a1 - a0) / bw - 1e-6)
        for i in range(n):
            s = a0 + i * bw
            if i: se += [(x, h) for x in lines(mk(s, b0, b1).intersection(inn)) if x.length > 0.05]
            t = b0 + (bl / 2 if i % 2 else bl)
            while t < b1 - 0.05: se += [(x, h) for x in lines(mk2(t, s, min(s + bw, a1)).intersection(inn)) if x.length > 0.05]; t += bl
        fr = P.buffer(-0.02).difference(cuts.buffer(0.02))
        m = max(1, math.ceil((a1 - a0) / B['mainPitch_m'])); y = h + B['board_m'] + B['profile_m'][1] * 1.5
        for i in range(m):
            s = a0 + (i + 0.5) * (a1 - a0) / m
            for x in lines(mk(s, b0, b1).intersection(fr)):
                if x.length < 0.15: continue
                ma.append((x, y)); nh = max(2, math.ceil(x.length / B['hangerPitch_m']) + 1)
                for j in range(nh):
                    q = x.interpolate(min(x.length - 0.06, max(0.06, j * x.length / (nh - 1))))
                    if not avoid.contains(q): hg.append([*itm((q.x, q.y)), r3(y + B['profile_m'][1] / 2), p['z']])
        t = b0 + B['crossPitch_m'] / 2
        while t < b1:
            cr += [(x, h + B['board_m'] + B['profile_m'][1] / 2) for x in lines(mk2(t, a0, a1).intersection(fr)) if x.length > 0.1]; t += B['crossPitch_m']
        # the edges: a track on a wall, a vertical face where the ceiling ends in the open
        for ring in [P.exterior, *P.interiors]:
            co = list(ring.coords)
            for a, b in zip(co, co[1:]):
                Ls = math.dist(a, b)
                if Ls < 0.02: continue
                nx, ny = (b[1] - a[1]) / Ls, -(b[0] - a[0]) / Ls
                if P.contains(Point((a[0] + b[0]) / 2 + nx * 0.004, (a[1] + b[1]) / 2 + ny * 0.004)): nx, ny = -nx, -ny
                run = []; N = max(1, round(Ls / 0.05))
                for i in range(N):
                    q = Point(a[0] + (b[0] - a[0]) * (i + 0.5) / N + nx * 0.03, a[1] + (b[1] - a[1]) * (i + 0.5) / N + ny * 0.03)
                    o = next((x for x in pieces if x is not p and (D['floors'][x['area']]['floor'] == A['floor'] or abs(x['h'] - h) < 0.5) and x['poly'].contains(q)   # the hall goes up through two floors
                             ), None)
                    if A.get('rect'): top = p['z']
                    elif o and o['h'] > h + 0.005: top = min(o['h'], p['z'])
                    elif o: top = None
                    elif any(c['floor'] == A['floor'] and c['poly'].contains(q) and c['z'] > h for c in C): top = p['z']   # the same room goes on without a drop
                    else: top = 'wall'
                    if o and o['h'] < h - 0.005 and top is None: top = None
                    if run and run[-1][2] == top: run[-1][1] = i + 1
                    else: run.append([i, i + 1, top])
                for i, j, top in run:
                    q0, q1 = [(a[0] + (b[0] - a[0]) * w / N, a[1] + (b[1] - a[1]) * w / N) for w in (i, j)]
                    if top != 'wall' and top is not None: sk.append(dict(a=itm(q0), b=itm(q1), z0=h, z1=r3(top)))
                    if top is not None and math.dist(q0, q1) > 0.08: tr.append((LineString([q0, q1]), h + B['board_m'] + B['track_m'][1] / 2))
    seg = lambda L: [[*itm(x.coords[0]), *itm(x.coords[-1]), r3(z)] for x, z in L]
    ln = lambda L: r3(sum(x.length for x, _ in L))
    out[k] = dict(floor=A['floor'], name=A['name'], height_rel=A['height_rel'], area_m2=r3(sum(b['area'] for b in bd)), boards=bd, seams=seg(se), skirts=sk, tracks=seg(tr), mains=seg(ma), cross=seg(cr), hangers=hg,
                  amounts=dict(boards_m2=r3(sum(b['area'] for b in bd) + sum(math.dist(s['a'], s['b']) * (s['z1'] - s['z0']) for s in sk)), wet_m2=r3(sum(b['area'] for b in bd if b['wet'])), mains_m=ln(ma), cross_m=ln(cr), tracks_m=ln(tr), hangers=len(hg)))
doc = {'_doc': 'הנמכות התקרה כמו שבונים אותן. נוצר ע"י tools/finishes/build_dropped_ceiling.py מתוך dropped-ceiling.json, לא לערוך ידנית', 'status': D['status'], 'source': D['source'], 'build': B, 'areas': out}
P_ = os.path.join(ROOT, 'data/finishes/dropped-ceiling-build.json'); txt = json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n'
if '--check' in sys.argv:
    if open(P_, encoding='utf-8').read() != txt: sys.exit('data/finishes/dropped-ceiling-build.json is not up to date: python3 tools/finishes/build_dropped_ceiling.py')
else: open(P_, 'w', encoding='utf-8').write(txt)
for k, a in out.items(): print(k, a['height_rel'], a['amounts'], 'skirts', len(a['skirts']))
