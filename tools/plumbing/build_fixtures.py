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
            elif 'footprintITM' in o: yield o, Polygon(o['footprintITM'], o.get('holesITM') or []).buffer(0)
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
out = {'_doc': 'מתקני אסלה סמויה, מקלחות וכיורים במקומות של האדריכל. נוצר ב-tools/plumbing/build_fixtures.py, לא לערוך ידנית. אסלות, מקלחונים, אמבטיות וצנרת: 25.12.2026.',
       'source': BG['source'], 'status': 'provisional', 'bathNote': I['layout']['bathNote'], 'pipeNote': I['pipes']['note'], 'omitted': I['omit'], 'product': P, 'wc': [], 'showers': [], 'basins': [], 'niches': [], 'clashes': [], 'sets': [], 'pipes': [], 'wallChecks': [], 'rooms': []}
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
    elif e['id'] not in I['omit']: out['basins'].append({**e, 'z': [r3(FF + I['basin']['rim_m'] - I['basin']['depth_m']), r3(FF + I['basin']['rim_m'])], 'rim_m': I['basin']['rim_m'], 'note': I['basin']['note']})
# ---- the bodies from 3D Builds: a frame for each (origin, x along the wall, y into the wall), and the pipes to the lines that already exist
LY, PP = I['layout'], I['pipes']; H0 = J('data/site/origin.json')['H0']; TR = J('data/finishes/tiling/surfaces.json')['rooms']; RUNS = {r['id']: r for r in J('data/plumbing/proposal.json')['runs']}
ILS = {}
for r in N['runs']:
    if r['system'] == 'sewage' and r.get('ILup') is not None: ILS.setdefault(r['from'], r['ILup'] - H0)
def edges(fl, p):   # the sides of the room round the point: point on the line, outward normal
    q = Point(p); R0 = [r['ringITM'] for x in TR if x['floor'] == fl for r in [x] + x['parts'] if r.get('ringITM')] or []; rg = min((r for r in R0), key=lambda r: (Polygon(r).distance(q), Polygon(r).area)); c = Polygon(rg); E = []
    for a, b in zip(rg, rg[1:] + rg[:1]):
        L = math.dist(a, b)
        if L < .3: continue
        n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; m = [(a[k] + b[k]) / 2 for k in (0, 1)]
        if c.contains(Point([m[k] + n[k] * .02 for k in (0, 1)])): n = [-n[0], -n[1]]
        E.append((a, n, LineString([a, b])))
    return E
dot = lambda a, b: a[0] * b[0] + a[1] * b[1]
def put(id, group, fl, o, X, Y, **k):
    mir = X[0] * Y[1] - X[1] * Y[0] < 0; s = {'id': id, 'group': group, 'floor': fl, 'originITM': [r3(v) for v in o], 'alongDir': [round(v, 6) for v in X], 'intoDir': [round(v, 6) for v in Y], 'finishRel': I['finish'][fl], 'mirror': mir, **k}; out['sets'].append(s); return s
at = lambda s, x, y, z: [s['originITM'][0] + s['alongDir'][0] * x + s['intoDir'][0] * y, s['originITM'][1] + s['alongDir'][1] * x + s['intoDir'][1] * y, s['finishRel'] + z]
def local(s, E, N_): q = [E - s['originITM'][0], N_ - s['originITM'][1]]; return dot(q, s['alongDir']), dot(q, s['intoDir'])
def pipe(s, sys_, D, pts, name, **k):
    P3 = [[r3(v) for v in p] for p in pts]; P3 = [p for j, p in enumerate(P3) if j == 0 or math.dist(p, P3[j - 1]) > .004]
    if len(P3) > 1: out['pipes'].append({'id': f"{ {'cold': 'C', 'hot': 'H', 'sewage': 'S'}[sys_]}-{s['id']}" + ('-bath' if s['group'] == 'bath' else ''), 'set': s['id'], 'group': s['group'], 'floor': s['floor'], 'system': sys_, 'D_m': D, 'pts': P3, 'name': name, **k})
def water(id, sys_): r = RUNS.get(f"{'C' if sys_ == 'cold' else 'H'}-{id}"); return r and r['pts3d'][-1]
def solid_at(p, r, z0, z1): return [o['id'] for o, g in SOLID if o.get('id') and o['bottomRel'] < z1 - .005 and o['topRel'] > z0 + .005 and not o['id'].startswith(('GS', 'FS')) and g.distance(Point(p)) < r]
for w in out['wc']:
    X = w['alongDir']; Y = w['intoDir']; s = put(w['id'], 'wc', w['floor'], w['faceITM'], X, Y); FF = w['finishRel']; a = PP['wcAxisInWall_m']; il = ILS.get(w['id']); ax, ay, az = PP['wcInlet']; e = water(w['id'], 'cold'); lx, ly = local(s, e[0], e[1]); pipe(s, 'cold', PP['waterD'], [[*e[:2], e[2] - H0], at(s, lx, ay, e[2] - H0 - FF), at(s, lx, ay, az), at(s, ax, ay, az)], 'מים קרים למיכל ההדחה')
    below = solid_at(at(s, 0, a, 0)[:2], PP['core_m'] / 2, il, I['slabTop'][w['floor']]); up = solid_at(at(s, 0, a - .1, 0)[:2], PP['core_m'] / 2, I['slabTop'][w['floor']], FF + .02)
    drop = next((y / 100 for y in range(0, 80) if not solid_at(at(s, 0, a - y / 100, 0)[:2], PP['core_m'] / 2, il, I['slabTop'][w['floor']])), None); z = PP['fillAxis_m']
    w['drain'] = {'concreteBelow': below, 'beamInFill': up, 'turn_m': drop, 'dropITM': None if drop is None else [r3(v) for v in at(s, 0, a - drop, 0)[:2]]}
    if drop is None: print(w['id'], [(y, solid_at(at(s, 0, a - y / 100, 0)[:2], .08, il, I['slabTop'][w['floor']])) for y in range(0, 80, 10)], il)
    if up: pipe(s, 'sewage', PP['wcD'], [at(s, 0, a, -.06), at(s, 0, a, z)], 'ביוב האסלה: נעצר בקורה', blockedBy=up)
    else: pipe(s, 'sewage', PP['wcD'], [at(s, 0, a, -.06), at(s, 0, a, z), at(s, 0, a - drop, z), [*at(s, 0, a - drop, 0)[:2], il + PP['wcD'] / 2]], 'ביוב האסלה')
for b in out['basins']:
    n = nodes[b['id']]; p = [n['E'], n['N']]; a, Y, _ = min(edges(b['floor'], [b['ringITM'][0][0] * .5 + sum(q[0] for q in b['ringITM']) / len(b['ringITM']) * .5, b['ringITM'][0][1] * .5 + sum(q[1] for q in b['ringITM']) / len(b['ringITM']) * .5]), key=lambda e: e[2].distance(Point(p))); d = dot([p[0] - a[0], p[1] - a[1]], Y); o = [p[k] - Y[k] * d for k in (0, 1)]
    s = put(b['id'], 'basin', b['floor'], o, [Y[1], -Y[0]], Y); b['fromWall_m'] = r3(-d); V = PP['valveX_m']
    # the counter that the architect draws in front of this wall (one line parallel to it); none: a small cabinet
    ct = [[local(s, *q) for q in l] for l in BG['floors'][b['floor']]['groups']['details'] if len(l) == 2]; VA = I['vanity']
    ct = [sorted(q) for q in ct if abs(q[0][1] - q[1][1]) < .005 and VA['front_m'][0] < -q[0][1] < VA['front_m'][1] and min(q)[0] < -.05 and max(q)[0] > .05]
    if ct:
        lo, hi, dp = ct[0][0][0], ct[0][1][0], -ct[0][0][1]; ends = []; E0 = edges(b['floor'], at(s, 0, -.2, 0)[:2])
        for x in (lo, hi):   # an end on a wall of the room leaves the thickness of the wall finish
            near = min(e[2].distance(Point(at(s, x, -.2, 0)[:2])) for e in E0) < .03; ends.append(r3(x + (VA['finish_m'] if x < 0 else -VA['finish_m']) * near))
        b['counter'] = {'x': ends, 'depth_m': r3(dp), 'source': 'קו המשטח בתוכנית האדריכל (שכבת details ברקע)'}
    for y_, nm in (('cold', 'מים קרים לכיור'), ('hot', 'מים חמים לכיור')):
        e = water(b['id'], y_); lx, ly = local(s, e[0], e[1]); other = local(s, *water(b['id'], 'hot' if y_ == 'cold' else 'cold')[:2])[0]; x1 = V if lx > other else -V; c = PP['inWall_m']; pipe(s, y_, PP['waterD'], [[*e[:2], e[2] - H0], at(s, lx, c, e[2] - H0 - s['finishRel']), at(s, x1, c, e[2] - H0 - s['finishRel']), at(s, x1, 0, e[2] - H0 - s['finishRel'])], nm)
    wx, wy, wz = PP['basinWaste']; nx, ny = local(s, *p); pipe(s, 'sewage', PP['wasteD'], [at(s, wx, wy, wz), at(s, nx, min(ny, -.05), wz), [*at(s, nx, min(ny, -.05), 0)[:2], ILS[b['id']] + PP['wasteD'] / 2]], 'ניקוז הכיור')
for sh in out['showers']:
    fd = sh['drainITM']; c = Polygon(sh['ringITM']).centroid; E = edges(sh['floor'], [c.x, c.y]); hd = min(E, key=lambda e: e[2].distance(Point(fd))); sd = min((e for e in E if abs(dot(e[1], hd[1])) < .2), key=lambda e: e[2].distance(c)); nh, ns = hd[1], sd[1]
    k = dot([hd[0][j] - sd[0][j] for j in (0, 1)], nh); C0 = [sd[0][j] + nh[j] * k for j in (0, 1)]   # the corner of the head wall and the side wall
    for group in [LY['showers'][sh['id']]] + (['bath'] if sh['id'] in LY['baths'] else []):
        if group == 'shower_corner': s = put(sh['id'], group, sh['floor'], C0, [-v for v in nh], ns)
        else:
            g = LY['long']; o = [C0[j] - ns[j] * g['width_m'] for j in (0, 1)]; far = min((e for e in E if dot(e[1], nh) < -.9), key=lambda e: e[2].distance(c)); free = abs(dot([far[0][j] - C0[j] for j in (0, 1)], nh)) - g['length_m']
            s = put(sh['id'], group, sh['floor'], o, ns, nh, end=free > g['endGlassFrom_m'], freeBeyond_m=r3(free))
        s['label'] = sh['label']; m = PP['mixer'][group]; hb = PP['boxHalf_m']; c4 = PP['inWall_m']
        for y_, z, nm in (('cold', m['z'][0], 'מים קרים לסוללה'), ('hot', m['z'][1], 'מים חמים לסוללה')):
            e = water(sh['id'], y_); lx, ly = local(s, e[0], e[1]); e0 = [*e[:2], e[2] - H0]; ez = e[2] - H0 - s['finishRel']
            if group == 'shower_corner':
                pts = [e0, at(s, lx, c4, ez), at(s, lx, c4, z), at(s, -c4, c4, z), at(s, -c4, m['at'] + hb, z)] if lx > .2 else [e0, at(s, -c4, ly, ez), at(s, -c4, ly, z), at(s, -c4, m['at'] - hb if ly < m['at'] else m['at'] + hb, z)]
            else: pts = [e0, at(s, lx, c4, ez), at(s, lx, c4, z), at(s, m['at'] + (-hb if lx < m['at'] else hb), c4, z)]
            pipe(s, y_, PP['waterD'], pts, nm)
        dx, dy = PP['drain'][group]; nx, ny = local(s, *fd); pipe(s, 'sewage', PP['wasteD'], [at(s, dx, dy, PP['drainZ_m']), at(s, nx, ny, PP['drainZ_m']), [*fd, ILS[sh['drain']] + PP['wasteD'] / 2]], 'ניקוז המקלחת' if group != 'bath' else 'ניקוז האמבטיה')
# the floor of every shower: one plane that falls to the slim channel at the wall, cut out of the floor of its room
out['closure'] = I['closure']; out['wetFloors'] = {}; polys = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and q.area > 2e-3]; part = lambda q, **k: {'ringITM': ring(q), 'holesITM': [[[r3(x), r3(y)] for x, y in list(h.coords)[:-1]] for h in q.interiors], **k}
for sh in out['showers']:
    s = next(x for x in out['sets'] if x['id'] == sh['id'] and x['group'] != 'bath'); K = I['shower']['channel'][s['group']]; p2 = lambda x, y: at(s, x, y, 0)[:2]; X, Y = K['floor']['x'], K['floor']['y']; HX, HY = K['hole']['x'], K['hole']['y']
    box = lambda x, y: Polygon([p2(x[0], y[0]), p2(x[1], y[0]), p2(x[1], y[1]), p2(x[0], y[1])]); c = Polygon(sh['ringITM']).centroid
    rm = min((r for r in TR if r['floor'] == sh['floor'] and r['parts'] and Polygon(r['parts'][0]['ringITM']).contains(c)), key=lambda r: r['area']); whole = Polygon(rm['parts'][0]['ringITM'], rm['parts'][0].get('holesITM') or [])
    # to the wall itself where the shower stands at a wall
    wall = .06; grow = box((X[0] - (wall if s['group'] == 'shower_corner' else 0), X[1] + (wall if s['group'] == 'shower_long' else 0)), (Y[0] - (wall if s['group'] == 'shower_long' and not s.get('end') else 0), Y[1] + wall))
    inside = whole.intersection(grow); hole = box(HX, HY); o = p2(*K['from']); t = p2(K['from'][0] + K['to'][0], K['from'][1] + K['to'][1]); d = [t[k] - o[k] for k in (0, 1)]; S = I['shower']['slope']; run = abs((HX[0] if K['to'][0] > 0 else HX[1]) - K['from'][0]); full = abs(X[1] - X[0])
    fall = {'fromITM': [r3(v) for v in o], 'dir': [round(v, 6) for v in d], 'slope': S}
    out['wetFloors'][rm['room']] = [part(q) for q in polys(whole.difference(grow))] + [part(q, fall=fall, shower=sh['id']) for q in polys(inside.difference(hole))]
    sh['fall'] = {**fall, 'drop_m': r3(run * S), 'run_m': r3(run), 'length_m': K['length_m'], 'room': rm['room'], 'note': I['shower']['slopeNote'], 'holeITM': ring(hole), 'arrowsITM': [[[r3(v) for v in p2(K['from'][0] + K['to'][0] * a, y)] for a in (.18, run - .1)] for y in (HY[0] + .15, (HY[0] + HY[1]) / 2, HY[1] - .15)],
                  'edgesITM': [[[r3(v) for v in p2(*q)] for q in e] for e in K['open'] if s['group'] == 'shower_corner' or s.get('end')]}
    sh['fall']['concrete'] = sorted({o_['id'] for o_, g in SOLID if o_.get('id') and o_['topRel'] > I['slabTop'][sh['floor']] + .005 and o_['bottomRel'] < s['finishRel'] - .02 and g.intersection(hole).area > 1e-4})   # a beam or wall that stands where the channel lies
    # the lowest concrete-side point of the fall and the layers over the fill (screed, adhesive, tile): what is left for the fill
    sh['fall']['fillLeft_m'] = r3(-.055 - full * S + .15)
# what is behind each set: the block wall and what is on its other side at the same place
def behind(s):
    x, y = (0, .05) if s['group'] in ('basin', 'wc') else (-.05, PP['mixer'][s['group']]['at']) if s['group'] == 'shower_corner' else (PP['mixer'][s['group']]['at'], .05); p = Point(at(s, x, y, 0)[:2]); FF = s['finishRel']
    w = next((w for w in B['walls'] if w['floor'] == s['floor'] and LineString(w['axisITM']).buffer(w['thickness_m'] / 2 + .01, cap_style=2).contains(p)), None); return p, w, [] if w else [o['id'] for o, g in SOLID if o.get('id') and g.contains(p) and o['bottomRel'] < FF + .5 and o['topRel'] > FF + 1.1]
BH = [(s, *behind(s)) for s in out['sets'] if s['group'] != 'wc']; depth = lambda s: LY['wallDepth'][{'basin': 'basin', 'bath': 'bath'}.get(s['group'], 'shower')]
for j, (s, p, w, conc) in enumerate(BH):
    s['wall'] = w['id'] if w else None; s['wallT_m'] = w['thickness_m'] if w else None
    if conc: s['concrete'] = conc; out['wallChecks'].append({'kind': 'concrete', 'sets': [s['id']], 'group': s['group'], 'floor': s['floor'], 'wall': conc[0]})
    if not w and not conc: s['openBehind'] = True
    for s2, p2, w2, _ in BH[j + 1:]:
        if w and w2 and w['id'] == w2['id'] and s['id'] != s2['id'] and p.distance(p2) < .3 and depth(s) + depth(s2) > w['thickness_m'] - .01: out['wallChecks'].append({'kind': 'backToBack', 'sets': [s['id'], s2['id']], 'group': s['group'], 'floor': s['floor'], 'wall': w['id'], 'thickness_m': w['thickness_m'], 'needs_m': r3(depth(s) + depth(s2))})
# a place to stand in every bathroom: far from what stands in it, eyes towards the middle of it
for z in sorted({(x['floor'], x['label']) for x in out['wc']}):
    S_ = [x for x in out['wc'] + out['basins'] + out['showers'] if (x['floor'], x['label']) == z]; w = next(x for x in out['wc'] if (x['floor'], x['label']) == z)
    C_ = [x['faceITM'] if 'faceITM' in x else [Polygon(x['ringITM']).centroid.x, Polygon(x['ringITM']).centroid.y] for x in S_]; q0 = [w['faceITM'][k] - w['intoDir'][k] * .4 for k in (0, 1)]
    rg = min((r['ringITM'] for x in TR if x['floor'] == z[0] for r in [x] + x['parts'] if r.get('ringITM')), key=lambda r: (Polygon(r).distance(Point(q0)), Polygon(r).area)); fr = Polygon(rg).buffer(-I['view']['fromWall_m'])
    for x in S_:
        if 'ringITM' in x: fr = fr.difference(Polygon(x['ringITM']).buffer(.12))
        if x.get('counter'): s = next(q for q in out['sets'] if q['id'] == x['id']); fr = fr.difference(Polygon([at(s, u, v, 0)[:2] for u, v in ((x['counter']['x'][0], .05), (x['counter']['x'][1], .05), (x['counter']['x'][1], -x['counter']['depth_m'] - .1), (x['counter']['x'][0], -x['counter']['depth_m'] - .1))]))
    x0, y0, x1, y1 = fr.bounds; P_ = [(x0 + (x1 - x0) * i / 24, y0 + (y1 - y0) * j / 24) for i in range(25) for j in range(25)]; P_ = [p for p in P_ if fr.buffer(1e-6).contains(Point(p))]
    eye = max(P_, key=lambda p: min(math.dist(p, c) for c in C_) + sum(math.dist(p, c) for c in C_) / len(C_)); out['rooms'].append({'id': w['id'], 'floor': z[0], 'label': z[1], 'eyeITM': [r3(v) for v in eye], 'targetITM': [r3(sum(c[k] for c in C_) / len(C_)) for k in (0, 1)], 'finishRel': I['finish'][z[0]]})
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
    for x in out['sets']: print({k: v for k, v in x.items() if k not in ('originITM', 'alongDir', 'intoDir')})
    for x in out['wc']: print(x['id'], x['drain'])
    for x in out['wallChecks']: print(x)
    print('bad', bad)
