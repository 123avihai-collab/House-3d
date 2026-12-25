#!/usr/bin/env python3
"""Owner change with a doorway (owner-changes.json -> doorway, OC-20): a basement window becomes a door and the beams under it are
cancelled -> data/changes/doorway-geometry.json. Run after derive_joints.py. --check: fail when the saved file is stale.

walls : the drawn pieces of every wall version that holds the window, without the concrete under it (floor .. sill)
fill  : what the cancelled beams leave - their grooves inside the walls, and the gap under the beam of the next window up to its sill
"""
import json, os, sys
from shapely import affinity
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = 'data/changes/doorway-geometry.json'
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
P = lambda r, h=None: Polygon(r, h or []).buffer(0)
polys = lambda g: [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 0.002 and not q.buffer(-0.01).is_empty]
r3 = lambda c: [[round(x, 3), round(y, 3)] for x, y in list(c.coords)[:-1]]


def pieces(g, b, t):
    return [dict(ringITM=r3(q.exterior), holesITM=[r3(h) for h in q.interiors], bottomRel=b, topRel=t) for q in polys(g)]


def door_in_wall(c, fr, jd, pl, out):
    """a new door in a solid wall of the plan (OC-1, wall D): every version of the wall that the change shows, cut from the slab to the underside of the beam over it"""
    d = c['doorWall']['door']; (cx, cy), (ux, uy), hw, T = d['centerITM'], d['axisITM'], d['width_m'] / 2, 0.25; nx, ny = -uy, ux
    over = next(b for f in ('framing', 'floor-ground') for b in beams_of(J(f'data/structure/{f}.json')) if b['id'] == d['under']); z0, z1 = d['floorRel'], over['bottomRel']
    ring = lambda w, t: [[cx + ux * a + nx * b, cy + uy * a + ny * b] for a, b in ((-w, -t), (w, -t), (w, t), (-w, t))]
    door, walls = P(ring(hw, T)), {}
    for k, w in {**jd['elements'], **jd['bodies']}.items():
        if not k.startswith('basement:BW') or c['id'] not in k: continue
        ps, cut = [], 0
        for p in w['pieces']:
            g, b, t = P(p['ringITM'], p.get('holesITM')), p['bottomRel'], p['topRel']; lo, hi = max(b, z0), min(t, z1); m = g.intersection(door).area
            if m < 0.05 or hi - lo < 1e-6: ps.append(p); continue
            cut += m * (hi - lo)
            if b < lo: ps.append(dict(p, topRel=lo))
            ps += pieces(g.difference(door), lo, hi)
            if t > hi: ps.append(dict(p, bottomRel=hi))
        if cut: walls[k.split(':')[1]] = dict(pieces=ps, removed_m3=round(cut, 3))
    if not walls: raise SystemExit(f"{c['id']}: no wall at the door")
    # its plaster: the faces of the wall beside it, once as in the plan and once open at the door
    rep, add = [], []
    for s in pl:
        if s.get('floor') != 'unit' or not s.get('a') or s['type'] not in ('interior', 'exterior'): continue
        at = lambda q: ((q[0] - cx) * ux + (q[1] - cy) * uy, (q[0] - cx) * nx + (q[1] - cy) * ny); (a, da), (b, db) = at(s['a']), at(s['b'])
        if abs(da) > T or abs(db) > T or min(a, b) > hw or max(a, b) < -hw or abs(a - b) < 0.3 or s['z0'] >= z1: continue
        L = abs(b - a); e = sorted(((-hw - a) * (1 if b > a else -1), (hw - a) * (1 if b > a else -1)))
        rep.append(s['key']); low = z0 if s['type'] == 'exterior' else s['z0']   # outside: down to the lowered floor
        add.append({**s, 'key': s['key'] + f"~{c['id']}", 'z0': low, 'openings': [dict(id=d['id'], s0=round(max(0, e[0]), 3), s1=round(min(L, e[1]), 3), z0=z0, z1=z1)], 'variant': dict(change=c['id'], show='changed'), 'status': 'provisional'})
    if len(add) != 2: raise SystemExit(f"{c['id']}: {len(add)} plaster faces at the door")
    out['changes'][c['id']] = dict(walls=walls, door=dict(id=d['id'], name=d['name'], centerITM=d['centerITM'], width_m=d['width_m'], axisITM=d['axisITM'], floorRel=z0, finishRel=d['finishRel'], headRel=z1, under=d['under'], hinge=d['hinge'], swing=d['swing']), plaster=dict(replaces=rep, add=add), source=d['source'])
    print(c['id'], 'door', {k: v['removed_m3'] for k, v in walls.items()}, 'head', z1, 'clear', round(z1 - d['finishRel'], 2))
    return walls


def beams_of(o):
    if isinstance(o, dict):
        if 'axisITM' in o and 'bottomRel' in o and 'id' in o: yield o
        for v in o.values(): yield from beams_of(v)
    elif isinstance(o, list):
        for v in o: yield from beams_of(v)


def main():
    fr, jd = J('data/structure/framing.json'), J('data/structure/joint-display.json')
    ops = {o['id']: o for o in J('data/architecture/openings.json')['openings']}
    pl = J('data/finishes/plaster/surfaces.json')['walls'] if os.path.exists(os.path.join(ROOT, 'data/finishes/plaster/surfaces.json')) else []
    cutBy = {}   # the walls of another change, already opened by its door
    out = {'_doc': 'נגזר אוטומטית ע"י tools/derive_doorway.py – לא לערוך ידנית.', 'changes': {}}
    for c in J('data/changes/owner-changes.json')['changes']:
        if c.get('doorWall', {}).get('door'): cutBy.update(door_in_wall(c, fr, jd, pl, out))
        d = c.get('doorway')
        if not d: continue
        o = ops[d['window']]; door = P(o['cutITM']); z0, z1 = d['floorRel'], o['sillRel']; (ux, uy), cen, W = o['axisITM'], o['centerITM'], o['width_m']
        solid = unary_union([P(w['footprintITM'], w.get('holesITM')) for w in fr['basementWalls']]); extra = None
        if d.get('widen'):   # wider than the window: by widen.m, along (1) or against (-1) the axis of the window (widen.side)
            m = d['widen']['m']; move = lambda g, k: affinity.translate(g, ux * k, uy * k); side = d['widen']['side']
            strip = door
            for i in range(1, 19): strip = strip.union(move(door, side * m * i / 18))
            strip = strip.convex_hull; extra = strip.difference(door.buffer(0.001)); door = strip; W += m; cen = [cen[0] + ux * side * m / 2, cen[1] + uy * side * m / 2]
        wide = door.buffer(0.006, join_style=2)
        beams = {b['id']: b for b in fr['groundBeams'] if b['id'] in d['beams']}
        rect = {k: LineString(b['axisITM']).buffer(b['width_m'] / 2, cap_style=2) for k, b in beams.items()}
        walls = {}
        for k, w in {**jd['elements'], **jd['bodies']}.items():
            if not k.startswith('basement:BW'): continue
            ps, cut = [], 0
            for p in cutBy.get(k.split(':')[1], w)['pieces']:
                g, b, t = P(p['ringITM'], p.get('holesITM')), p['bottomRel'], p['topRel']
                if extra is not None and b >= z1 - 1e-6 and b < o['headRel'] - 1e-6 and g.intersection(extra).area > 0.5 * extra.area:   # beside the window, up to the head of the door
                    hi = min(t, o['headRel']); cut += g.intersection(extra).area * (hi - b); ps += pieces(g.difference(wide), b, hi); ps += [dict(p, bottomRel=hi)] if t > hi else []; continue
                if g.intersection(door).area < 0.5 * door.area or b >= z1 or t <= z0: ps.append(p); continue
                lo, hi = max(b, z0), min(t, z1); cut += g.intersection(door).area * (hi - lo)
                if b < lo: ps.append(dict(p, topRel=lo))
                ps += pieces(g.difference(wide), lo, hi)
                if t > hi: ps.append(dict(p, bottomRel=hi))
            if cut: walls[k.split(':')[1]] = dict(pieces=ps, removed_m3=round(cut, 3))
        fill, done = [], wide
        for k, b in beams.items():
            fill += pieces(rect[k].intersection(solid).difference(done), b['bottomRel'], b['topRel'])
            if k == d['closeUnderBeam']: fill += pieces(rect[k].difference(solid.buffer(0.002)).difference(done), z0, z1)
            done = done.union(rect[k].buffer(0.001))
        if not walls: raise SystemExit(f"{c['id']}: no wall under {d['window']}")
        out['changes'][c['id']] = dict(walls=walls, fill=fill, door=dict(centerITM=[round(x, 4) for x in cen], width_m=round(W, 3), axisITM=o['axisITM'], headRel=o['headRel']), beams={k: dict(ringITM=r3(rect[k].exterior), bottomRel=b['bottomRel'], topRel=b['topRel']) for k, b in beams.items()}, source=d['source'])
        print(c['id'], {k: v['removed_m3'] for k, v in walls.items()}, 'fill', len(fill), [(round(P(f['ringITM']).area, 3), f['bottomRel'], f['topRel']) for f in fill])
    s = json.dumps(out, ensure_ascii=False, indent=1); path = os.path.join(ROOT, OUT)
    if '--check' in sys.argv:
        if not os.path.exists(path) or open(path, encoding='utf-8').read() != s: raise SystemExit(f'{OUT} is stale: run python3 tools/derive_doorway.py')
    else: open(path, 'w', encoding='utf-8').write(s)


if __name__ == '__main__':
    main()
