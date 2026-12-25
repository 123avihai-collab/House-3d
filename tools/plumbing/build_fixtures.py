#!/usr/bin/env python3
"""Toilet frames, showers and basins at the architect's places → data/plumbing/fixtures.json.
Places: the sanitary symbols of the architect's plan (data/plumbing/network.json nodes, outlines from plan-background.json). Heights and the frame:
tools/plumbing/fixtures-inputs.json. Checks of every place against blocks, windows, beams and electrical chases are written into the file.
Run: python3 tools/plumbing/build_fixtures.py [--check]"""
import json, math, os, sys
from shapely.geometry import LineString, MultiPoint, Polygon, Point
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); J = lambda p: json.load(open(os.path.join(R, p)))
I, N, BG, B, OP, C = J('tools/plumbing/fixtures-inputs.json'), J('data/plumbing/network.json'), J('data/plumbing/plan-background.json'), J('data/architecture/blocks.json'), J('data/architecture/openings.json'), J('data/electrical/circuits.json')
P, G = I['product'], I['niche']; ZONES = J('data/electrical/points.json')['zones']; r3 = lambda v: round(v + 0.0, 3)
nodes = {n['id']: n for n in N['nodes']}; walls = {w['id']: w for w in B['walls']}
def concrete(o):   # every beam (axis + width), wall and column (footprint) of the structure files
    if isinstance(o, dict):
        if o.get('topRel') is not None and o.get('bottomRel') is not None:
            if 'axisITM' in o and 'width_m' in o: yield o, LineString(o['axisITM']).buffer(o['width_m'] / 2, cap_style=2)
            elif 'footprintITM' in o: yield o, Polygon(o['footprintITM']).buffer(0)
        for v in o.values(): yield from concrete(v)
    elif isinstance(o, list):
        for v in o: yield from concrete(v)
SOLID = [x for f in ('framing', 'floor-ground', 'floor-first') for x in concrete(J(f'data/structure/{f}.json'))]
WALLS = {fl: [LineString(w['axisITM']).buffer(w['thickness_m'] / 2 - .02, cap_style=2) for w in B['walls'] if w['floor'] == fl] + [g for o, g in SOLID if o['bottomRel'] < I['finish'][fl] + 1.5 and o['topRel'] > I['finish'][fl] + 1.0 and g.area < 4] for fl in I['finish']}
def symbol(node):   # the symbol's linework in the plan: lines that touch each other, nearest to the node
    fl = BG['floors'][node['floor']]['groups']['fixtures']; p = Point(node['E'], node['N']); L = [LineString(l) for l in fl if LineString(l).distance(p) < 2.2]; seeds = sorted(L, key=lambda l: l.distance(p))
    groups = []
    for l in L:
        hit = [g for g in groups if any(l.distance(x) < 0.004 for x in g)]; groups = [g for g in groups if g not in hit] + [[l] + [x for g in hit for x in g]]
    hulls = [MultiPoint([q for l in g for q in l.coords]).convex_hull for g in groups]
    outer = max((h for h in hulls if h.geom_type == 'Polygon' and h.distance(p) < 0.12), key=lambda h: h.area)
    inner = max((h for h in hulls if h.geom_type == 'Polygon' and h is not outer and outer.buffer(0.002).contains(h) and h.area < outer.area * 0.97), key=lambda h: h.area)
    return outer, inner
def room(fl, p):   # the name of the room: the smallest zone round the point (names as Avihai uses them, data/electrical/points.json)
    hit = [z for z in ZONES if z['floor'] == fl and len(z.get('polyITM') or []) > 2 and Polygon(z['polyITM']).buffer(.05).contains(Point(p))]
    return min(hit, key=lambda z: Polygon(z['polyITM']).area)['name'] if hit else None
ring = lambda h: [[r3(x), r3(y)] for x, y in list(h.exterior.coords)[:-1]]
out = {'_doc': 'מתקני אסלה סמויה, מקלחות וכיורים במקומות של האדריכל. נוצר ב-tools/plumbing/build_fixtures.py, לא לערוך ידנית. האסלות עצמן לא מוצגות (אביחי 25.12.2026).',
       'source': BG['source'], 'status': 'provisional', 'product': P, 'wc': [], 'showers': [], 'basins': [], 'niches': [], 'clashes': []}
for i, cfg in I['wc'].items():
    n, w = nodes[i], walls[cfg['wall']]; fl = n['floor']; FF = I['finish'][fl]; (a, b), t = w['axisITM'], w['thickness_m']; L = math.dist(a, b); d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; left = [-d[1], d[0]]
    # the node of the symbol is on its axis, at its back
    q = [n['E'] - a[0], n['N'] - a[1]]; s = q[0] * d[0] + q[1] * d[1]; v = q[0] * left[0] + q[1] * left[1]; side = 1 if v > 0 else -1; h = P['width_m'] / 2 + G['gap_m']
    face = [a[0] + d[0] * s + left[0] * side * t / 2, a[1] + d[1] * s + left[1] * side * t / 2]; into = [-left[0] * side, -left[1] * side]
    seg = next((g for g in w.get('segments') or [] if g['s0'] - .005 <= s <= g['s1'] + .005), w); bottom = max(seg['bottomRel'], w['bottomRel'])
    win = next(o for o in OP['openings'] if o['id'] == cfg['window']); wo = next((o for o in w['openings'] if o['id'] == cfg['window']))
    niche = {'id': f'NI-{i}', 'wall': w['id'], 'side': side, 's': [r3(s - h), r3(s + h)], 'z': [r3(bottom), r3(FF + P['height_m'] + G['gap_m'])], 'depth_m': G['depth_m'], 'thickness_m': t}
    # checks
    ends = [r3(s - h), r3(L - s - h)]; ch = [c.get('id') or c.get('line') or '?' for c in C['chases'] + C['boxes'] if c.get('wall') == w['id'] and c['side'] == side and c['s'][1] > s - h and c['s'][0] < s + h and c['z'][1] > bottom and c['z'][0] < niche['z'][1]]
    quad = Polygon([[face[0] + d[0] * x + into[0] * y, face[1] + d[1] * x + into[1] * y] for x, y in ((-P['width_m'] / 2, 0), (P['width_m'] / 2, 0), (P['width_m'] / 2, P['depth_m']), (-P['width_m'] / 2, P['depth_m']))])
    hit = []; seen = set()
    for bm, shape in SOLID:
        if bm.get('id') in seen or bm['topRel'] <= FF + .005 or bm['bottomRel'] >= FF + P['height_m']: continue
        x = shape.intersection(quad)
        if x.area < 1e-4: continue
        seen.add(bm['id']); hit.append(bm['id']); xr = [((p[0] - face[0]) * d[0] + (p[1] - face[1]) * d[1]) for p in x.minimum_rotated_rectangle.exterior.coords]; lo, hi = min(xr), max(xr)
        # shown red: the part of the concrete in front of and inside the frame, over the width they share
        y0, y1 = (-1.0, P['depth_m']); x = shape.intersection(Polygon([[face[0] + d[0] * p + into[0] * q, face[1] + d[1] * p + into[1] * q] for p, q in ((lo, y0), (hi, y0), (hi, y1), (lo, y1))]))
        proud = max((p[0] - face[0]) * -into[0] + (p[1] - face[1]) * -into[1] for p in x.exterior.coords)
        x = x.minimum_rotated_rectangle; along = [(p[0] - face[0]) * d[0] + (p[1] - face[1]) * d[1] for p in x.exterior.coords]; out['clashes'].append({'id': f'CL-{i}', 'fixture': i, 'floor': fl, 'beam': bm['id'], 'ringITM': ring(x), 'z': [r3(FF), r3(min(bm['topRel'], FF + P['height_m']))], 'beamZ': [bm['bottomRel'], bm['topRel']], 'width_m': r3(max(along) - min(along)), 'intoRoom_m': r3(proud), 'source': bm['source']})
    out['wc'].append({'id': i, 'floor': fl, 'label': room(fl, [face[k] - into[k] * .4 for k in (0, 1)]), 'wall': w['id'], 'window': cfg['window'], 'faceITM': [r3(x) for x in face], 'alongDir': [round(into[1], 6), round(-into[0], 6)], 'intoDir': [round(x, 6) for x in into], 'finishRel': FF, 's': r3(s), 'side': side, 'behind_m': r3(t - P['depth_m']),
                      'underSill_m': r3(win['sillRel'] - FF - P['height_m']), 'offWindowAxis_m': r3(s - (wo['s0'] + wo['s1']) / 2), 'toWallEnds_m': ends, 'chases': ch, 'beams': hit, 'symbolGap_m': r3(abs(v) - t / 2), 'source': n['source']})
    out['niches'].append(niche)
    # where to stand to see it: the farthest place with a clear line to the frame
    solid = WALLS[fl]; tgt = [face[k] - into[k] * .02 for k in (0, 1)]; best = None
    for back in (1.6, 1.45, 1.3, 1.15, 1.0, .85):
        for sd in (.62, -.62, .4, -.4, .2, -.2, 0):
            eye = [face[k] + d[k] * sd - into[k] * back for k in (0, 1)]
            if best is None and not any(g.intersects(LineString([eye, [tgt[k] + d[k] * o for k in (0, 1)]]).buffer(.03)) for g in solid for o in (-.2, .2)): best = eye
    out['wc'][-1]['eyeITM'] = [r3(x) for x in best] if best else None
for n in N['nodes']:
    if n['floor'] not in I['finish'] or n['kind'] not in ('shower', 'basin'): continue
    o, inn = symbol(n); FF = I['finish'][n['floor']]; box = o.minimum_rotated_rectangle.exterior.coords; dim = sorted((math.dist(box[0], box[1]), math.dist(box[1], box[2]))); e = {'id': n['id'], 'floor': n['floor'], 'label': room(n['floor'], [o.centroid.x, o.centroid.y]), 'ringITM': ring(o), 'innerITM': ring(inn), 'size_m': [r3(x) for x in dim], 'source': n['source']}
    if n['kind'] == 'shower':
        near = [m for m in N['nodes'] if m['kind'] == 'floorDrain' and m['floor'] == n['floor'] and o.buffer(.1).contains(Point(m['E'], m['N']))]
        out['showers'].append({**e, 'z': [I['slabTop'][n['floor']], FF], 'drain': near[0]['id'] if near else None, 'drainITM': [near[0]['E'], near[0]['N']] if near else None, 'note': I['shower']['note']})
    else: out['basins'].append({**e, 'z': [r3(FF + I['basin']['rim_m'] - I['basin']['depth_m']), r3(FF + I['basin']['rim_m'])], 'rim_m': I['basin']['rim_m'], 'note': I['basin']['note']})
txt = json.dumps(out, ensure_ascii=False, indent=1); f = os.path.join(R, 'data/plumbing/fixtures.json')
bad = [w['id'] for w in out['wc'] if min(w['toWallEnds_m']) < 0 or w['underSill_m'] < 0 or w['chases'] or abs(w['symbolGap_m']) > 0.03]
if '--check' in sys.argv:
    if open(f).read() != txt + '\n': sys.exit('fixtures.json is not up to date: python3 tools/plumbing/build_fixtures.py')
    if bad: sys.exit(f'fixtures: a frame does not fit: {bad}')
    print(f"fixtures ok: {len(out['wc'])} frames, {len(out['showers'])} showers, {len(out['basins'])} basins, {len(out['clashes'])} frames over a beam (marked)")
else:
    open(f, 'w').write(txt + '\n')
    for w in out['wc']: print({k: w[k] for k in ('id', 'label', 'wall', 's', 'side', 'underSill_m', 'offWindowAxis_m', 'toWallEnds_m', 'chases', 'beams', 'symbolGap_m', 'behind_m', 'eyeITM')})
    for x in out['showers'] + out['basins']: print(x['id'], x['label'], x['size_m'], x.get('drain'), len(x['ringITM']), x['z'])
    for x in out['clashes']: print(x['id'], x['beam'], x['z'], x['beamZ'], x['width_m'], x['intoRoom_m'])
    print('bad', bad)
