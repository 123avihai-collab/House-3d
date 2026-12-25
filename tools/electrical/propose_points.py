#!/usr/bin/env python3
"""ח4 – electrical points per room (lighting, sockets, power, 3-phase, shutters, comm) + LED cove.

Counts per zone: tools/electrical/points-inputs.json (from Avihai's Excel, draft). Positions: planning rules + the
architect's furniture blocks (sources/plumbing/אינסטלציה חתכים הכל.dxf, I-FURN / Q-SPCQ / P-SANR-FIXT, the same placement
chain as the plumbing layer). Everything written is a design proposal (status "proposal" / "provisional").

The conduits, the circuits and the panel: tools/electrical/propose_circuits.py (run it after this one).
Output: data/electrical/points.json.  Run: python3 tools/electrical/propose_points.py
"""
import json, math, os, re, sys
from collections import defaultdict
import ezdxf
from shapely.geometry import Polygon, Point, LineString, MultiLineString, box
from shapely.ops import unary_union, nearest_points

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'plumbing'))
import georef as G  # noqa: E402

J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
r3 = lambda v: round(float(v), 3)
INP = J('tools/electrical/points-inputs.json')
H0 = J('data/site/origin.json')['H0']
FR = INP['frame']; OU, UU, VV = FR['origin'], FR['u'], FR['v']
RU = INP['rules']; HT = INP['heights']
FLOOR_REL = {'site': 0.0, 'unit': -2.60, 'ground': 0.0, 'first': 3.85, 'roof': 6.90}
ROOF_TOP_REL = 6.90  # RS1 topRel (data/structure/floor-first.json ceiling) – roof build-up unknown


def to_loc(E, N):
    d = (E - OU[0], N - OU[1]); return (d[0] * VV[0] + d[1] * VV[1], d[0] * UU[0] + d[1] * UU[1])


def to_itm(v, u):
    return (OU[0] + v * VV[0] + u * UU[0], OU[1] + v * VV[1] + u * UU[1])


def lpoly(ring): return Polygon([to_loc(*p) for p in ring]).buffer(0)


# ---------------------------------------------------------------- sources
rooms = {r['key']: r for r in J('data/architecture/rooms.json')['rooms']}
tiling = J('data/finishes/tiling/surfaces.json')['rooms']
UL = J('data/architecture/unit-layout.json')   # partitions, doors and furniture of the housing units (the owner's sketch)
openings = J('data/architecture/openings.json')['openings'] + UL['doors']
OPN = {o['id']: o for o in openings}
ceilings = J('data/finishes/plaster/surfaces.json')['ceilings']
drop = J('data/finishes/dropped-ceiling.json')
DROP_REL = drop['floors']['ground']['height_rel']
def drop_at(floor, zrel, rt, v, u):
    """the level of the gypsum at a place under a ceiling at zrel, or None where there is none"""
    for A in drop['floors'].values():
        if A['floor'] != floor or A.get('outdoor') or A.get('only') or rt in A.get('excludeRoomTypes', []) or not (A.get('aboveRel', -9) < zrel < A.get('belowRel', 99)): continue
        return next((r['height_rel'] for r in A.get('regions', []) if r['rect'][0] <= v <= r['rect'][1] and r['rect'][2] <= u <= r['rect'][3]), A['height_rel'])
    return None
supply = J('data/electrical/supply.json'); units = J('data/electrical/units.json')
proposal = J('data/plumbing/proposal.json')

ceil_polys = defaultdict(list)   # floor -> [(poly, soffitRel, slab, roomType)]
for c in ceilings:
    p = lpoly(c['ringITM'])
    for h in c.get('holesITM') or []: p = p.difference(lpoly(h))
    ceil_polys[c['floor']].append((p, float(c['z']), c['slab'], c.get('roomType')))


def ceiling_at(floor, v, u):
    """(soffitRel, slab, isDrop, level of the gypsum) of the ceiling above (v,u)"""
    pt = Point(v, u); best = None
    for p, z, slab, rt in ceil_polys.get(floor, []):
        d = p.distance(pt)
        if best is None or d < best[0]: best = (d, z, slab, rt)
    if best is None: return None
    _, z, slab, rt = best
    g = drop_at(floor, z, rt, v, u)
    return z, slab, g is not None, g


# furniture from the architect blocks (same chain as plan-background)
def furniture():
    net = J('data/plumbing/network.json'); bas = J('data/structure/basement.json')
    to_itm_f = G.make_to_itm(net['placement'], bas['k11ToK400']['translation_pt'])
    msp = ezdxf.readfile(os.path.join(ROOT, G.DXF)).modelspace()
    out = defaultdict(list)
    for fl, blk in G.BLOCK.items():
        f = to_itm_f(fl); ins = next(e for e in msp.query('INSERT') if e.dxf.name == blk)
        for v in ins.virtual_entities():
            if v.dxftype() != 'INSERT' or v.dxf.layer not in ('I-FURN', 'Q-SPCQ', 'P-SANR-FIXT'): continue
            name = re.sub(r'-(V?\d+)-.*$', '', v.dxf.name)
            pts = []
            try:
                for s in v.virtual_entities():
                    if s.dxftype() == 'LINE': pts += [(s.dxf.start.x, s.dxf.start.y), (s.dxf.end.x, s.dxf.end.y)]
                    elif s.dxftype() == 'LWPOLYLINE': pts += [tuple(q) for q in s.get_points('xy')]
                    elif s.dxftype() in ('ARC', 'CIRCLE'): c, r = s.dxf.center, s.dxf.radius; pts += [(c.x - r, c.y - r), (c.x + r, c.y + r)]
            except Exception: pass
            if not pts: pts = [(v.dxf.insert.x, v.dxf.insert.y)]
            lp = [to_loc(*f(x, y)) for x, y in pts]
            vs, us = [p[0] for p in lp], [p[1] for p in lp]
            out[fl].append({'name': name, 'layer': v.dxf.layer, 'box': (min(vs), max(vs), min(us), max(us)), 'ins': to_loc(*f(v.dxf.insert.x, v.dxf.insert.y))})
    # the first-floor xref repeats the ground living furniture at the same place – drop duplicates
    gset = {(round(x['ins'][0], 1), round(x['ins'][1], 1)) for x in out['ground']}
    out['first'] = [x for x in out['first'] if (round(x['ins'][0], 1), round(x['ins'][1], 1)) not in gset]
    return out


FURN = furniture()


def furn_find(floor, key, zonepoly=None):
    pats = {'sofa': 'Sofa', 'fridge': 'מקרר', 'kitchenSink': 'כיור מלבני', 'cooktop': 'Cooktop', 'washer1': 'כביסה', 'washer2': 'כביסה',
            'bed': 'Bed|מיטה', 'basin': 'כיור', 'shower': 'מקלחון', 'wc': 'toilet'}
    c = [x for x in FURN[floor] if re.search(pats[key], x['name'])]
    if zonepoly is not None:
        c = [x for x in c if zonepoly.buffer(0.05).contains(Point((x['box'][0] + x['box'][1]) / 2, (x['box'][2] + x['box'][3]) / 2))]
    c.sort(key=lambda x: (x['ins'][0], x['ins'][1]))
    if key == 'washer2': return c[1:2]
    if key == 'washer1': return c[:1]
    return c


ROLE = {'bed': 'Bed', 'basin': 'כיור', 'shower': 'מקלחון', 'wc': 'toilet', 'sofa': 'Sofa'}
for t in UL['items']:
    q = [to_loc(*p) for p in t['ringITM']]; b = (min(a for a, _ in q), max(a for a, _ in q), min(a for _, a in q), max(a for _, a in q))
    if t['kind'] in ROLE: FURN['unit'].append({'name': ROLE[t['kind']], 'layer': 'sketch', 'box': b, 'ins': ((b[0] + b[1]) / 2, (b[2] + b[3]) / 2)})


def partitions():
    """the partitions of the units, open at the doors"""
    out = []
    for w in UL['walls']:
        a, b = (to_loc(*p) for p in w['axisITM']); L = w['length_m']; d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); at = lambda s: (a[0] + d[0] * s, a[1] + d[1] * s)
        g = LineString([a, b]).buffer(w['thickness_m'] / 2, cap_style=2)
        for o in w['openings']: g = g.difference(LineString([at(o['s0']), at(o['s1'])]).buffer(0.2, cap_style=2))
        out.append(g)
    return unary_union(out)


PART = partitions()
def rpoly(r):
    """a room, without the partitions that stand in it"""
    p = lpoly(r['ringITM']); return p.difference(PART).buffer(0) if r['floor'] == 'unit' else p


# ---------------------------------------------------------------- geometry helpers
def wall_edges(roompoly, zonepoly):
    """wall segments of the room ring (interior faces) that bound the zone: [(a, b, inwardNormal)]"""
    out = []
    rings = [r for g in getattr(roompoly, 'geoms', [roompoly]) for r in (g.exterior, *g.interiors)]
    for ring in rings:
        cs = list(ring.coords)
        for i in range(len(cs) - 1):
            a, b = cs[i], cs[i + 1]; L = math.dist(a, b)
            if L < 0.25: continue
            seg = LineString([a, b]).intersection(zonepoly.buffer(0.02))
            if seg.is_empty: continue
            parts = [seg] if seg.geom_type == 'LineString' else [g for g in getattr(seg, 'geoms', []) if g.geom_type == 'LineString']
            t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); n = (-t[1], t[0])
            mid = ((a[0] + b[0]) / 2 + n[0] * 0.05, (a[1] + b[1]) / 2 + n[1] * 0.05)
            if not roompoly.contains(Point(mid)): n = (-n[0], -n[1])
            for s in parts:
                if s.length >= 0.25: out.append((s.coords[0], s.coords[-1], n))
    return out


def real_walls(edges, floor, outdoor=False):
    """drop edges that face open space (gallery railing over the void): 5 cm outward is inside a room of the same floor.
    Outdoor zones keep only the house walls (40 cm outward is inside a room)."""
    rps = [rpoly(r) for r in rooms.values() if r['floor'] == floor]
    out = []
    for a, b, n in edges:
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        q = Point(m[0] - n[0] * 0.05, m[1] - n[1] * 0.05)
        if any(rp.contains(q) for rp in rps): continue
        if outdoor and not any(rp.contains(Point(m[0] - n[0] * 0.45, m[1] - n[1] * 0.45)) for rp in rps): continue
        out.append((a, b, n))
    return out


def opening_spans(floor):
    sp = []
    for o in openings:
        if o['floor'] != floor: continue
        c = to_loc(*o['centerITM']); ax = o['axisITM']; a = (ax[0] * VV[0] + ax[1] * VV[1], ax[0] * UU[0] + ax[1] * UU[1])
        w = o['width_m'] / 2 + RU['openingSetback_m']
        sp.append((o['id'], LineString([(c[0] - a[0] * w, c[1] - a[1] * w), (c[0] + a[0] * w, c[1] + a[1] * w)]).buffer(0.45, cap_style=2)))
    return sp


def free_segments(edges, floor, taken=()):
    """wall edges minus openings / corners, as (a, b, n, length) pieces"""
    spans = unary_union([s for _, s in opening_spans(floor)]) if opening_spans(floor) else None
    out = []
    for a, b, n in edges:
        L = math.dist(a, b)
        if L < 2 * RU['cornerSetback_m'] + 0.1: continue
        t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        a2 = (a[0] + t[0] * RU['cornerSetback_m'], a[1] + t[1] * RU['cornerSetback_m']); b2 = (b[0] - t[0] * RU['cornerSetback_m'], b[1] - t[1] * RU['cornerSetback_m'])
        seg = LineString([a2, b2])
        if spans is not None: seg = seg.difference(spans)
        for p in taken: seg = seg.difference(Point(p).buffer(RU['minSpacing_m']))
        parts = [seg] if seg.geom_type == 'LineString' else [g for g in getattr(seg, 'geoms', []) if g.geom_type == 'LineString']
        for s in parts:
            if s.length > 0.05: out.append((s.coords[0], s.coords[-1], n, s.length))
    return out


def snap_to_wall(edges, v, u, normal=None):
    best = None
    for a, b, n in edges:
        if normal is not None and n[0] * normal[0] + n[1] * normal[1] < 0.7: continue
        q = nearest_points(LineString([a, b]), Point(v, u))[0]; d = q.distance(Point(v, u))
        if best is None or d < best[0]: best = (d, (q.x, q.y), n)
    return best


NORM = {'+v': (1, 0), '-v': (-1, 0), '+u': (0, 1), '-u': (0, -1)}


def is_exterior(n, p, floor):
    q = Point(p[0] - n[0] * 0.6, p[1] - n[1] * 0.6)
    return not any(rpoly(r).contains(q) for r in rooms.values() if r['floor'] == floor)


def kmeans_points(poly, n):
    if n <= 0 or poly.is_empty: return []
    v0, u0, v1, u1 = poly.bounds; step = 0.1
    S = [(v0 + (i + .5) * step, u0 + (j + .5) * step) for i in range(int((v1 - v0) / step) + 1) for j in range(int((u1 - u0) / step) + 1)]
    S = [p for p in S if poly.contains(Point(p))]
    if not S: return [poly.representative_point().coords[0]] * n
    cx = sum(p[0] for p in S) / len(S); cy = sum(p[1] for p in S) / len(S)
    C = [min(S, key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)]
    while len(C) < n: C.append(max(S, key=lambda p: min((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 for c in C)))
    for _ in range(40):
        grp = [[] for _ in C]
        for p in S: grp[min(range(len(C)), key=lambda k: (p[0] - C[k][0]) ** 2 + (p[1] - C[k][1]) ** 2)].append(p)
        C = [(sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g)) if g else C[k] for k, g in enumerate(grp)]
    C = [c if poly.contains(Point(c)) else nearest_points(poly.buffer(-0.05), Point(c))[0].coords[0] for c in C]
    return sorted(C, key=lambda c: (round(c[1], 1), c[0]))


# ---------------------------------------------------------------- zones
TYPE_INFO = {'מ': 'תאורה', 'ש': 'שקע', 'כ': 'כוח', 'ת': 'תלת פאזי', 'ר': 'תריס', 'נ': 'תקשורת', 'switch': 'מפסק'}
LAYER = {'מ': 'lighting', 'ש': 'sockets', 'כ': 'elPower', 'ת': 'elPower', 'ר': 'switches', 'נ': 'comm', 'switch': 'switches'}
points, zones_out, checks, warnings = [], [], [], []
pid = defaultdict(int)


def zone_poly(z):
    if z.get('room'):
        rp = rpoly(rooms[z['room']])
    elif z.get('tilingRoom'):
        t = next(t for t in tiling if t.get('roomName') == z['tilingRoom'] and t['floor'] == z['tilingFloor'])
        rp = lpoly(t['ringITM'])
    else:
        return None, None
    zp = rp
    if z.get('clip'): v0, v1, u0, u1 = z['clip']; zp = rp.intersection(box(v0, u0, v1, u1))
    if z.get('clipAny'): zp = rp.intersection(unary_union([box(a, c, b, d) for a, b, c, d in z['clipAny']]))
    return rp, zp.buffer(0)


def add_point(z, typ, role, label, v, u, h, mount, normal=None, floor=None, floor_rel=None, extra=None):
    floor = floor or z['floor']
    frel = FLOOR_REL[floor] if floor_rel is None else floor_rel
    pid[z['id']] += 1
    E, N = to_itm(v, u)
    nITM = None
    if normal is not None: nITM = [r3(normal[0] * VV[0] + normal[1] * UU[0]), r3(normal[0] * VV[1] + normal[1] * UU[1])]
    hrel = (h if isinstance(h, (int, float)) else HT[h])
    p = {'id': f"{z['id']}-{pid[z['id']]:02d}", 'zone': z['id'], 'floor': floor, 'type': typ, 'typeName': TYPE_INFO.get(typ, typ), 'role': role, 'label': label,
         'ITM': [r3(E), r3(N)], 'loc': [r3(v), r3(u)], 'mount': mount, 'normalITM': nITM, 'normalLoc': list(normal) if normal else None,
         'floorRel': r3(frel), 'heightAboveFloor': r3(hrel) if mount in ('wall', 'island', 'post') else None,
         'H': r3(H0 + frel + hrel) if mount in ('wall', 'island', 'post') else None, 'layer': LAYER.get(typ, 'elPower'), 'status': 'proposal',
         'heightKey': h if isinstance(h, str) else None}
    if mount in ('island', 'floorBox') and floor in SLAB_REL: p['slabRel'] = SLAB_REL[floor]   # the box stands on the concrete, under the screed
    if extra: p.update(extra)
    points.append(p); return p


SLAB_REL = {fl: min(t['slabTop'] for t in J('data/finishes/tiling/surfaces.json')['rooms'] if t['floor'] == fl and t['slabTop'] is not None and t['area'] > 6) for fl in ('unit', 'ground', 'first')}


def place_ceiling(z, pts_vu, label, role='ceilingLight', typ='מ'):
    out = []
    for v, u in pts_vu:
        c = ceiling_at(z['floor'], v, u); top = z['floor'] == 'unit' and c and c[0] > RU['openAbove_m']
        if top:
            zin = zone_poly(z)[1].buffer(-.4)   # over a stair opening there is no ceiling to hang it on: the nearest place that has one
            alt = [(math.hypot(a, b), v + a, u + b, ceiling_at(z['floor'], v + a, u + b)) for a in [i / 10 for i in range(-30, 31)] for b in [i / 10 for i in range(-30, 31)] if zin.contains(Point(v + a, u + b))]
            alt = [x for x in alt if x[3] and x[3][0] < RU['openAbove_m'] and all(math.dist(x[1:3], q['loc']) > 1 for q in points if q['zone'] == z['id'] and q['mount'] == 'ceiling') and all((x[1], x[2]) != tuple(q) and math.dist(x[1:3], q) > 1 for q in pts_vu if (ceiling_at(z['floor'], *q) or [9])[0] < RU['openAbove_m'])]
            if not alt: continue
            _, v, u, c = min(alt, key=lambda x: x[0]); v, u = float(v), float(u)
        if c is None: continue
        zrel, slab, isdrop, g = c
        crel = g if isdrop else zrel
        p = add_point(z, typ, role, label, v, u, 0, 'ceiling')
        p['H'] = r3(H0 + crel); p['ceilingRel'] = r3(crel); p['ceiling'] = ('הנמכת גבס ‎+%.2f' % crel) if isdrop else f'תקרת בטון {slab} ‎{zrel:+.2f}'
        p['slab'] = slab; p['inDrop'] = isdrop; p['soffitRel'] = r3(zrel); out.append(p)
    return out


def bed_head(bed, edges):
    v0, v1, u0, u1 = bed['box']
    sides = {'-v': ((v0, (u0 + u1) / 2), (1, 0)), '+v': ((v1, (u0 + u1) / 2), (-1, 0)), '-u': (((v0 + v1) / 2, u0), (0, 1)), '+u': (((v0 + v1) / 2, u1), (0, -1))}
    best = None
    for k, (c, inward) in sides.items():
        if abs((v1 - v0) - (u1 - u0)) > 0.2 and 'שידות' not in bed['name'] and (k in ('-v', '+v')) != (v1 - v0 > u1 - u0): continue   # the head is at a short side
        s = snap_to_wall(edges, c[0], c[1], inward)
        if s and (best is None or s[0] < best[0]): best = (s[0], k, s[1], s[2])
    return best


def run_zone(z):
    rp, zp = zone_poly(z)
    note = []
    if z['id'] == 'R-ROOF': return roof_zone(z)
    if z.get('pts'): return outdoor_zone(z)
    edges = real_walls(wall_edges(rp, zp), z['floor'], z.get('outdoor'))
    cnt = {k: n + z.get('extra', {}).get(k, 0) for k, n in z['counts'].items()}; placed = defaultdict(int)
    taken = []

    def wall_pt(typ, role, label, v, u, normal, h, floor=None, floor_rel=None, extra=None):
        ed = edges
        if floor and floor != z['floor']:   # anchor on another floor (stair): snap to the room there
            rr = [rpoly(r) for r in rooms.values() if r['floor'] == floor and rpoly(r).buffer(0.6).contains(Point(v, u))]
            ed = [e for q in rr for e in wall_edges(q, q)]
        s = snap_to_wall(ed, v, u, normal)
        if s and s[0] < 0.6: (v, u), normal = s[1], s[2]
        p = add_point(z, typ, role, label, v, u, h, 'wall', normal, floor, floor_rel, extra); taken.append((v, u))
        if typ in cnt: placed[typ] += 1
        return p

    # explicit anchors
    for a in z.get('anchors', []):
        h = a.get('h', 'socket'); typ = a['type']
        if a.get('mount') == 'plenum':
            zz = dict(z, id=z['id'])
            v, u = a['at']; p = add_point(z, typ, a['role'], a['label'], v, u, 0, 'plenum')
            c = ceiling_at(z['floor'], v, u); p['H'] = r3(H0 + (DROP_REL + c[0]) / 2); p['ceilingRel'] = r3(DROP_REL); p['inDrop'] = True; p['dropAt'] = r3(DROP_REL); p['soffitRel'] = r3(c[0])
            p['plenum'] = f'בין ההנמכה ‎+{DROP_REL:.2f} לתחתית התקרה ‎+{c[0]:.2f} – {round((c[0] - DROP_REL) * 100)} ס"מ'
            placed[typ] += 1; continue
        if a.get('atFurniture'):
            fs = furn_find(z['floor'], a['atFurniture'])
            if not fs: warnings.append(f"{z['id']}: לא נמצא רהיט {a['atFurniture']}"); continue
            f = fs[0]; cv, cu = (f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2
            if a.get('island'):
                v, u = cv + a.get('dv', 0), cu + a.get('du', 0)
                p = add_point(z, typ, a['role'], a['label'], v, u, h, 'island', (1, 0) if a.get('dv', 0) >= 0 else (-1, 0)); placed[typ] += 1
                p['note'] = 'בתוך האי – הזנה מהרצפה'; continue
            if a['atFurniture'] == 'sofa':
                v, u = f['box'][0], f['box'][3] + 0.25
                s = snap_to_wall(edges, v, u)
                if s and s[0] > 0.8:   # sofa stands free – floor box at its end
                    p = add_point(z, typ, a['role'], a['label'] + ' (קופסת רצפה)', v, u, 0.0, 'floorBox'); p['H'] = r3(H0 + FLOOR_REL[z['floor']]); placed[typ] += 1; continue
            s = snap_to_wall(edges, cv, cu)
            wall_pt(typ, a['role'], a['label'], s[1][0], s[1][1], s[2], h); continue
        n = NORM.get(a.get('normal')) if a.get('normal') else None
        frel = a.get('floorRel')
        wall_pt(typ if typ != 'switch' else 'switch', a['role'], a['label'], a['at'][0], a['at'][1], n, h, a.get('floor'), frel, {'outlets': a['outlets']} if a.get('outlets') else None)

    # shutters: switch beside the window jamb, inside
    for oid in z.get('shutters', []):
        o = OPN[oid]; c = to_loc(*o['centerITM']); ax = o['axisITM']; a = (ax[0] * VV[0] + ax[1] * VV[1], ax[0] * UU[0] + ax[1] * UU[1])
        cands = []
        for sgn in (1, -1):
            q = (c[0] + sgn * a[0] * (o['width_m'] / 2 + RU['openingSetback_m']), c[1] + sgn * a[1] * (o['width_m'] / 2 + RU['openingSetback_m']))
            s = snap_to_wall(edges, *q)
            if s and s[0] < 0.5 and zp.buffer(0.3).contains(Point(s[1])): cands.append((s[0], s[1], s[2]))
        if not cands:
            s = snap_to_wall(edges, *c); cands = [(0, s[1], s[2])]; warnings.append(f'{oid}: אין קיר פנוי ליד החלון למפסק התריס – הונח מול החלון')
        _, q, n = min(cands, key=lambda x: x[0])
        p = wall_pt('ר', 'shutter', f'מפסק תריס חשמלי {oid} + הזנה למנוע בראש החלון', q[0], q[1], n, 'shutterSwitch')
        p['window'] = oid; p['windowHeadRel'] = o.get('headRel')

    # beds -> 2 bedside sockets + TV/comm on the opposite wall
    beds = furn_find(z['floor'], 'bed', zp); bedSw = []
    for bed in beds[:1]:
        hb = bed_head(bed, edges)
        if not hb: continue
        _, side, (hv, hu), n = hb
        v0, v1, u0, u1 = bed['box']
        along = (0, 1) if side in ('-v', '+v') else (1, 0)
        table = RU['nightstandMid_m']; half = ((u1 - u0) if side in ('-v', '+v') else (v1 - v0)) / 2 + (-table if 'שידות' in bed['name'] else table)   # over the nightstand, drawn or not
        whole = real_walls(wall_edges(rp, rp), z['floor'])   # the head wall may run on past the part of the room that is this zone
        for sg in (-1, 1):
            if cnt.get('ש', 0) - placed['ש'] <= 0: break
            q = (hv + along[0] * sg * half, hu + along[1] * sg * half); m, t = n, (-along[0] * sg, -along[1] * sg); sd = snap_to_wall(whole, *q, n)
            if not sd or sd[0] > 0.05:   # the bed stands against the wall on this side: on that wall, at the head
                w = snap_to_wall(edges, q[0] + n[0] * table, q[1] + n[1] * table, t); q, m, t = w[1], t, n
            p = wall_pt('ש', 'bedSocket', 'שקע ליד המיטה', *q, m, 'bedSocket'); bedSw.append((p['loc'][0] + t[0] * RU['bedSwitchFromSocket_m'], p['loc'][1] + t[1] * RU['bedSwitchFromSocket_m'], p['normalLoc']))
        # opposite wall: comm (TV)
        opp = (-n[0], -n[1]); c = RU['cornerSetback_m']; s = None
        for a, b, m in edges:   # the wall the bed looks at: in front of it, the nearest one that faces it
            L = math.dist(a, b)
            if m[0] * opp[0] + m[1] * opp[1] < 0.7 or L < 2 * c + 0.25: continue
            q = nearest_points(LineString([(a[0] + (b[0] - a[0]) * c / L, a[1] + (b[1] - a[1]) * c / L), (b[0] - (b[0] - a[0]) * c / L, b[1] - (b[1] - a[1]) * c / L)]), Point(hv, hu))[0]
            side_, front = abs((q.x - hv) * along[0] + (q.y - hu) * along[1]), (q.x - hv) * n[0] + (q.y - hu) * n[1]
            if front > 1.5 and side_ < 1.2 and (s is None or front < s[0]): s = (front, (q.x, q.y), m)
        if s and cnt.get('נ', 0) - placed['נ'] > 0:
            wall_pt('נ', 'tv', 'תקשורת + טלוויזיה (מול המיטה)', s[1][0], s[1][1], s[2], 'comm')
            if cnt.get('ש', 0) - placed['ש'] > 0:
                wall_pt('ש', 'socket', 'שקע לטלוויזיה', s[1][0] + along[0] * 0.25, s[1][1] + along[1] * 0.25, s[2], 'socket')
        z.setdefault('_bedWall', n)

    # wet rooms: socket by the basin, heater, mirror light
    if z.get('wet'):
        fx = furn_find(z['floor'], 'basin', zp)
        sh = [Point((f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2) for f in furn_find(z['floor'], 'shower', zp)]
        if fx and cnt.get('ש', 0) - placed['ש'] > 0:
            f = fx[0]; cv, cu = (f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2
            s = snap_to_wall(edges, cv, cu); n = s[2]; t = (-n[1], n[0])
            for sg in (1, -1):
                q = (s[1][0] + t[0] * sg * 0.45, s[1][1] + t[1] * sg * 0.45)
                if all(Point(q).distance(x) > RU['showerClear_m'] for x in sh): break
            wall_pt('ש', 'wetSocket', 'שקע ליד הכיור (מוגן, בפחת 30mA)', q[0], q[1], n, 'wetSocket')
            if cnt.get('מ', 0) >= 2:
                wall_pt('מ', 'mirrorLight', 'תאורה מעל המראה', s[1][0], s[1][1], n, 'mirrorLight'); cnt['_mirror'] = 1
        if z.get('heater') and cnt.get('כ', 0) - placed['כ'] > 0:
            fs = free_segments(edges, z['floor'], taken)
            if fs:
                def far(sg):
                    m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
                    return min([Point(m).distance(x) for x in sh] or [9])
                sg = max(fs, key=far); m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
                wall_pt('כ', 'bathHeater', 'תנור חימום לאמבטיה (הרחק מהמקלחת)', m[0], m[1], sg[2], 'bathHeater')

    # AC: longest free segment, exterior wall preferred, not the bed-head wall
    def ac_above():   # a concealed unit in the ceiling (tools/hvac): fed from above, beside the unit
        A = z['acAt']; v, u = A['at']; p = add_point(z, 'כ', 'ac', z['ac'] + ' (הזנה, צנרת וניקוז: שכבת מיזוג)', v, u, 0, 'plenum'); c = ceiling_at(z['floor'], v, u)
        p['H'] = r3(H0 + A['hRel']); p['inDrop'] = c[2]; p['ceilingRel'] = r3(c[3] if p['inDrop'] else c[0]); p['dropAt'] = A['drop'] = A['drop'] if not c[2] else c[3]; p['soffitRel'] = r3(c[0])
        p['plenum'] = f'בין ההנמכה ‎+{A["drop"]:.2f} לתחתית התקרה ‎+{c[0]:.2f} – {round((c[0] - A["drop"]) * 100)} ס"מ'; placed['כ'] += 1
    if z.get('acAt') and not z['acAt'].get('late') and cnt.get('כ', 0) - placed['כ'] > 0: ac_above()
    if z.get('acAt', {}).get('late'): placed['כ'] += 1   # its place is kept
    if z.get('ac') and not z.get('acAt', {}).get('late') and cnt.get('כ', 0) - placed['כ'] > 0:
        fs = free_segments(edges, z['floor'], taken)
        bw = z.get('_bedWall')
        def score(sg):
            m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
            s = sg[3] + (1.5 if is_exterior(sg[2], m, z['floor']) else 0)
            if bw and sg[2][0] * bw[0] + sg[2][1] * bw[1] > 0.9: s -= 3
            return s
        if fs:
            sg = max(fs, key=score); m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
            p = wall_pt('כ', 'ac', z['ac'] + ' (נקודת כוח + ניקוז + צנרת גז)', m[0], m[1], sg[2], 'ac')
            p['exteriorWall'] = is_exterior(sg[2], m, z['floor'])

    # comm left (non-bed rooms)
    while cnt.get('נ', 0) - placed['נ'] > 0:
        fs = free_segments(edges, z['floor'], taken)
        if not fs: break
        sg = max(fs, key=lambda s: s[3]); m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
        wall_pt('נ', 'comm', 'נקודת תקשורת CAT6', m[0], m[1], sg[2], 'comm')
        if cnt.get('ש', 0) - placed['ש'] > 0:
            t = (-sg[2][1], sg[2][0]); wall_pt('ש', 'socket', 'שקע ליד נקודת התקשורת', m[0] + t[0] * 0.25, m[1] + t[1] * 0.25, sg[2], 'socket')

    # sockets left: spread evenly along the free walls
    rest = cnt.get('ש', 0) - placed['ש']
    if rest > 0:
        fs = free_segments(edges, z['floor'], taken)
        tot = sum(s[3] for s in fs)
        if tot <= 0: warnings.append(f"{z['id']}: אין קיר פנוי ל-{rest} שקעים")
        else:
            hk = 'outdoorSocket' if z.get('outdoor') else ('wetSocket' if z.get('wet') else 'socket')
            pair = not z.get('outdoor') and not z.get('wet') and tot / rest < RU['pairSockets_m']; places = math.ceil(rest / 2) if pair else rest   # a short free wall: sockets in pairs side by side, not a row of single ones
            for k in range(rest):
                d = ((k // 2 if pair else k) + 0.5) / places * tot + ((k % 2 - 0.5) * RU['plateSize_m'] if pair else 0)
                for a, b, n, L in fs:
                    if d <= L:
                        t = d / L; wall_pt('ש', 'socket', 'שקע' + (' מוגן מים (IP44)' if z.get('outdoor') else ''), a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, n, hk); break
                    d -= L
    # other power left (generic)
    rest = cnt.get('כ', 0) - placed['כ']
    for k in range(max(0, rest)):
        fs = free_segments(edges, z['floor'], taken)
        if not fs: break
        sg = max(fs, key=lambda s: s[3]); m = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
        wall_pt('כ', 'appliance', 'נקודת כוח (מעגל נפרד)', m[0], m[1], sg[2], 'socket')

    # switch station at the entrance
    sw = None
    if not z.get('noSwitch'):
        sa = z.get('switchAt') or {}
        if sa.get('exact'):   # on a given wall that the rooms file does not outline
            sw = add_point(z, 'switch', 'switch', 'מפסקי תאורה', *sa['at'], 'switch', 'wall', NORM[sa['normal']]); taken.append(tuple(sa['at']))
        elif sa.get('at') and z.get('switchOutside'):   # a given place on the wall of the neighbouring space
            best = None
            for r in rooms.values():
                if r['floor'] != z['floor'] or r['key'] == z.get('room'): continue
                q = rpoly(r); s = snap_to_wall(wall_edges(q, q), *sa['at'], NORM.get(sa.get('normal')))
                if s and (best is None or s[0] < best[0]): best = s
            sw = add_point(z, 'switch', 'switch', 'מפסקי תאורה' + (' (מחוץ לחדר הרטוב)' if z.get('wet') else ''), best[1][0], best[1][1], 'switch', 'wall', best[2]); taken.append(best[1])
        elif sa.get('at'):
            sw = wall_pt('switch', 'switch', 'מפסקי תאורה', sa['at'][0], sa['at'][1], NORM.get(sa.get('normal')), 'switch')
        else:
            doors = [OPN[sa['door']]] if sa.get('door') else [o for o in openings if o['floor'] == z['floor'] and o['kind'] in ('door', 'vitrine', 'sliding') and zp.buffer(0.45).contains(Point(to_loc(*o['centerITM'])))]
            best = None
            for o in doors:
                c = to_loc(*o['centerITM']); ax = o['axisITM']; a = (ax[0] * VV[0] + ax[1] * VV[1], ax[0] * UU[0] + ax[1] * UU[1])
                for sg in (1, -1):
                    q = (c[0] + sg * a[0] * (o['width_m'] / 2 + RU['wallSetback_m']), c[1] + sg * a[1] * (o['width_m'] / 2 + RU['wallSetback_m']))
                    if z.get('switchOutside'):
                        # outside the wet room: on the wall face of the neighbouring space
                        for r in rooms.values():
                            if r['floor'] != z['floor'] or r['key'] == z.get('room'): continue
                            rp2 = rpoly(r)
                            s = snap_to_wall(wall_edges(rp2, rp2), *q)
                            if s and s[0] < 0.4 and (best is None or s[0] < best[0]): best = (s[0], s[1], s[2], o['id'])
                    else:
                        s = snap_to_wall(edges, *q)
                        if s and s[0] < 0.4 and (best is None or s[0] < best[0]): best = (s[0], s[1], s[2], o['id'])
            if best:
                sw = add_point(z, 'switch', 'switch', 'מפסקי תאורה' + (' (מחוץ לחדר הרטוב)' if z.get('switchOutside') else ''), best[1][0], best[1][1], 'switch', 'wall', best[2])
                sw['door'] = best[3]; taken.append(best[1])
            else:
                warnings.append(f"{z['id']}: לא נמצא מקום למפסק ליד דלת")

    # lighting: cove (one point) + ceiling points spread over the zone (k-means)
    nl = cnt.get('מ', 0) - placed['מ'] - cnt.get('_mirror', 0)
    cove = None
    if z.get('cove'):
        drop_area = unary_union([p for p, zr, slab, rt in ceil_polys['ground'] if slab.startswith('FS') and rt != 'mamad'])
        inset = rp.buffer(-RU['coveOffset_m'], join_style=2)
        lines = []
        for ring in ([inset.exterior] if inset.geom_type == 'Polygon' else [g.exterior for g in inset.geoms]):
            seg = ring.intersection(zp).intersection(drop_area.buffer(0.01)).difference(unary_union([box(r['rect'][0], r['rect'][2], r['rect'][1], r['rect'][3]) for r in drop['floors']['ground'].get('regions', [])]))
            for g in ([seg] if seg.geom_type == 'LineString' else getattr(seg, 'geoms', [])):
                if g.geom_type == 'LineString' and g.length > 0.3: lines.append(g)
        if lines:
            L = sum(g.length for g in lines)
            sp = nearest_points(MultiLineString(lines), Point(sw['loc']) if sw else zp.centroid)[0]
            if z.get('feedAt'): sp = Point(z['feedAt'])   # beside the return grille, not over it
            feed = place_ceiling(z, [(sp.x, sp.y)], 'ספק כוח לקרניז LED ההיקפי', 'coveFeed'); placed['מ'] += 1; nl -= 1
            cove = {'zone': z['id'], 'floor': z['floor'], 'length_m': r3(L), 'offset_m': RU['coveOffset_m'], 'recess_m': RU['coveRecess_m'], 'Hrel': r3(DROP_REL),
                    'H': r3(H0 + DROP_REL), 'lines': [[[r3(c) for c in to_itm(*q)] for q in g.coords] for g in lines], 'feed': feed[0]['id'] if feed else None,
                    'status': 'proposal', 'source': 'החלטת אביחי 07.12.2026 (E20): קרניז LED היקפי בהנמכה. גובה ההנמכה: data/finishes/dropped-ceiling.json (זמני)'}
    if nl > 0 and z.get('outdoor'):
        fs = free_segments(edges, z['floor'], taken); tot = sum(s[3] for s in fs)
        for k in range(nl):
            d = (k + 0.5) / nl * tot
            for a, b, n, L in fs:
                if d <= L:
                    t = d / L; wall_pt('מ', 'wallLight', 'גוף תאורה קיר מוגן מים', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, n, 'wallLight'); break
                d -= L
        nl = 0
    if nl > 0 and not z.get('noAutoLights'):
        area = zp
        if z['floor'] == 'unit':   # never in the mamad floor slab (GS7)
            bad = unary_union([p for p, zr, slab, rt in ceil_polys['unit'] if slab == 'GS7'])
            area = zp.difference(bad.buffer(0.15)) if not bad.is_empty else zp
            if area.is_empty or area.area < 0.5: area = zp
        given = z.get('lampsAt')   # places given by hand (a grid on one line, the chandelier over the table)
        if z.get('lampKeepOut'): area = area.difference(box(*z['lampKeepOut']))   # [v0, u0, v1, u1]: the return grille of the AC and the way around it
        lp = [tuple(g['at']) for g in given] if given else kmeans_points(area.buffer(-0.35) if area.buffer(-0.35).area > 0.3 else area, nl)
        for i, p in enumerate(place_ceiling(z, lp, 'גוף תאורה שקוע בגבס')):
            if z.get('hub'): p['hub'] = True; p['label'] = 'נקודת תאורה אחת עם קופסה, ממנה מושכים לכל הספוטים'
            if given:
                for k in ('label', 'hub', 'chandelier'):
                    if given[i].get(k): p[k] = given[i][k]
            elif not p['inDrop']: p['label'] = 'גוף תאורה בתקרת הבטון (אין כאן הנמכה)'
        placed['מ'] += len(lp)
    # beside every bed, on both sides: a light switch next to the socket, two-way with the one at the entrance (last, so the other ids stay)
    for v, u, n in bedSw if z.get('bedSwitch') else []: add_point(z, 'switch', 'bedSwitch', 'מפסק תאורה ליד המיטה (מחליף)', v, u, 'bedSocket', 'wall', n)
    # boxes with no motor in the plans (Avihai 24.12.2026: "every shutter box must get power"): a prepared switch, not counted against the Excel
    for oid in z.get('preparedShutters', []) + z.get('ownShutters', []):
        o = OPN[oid]; c = to_loc(*o['centerITM']); ax = o['axisITM']; a = (ax[0] * VV[0] + ax[1] * VV[1], ax[0] * UU[0] + ax[1] * UU[1]); keep = placed['ר']
        q, n = min(((s_[0], s_[1], s_[2]) for s_ in (snap_to_wall(edges, c[0] + sg * a[0] * (o['width_m'] / 2 + RU['openingSetback_m']), c[1] + sg * a[1] * (o['width_m'] / 2 + RU['openingSetback_m'])) for sg in (1, -1)) if s_ and zp.buffer(0.3).contains(Point(s_[1]))), key=lambda x: x[0])[1:]
        near = next((x for x in points if x.get('windowHeadRel') is not None and x['floor'] == z['floor'] and math.dist(x['loc'], q) < RU['switchPitch_m']), None)
        if near:   # its own switch beside the one of the window below, on the side away from the opening
            t = (-n[1], n[0]); sg = 1 if (q[0] - c[0]) * t[0] + (q[1] - c[1]) * t[1] >= 0 else -1; q = (near['loc'][0] + sg * t[0] * RU['switchPitch_m'], near['loc'][1] + sg * t[1] * RU['switchPitch_m'])
        p = wall_pt('ר', 'shutter', f'הכנה למפסק תריס {oid}' if oid in z.get('preparedShutters', []) else f'מפסק תריס {oid}' + (' (חלון עליון)' if z['floor'] != o['floor'] else ''), q[0], q[1], n, 'shutterSwitch'); p['window'] = oid; p['windowHeadRel'] = o.get('headRel'); placed['ר'] = keep
        if oid in z.get('preparedShutters', []): p['prepared'] = True
    if z.get('acAt', {}).get('late'): placed['כ'] -= 1; ac_above()   # added later: the numbers of the other points stay
    for a in z.get('late', []): add_point(z, a['t'], a['role'], a['label'], *a['at'], a['h'], 'wall', tuple(a['n']), extra={k: a[k] for k in ('beside', 'lightsChandelier') if a.get(k)} or None)
    for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ'):
        if k == 'מ': placed[k] += cnt.get('_mirror', 0)
    zones_out.append({'id': z['id'], 'excelRow': z['excel'], 'name': z['name'], 'floor': z['floor'], 'panel': z['panel'], 'counts': z['counts'],
                      'extra': {k: z.get('extra', {}).get(k, 0) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}, 'placed': {k: placed.get(k, 0) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}, 'switches': sum(1 for p in points if p['zone'] == z['id'] and p['type'] == 'switch'),
                      **({'nameITM': [r3(c) for c in to_itm(*z['nameAt'])]} if z.get('nameAt') else {}), 'cove': cove, 'note': ' · '.join(x for x in (z.get('note'), z.get('why')) if x), 'polyITM': [[r3(c) for c in to_itm(*q)] for q in (zp.exterior.coords if zp.geom_type == 'Polygon' else max(zp.geoms, key=lambda g: g.area).exterior.coords)]})


PERIM = {w['id']: lpoly(w['ringITM']) for w in J('data/structure/perimeter.json')['walls']}


def wall_face(wid, n, v=None, u=None):
    """the place on the inner face of a boundary wall at a given v or u"""
    g = PERIM[wid]; q = g.intersection(LineString([(v, -9), (v, 30)] if u is None else [(-9, u), (30, u)])).bounds
    if u is None: return (v, q[3] if n[1] > 0 else q[1])
    return (q[2] if n[0] > 0 else q[0], u)


RIBS = next(s for s in json.load(open(os.path.join(ROOT, 'data/architecture/pergola.json') if 'ROOT' in globals() else 'data/architecture/pergola.json', encoding='utf-8'))['sets'] if s['id'] == 'PG')   # the fans hang from the architect's ribs


def outdoor_zone(z):
    """outside the house: every point is placed by hand in points-inputs.json (no plan of the outdoor lighting exists)"""
    placed = defaultdict(int)
    for a in z['pts']:
        at = a.get('at') or wall_face(a['wall'], a['n'], a.get('v'), a.get('u')); fan = a.get('mount') == 'fan'
        p = add_point(z, a['t'], a['role'], a['label'], *at, 0 if fan else a.get('h', 0), a.get('mount', 'wall'), tuple(a['n']) if a.get('n') else None, a.get('floor', 'site'), a.get('base', 0.0))
        if fan: p['H'] = r3(H0 + a['hang']); p['hangH'] = r3(H0 + RIBS['bottomRel']); p['hangFrom'] = [[r3(x) for x in to_itm(at[0], w)] for w in (13.17, 16.275)]
        if a.get('mount') == 'ceiling': p.update(H=r3(H0 + a['rel']), ceilingRel=a['rel'], ceiling=a['what'], slab='', inDrop=bool(a.get('inDrop')), soffitRel=a.get('soffit', a['rel']))
        for k in ('ask', 'wall', 'beam', 'pool', 'outlets', 'rcdNearWater', 'alsoZones', 'beside'):
            if a.get(k): p[k] = a[k]
        if a['t'] != 'switch': placed[a['t']] += 1
    T = ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')
    zones_out.append({'id': z['id'], 'excelRow': z['excel'], 'name': z['name'], 'floor': 'site', 'panel': z['panel'], 'counts': z['counts'], 'extra': {k: z.get('extra', {}).get(k, 0) for k in T},
                      'placed': {k: placed[k] for k in T}, 'switches': sum(a['t'] == 'switch' for a in z['pts']), 'cove': None, 'note': z.get('why', ''), **({'look': [[*[r3(c) for c in to_itm(q[0], q[1])], r3(H0 + q[2])] for q in z['look']]} if z.get('look') else {}), 'polyITM': [[r3(c) for c in to_itm(*q)] for q in z['poly']] if z.get('poly') else None})


def roof_zone(z):
    placed = defaultdict(int)
    H = {h['id']: h for h in proposal['unitHot'].get('heaters', [])} if isinstance(proposal.get('unitHot'), dict) else {}
    heaters = []
    s = json.dumps(proposal, ensure_ascii=False)
    for m in re.finditer(r'\{"id": "(HTR[^"]*@roof)", "E": ([\d.]+), "N": ([\d.]+), "H": ([\d.]+)[^{}]*?"title": "([^"]*)"', s): heaters.append((m.group(1), float(m.group(2)), float(m.group(3)), m.group(5)))
    net = J('data/plumbing/network.json')
    for m in re.finditer(r'"id": "(HTR@roof)"[^{}]*?"E": ([\d.]+), "N": ([\d.]+)', json.dumps(net, ensure_ascii=False)):
        heaters.insert(0, (m.group(1), float(m.group(2)), float(m.group(3)), 'דוד שמש הבית – גיבוי חשמלי'))
    for hid, E, N, title in heaters[:3]:
        v, u = to_loc(E, N)
        p = add_point(z, 'כ', 'boiler', f'{title} – גוף חימום (המתג בבית, ליד המטבח)' if hid == 'HTR@roof' else f'{title} – גוף חימום (המתג בלוח של היחידה)', v, u - 0.55, 'boilerBox', 'post', (0, 1), 'roof', ROOF_TOP_REL)
        p['heater'] = hid; placed['כ'] += 1
    # light + socket by the roof exit (roof room = stair exit)
    rr = next((r for r in rooms.values() if r['floor'] == 'roof'), None)
    if rr:
        rp = lpoly(rr['ringITM']); e = wall_edges(rp, rp)
        a, b, n = max(e, key=lambda s: math.dist(s[0], s[1]))
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        walls_ = unary_union([lpoly(w['footprintITM']) for w in J('data/structure/floor-roof.json')['walls']])   # the strip itself is open (no slab, K-41): the points go to the other side of its wall, over the deck
        ray = LineString([m, (m[0] + n[0] * 3, m[1] + n[1] * 3)]).intersection(walls_); far_ = max((c for g in getattr(ray, 'geoms', [ray]) for c in g.coords if math.dist(c, m) > 0.3), key=lambda c: math.dist(c, m)); m = (far_[0], far_[1])
        add_point(z, 'מ', 'wallLight', 'גוף תאורה מוגן מים על הגג', m[0], m[1], 'roofLight', 'wall', n, 'roof', ROOF_TOP_REL); placed['מ'] += 1
        t = (b[0] - a[0], b[1] - a[1]); Lt = math.hypot(*t); t = (t[0] / Lt, t[1] / Lt)
        add_point(z, 'ש', 'socket', 'שקע מוגן מים (IP44)', m[0] + t[0] * 0.6, m[1] + t[1] * 0.6, 'outdoorSocket', 'wall', n, 'roof', ROOF_TOP_REL); placed['ש'] += 1
        add_point(z, 'switch', 'switch', 'מפסק תאורת הגג', m[0] - t[0] * 0.5, m[1] - t[1] * 0.5, 'roofSwitch', 'wall', n, 'roof', ROOF_TOP_REL)
    zones_out.append({'id': z['id'], 'excelRow': z['excel'], 'name': z['name'], 'floor': 'roof', 'panel': z['panel'], 'counts': z['counts'],
                      'placed': {k: placed.get(k, 0) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}, 'switches': 1, 'cove': None, 'note': z.get('note', ''), 'polyITM': None})


for z in INP['zones']: run_zone(z)

# ---------------------------------------------------------------- what every switch lights: the lamps of its zone, less what has a switch of its own
for z in INP['zones']:
    ps = [p for p in points if p['zone'] == z['id']]; lamps = [p for p in ps if (p['type'] == 'מ' or p['role'] == 'fan')]; own = [p['id'] for p in lamps if p.get('chandelier')]
    for p in ps:
        if p['type'] == 'switch' and p['role'] in ('switch', 'bedSwitch'): p['lights'] = own if p.pop('lightsChandelier', None) else [q['id'] for q in lamps if q['id'] not in own or not any(x.get('lightsChandelier') or x.get('lights') == own for x in ps)]

for p in points:   # one switch for places with boards of their own (the whole boundary wall)
    if p.get('alsoZones'): p['lights'] += [q['id'] for q in points if q['zone'] in p['alsoZones'] and q['type'] == 'מ']; del p['alsoZones']

# ---------------------------------------------------------------- the panel of every point
zmap = {z['id']: z for z in INP['zones']}
for p in points: p['panel'] = 'MDB' if p['floor'] == 'roof' or p['zone'] == 'G-STAIR' or (p['floor'] == 'first' and p['type'] == 'נ') else zmap[p['zone']]['panel']   # the communication of the first floor comes from the communication cabinet, not from the sub-board
for p in points: p['panel'] = INP.get('panelOf', {}).get(p['id'], p['panel'])   # the boilers of the units: each on the board of its unit (Avihai 24.12.2026)

# ---------------------------------------------------------------- shutter circuits: panel -> switch -> switch, and switch -> motor
SC = INP['shutterCircuits']; WIN = J('data/architecture/windows.json')['items']; shc = []
at3 = lambda q: [r3(c) for c in to_itm(q[0], q[1])] + [r3(q[2])]
plen = lambda q: r3(sum(math.dist(q[i], q[i + 1]) for i in range(len(q) - 1)))

for C in SC['circuits']:
    sw = [p for p in points if p['type'] == 'ר' and p['floor'] == C['floor']]
    motors = []
    prep = {x['window']: x['with'] for x in SC['prepared']}; VIA = {x['window']: x['via'] for x in SC['prepared'] if x.get('via')}
    for p in sw:
        for w in [w for w in WIN if w.get('box') and (prep[w['id']] == p['window'] if w['id'] in prep else w['id'] == p['window'])]:
            ready = not w.get('shutter')
            B, h = w['box'], w['width_m'] / 2; o = to_loc(*w['originITM']); f = lambda a: (a[0] * VV[0] + a[1] * VV[1], a[0] * UU[0] + a[1] * UU[1])
            u, v = f(w['uITM']), f(w['vITM']); d = (p['loc'][0] - o[0], p['loc'][1] - o[1]); s = 1 if d[0] * u[0] + d[1] * u[1] >= 0 else -1
            su = d[0] * u[0] + d[1] * u[1]; at = lambda a, b, z: (o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, H0 + z)
            z = B['z'][1] - SC['junction']['belowBoxTop_m']; vi = w['wallV'][0] + SC['junction']['insetFromInnerFace_m']
            path = [(*p['loc'], p['H']), at(su, vi, p['H'] - H0), at(su, vi, z), at(s * h, vi, z)]
            if w['id'] in VIA:   # the switch is on another wall: inside the concrete wall and over to the window
                q = VIA[w['id']]; end = path[-1]; path = [path[0], (*q['pts'][0], p['H']), *[(*x, H0 + q['z']) for x in q['pts']], (*end[:2], H0 + q['z']), end]
            m = dict(window=w['id'], switch=p['id'], side=s, boxITM=at3(at(s * h, vi, z)), cable3d=[at3(q) for q in path], length_m=plen(path), **(dict(motor_Nm=None, amps=SC['typicalAmps_strong'], ampsKnown=False, prepared=True) if ready else dict(motor_Nm=w['shutter']['motor_Nm'], amps=w['shutter']['amps'] or SC['typicalAmps_strong'], ampsKnown=w['shutter']['amps'] is not None)))
            if w.get('variant'): m['variant'] = w['variant']
            motors.append(m)
    live = [m for m in motors if not m.get('prepared') and (m.get('variant') or {}).get('show') != 'changed']
    shc.append({**C, 'breaker': SC['breaker'], 'rcd_mA': SC['rcd_mA'], 'supplyCable': SC['supplyCable'], 'motorCable': SC['motorCable'], 'amps': round(sum(m['amps'] for m in live), 2),
                'motorLength_m': r3(sum(m['length_m'] for m in live)), 'motors': motors})
json.dump({'_doc': 'מעגלי התריסים: קו מהלוח למפסקים, ומכל מפסק למנוע בקצה ארגז התריס. נוצר ע"י tools/electrical/propose_points.py – לא לערוך ידנית.', 'status': SC['status'], 'source': SC['source'], 'conduitD_mm': SC['conduitD_mm'], 'junction': SC['junction'], 'circuits': shc},
          open(os.path.join(ROOT, 'data/electrical/shutters.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for c in shc: print(c['id'], c['panel'], c['amps'], 'A, motors', c['motorLength_m'], 'm', [(m['window'], m['side'], m['length_m']) for m in c['motors']])


# ---------------------------------------------------------------- checks
def chk(ref, ok, text):
    checks.append({'ref': ref, 'ok': bool(ok), 'text': text})


for z in zones_out:
    for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ'):
        chk(f"{z['id']}/{k}", z['placed'][k] == z['counts'][k] + z.get('extra', {}).get(k, 0), f"{z['name']}: {TYPE_INFO[k]} – אקסל {z['counts'][k]}, תוספת {z.get('extra', {}).get(k, 0)}, במודל {z['placed'][k]}")
for p in points:
    if p['mount'] == 'wall' and p.get('heightKey'):
        chk(p['id'] + '/h', abs(p['heightAboveFloor'] - HT[p['heightKey']]) < 1e-6, f"{p['id']}: גובה {p['heightAboveFloor']} לפי הטבלה ({p['heightKey']})")
    if p['zone'] in ('G-MAMAD',):
        p['mamad'] = 'צנרת ביציקת קירות / תקרת הממ"ד – לתאם מראש (פיקוד העורף)'
    if p['floor'] == 'unit' and p['mount'] == 'ceiling':
        chk(p['id'] + '/GS7', p.get('slab') != 'GS7', f"{p['id']}: לא ברצפת הממ\"ד (GS7)")
for z in INP['zones']:
    if z.get('wet'):
        rp, zp = zone_poly(z)
        sh = [Point((f['box'][0] + f['box'][1]) / 2, (f['box'][2] + f['box'][3]) / 2) for f in furn_find(z['floor'], 'shower', zp)]
        for p in points:
            if p['zone'] == z['id'] and p['type'] in ('ש', 'כ'):
                d = min([Point(p['loc']).distance(x) for x in sh] or [9])
                chk(p['id'] + '/shower', d >= RU['showerClear_m'], f"{p['id']}: {d:.2f} מ' ממרכז המקלחת (מינימום {RU['showerClear_m']})")
# plenum height for the mini-central unit
for p in points:
    if p['mount'] == 'plenum':
        c = ceiling_at(p['floor'], *p['loc'])
        chk(p['id'] + '/plenum', (c[0] - p['dropAt']) >= 0.30, f"{p['id']}: חלל ההנמכה {round((c[0] - p['dropAt']) * 100)} ס\"מ (מיני מרכזי דורש כ-30)")

# ---------------------------------------------------------------- summary
tot = {k: sum(z['counts'][k] for z in zones_out) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}
pl = {k: sum(z['placed'][k] for z in zones_out) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}
doc = {
    '_doc': 'ח4 – נקודות חשמל לכל חדר / אזור, צנרת (רצפה / קיר / הנמכה / יציקה) וקרניז LED היקפי. נוצר ע"י tools/electrical/propose_points.py – לא לערוך ידנית. הצעת תכנון (proposal).',
    'status': 'proposal',
    'source': INP['source'] + ' · מיקום: ' + G.DXF + ' (I-FURN / Q-SPCQ / P-SANR-FIXT), data/architecture/rooms.json, openings.json, data/finishes/plaster/surfaces.json (תקרות), data/finishes/dropped-ceiling.json',
    'decisions': INP['decisions'], 'heights': HT, 'rules': RU,
    'frame': FR, 'dropRel': DROP_REL, 'dropStatus': drop['status'],
    'zones': zones_out, 'points': points, 'checks': checks, 'warnings': warnings,
    'notPlaced': INP['notPlaced'],
    'summary': {'excel': tot, 'placed': pl, 'points': len(points), 'switchStations': sum(1 for p in points if p['type'] == 'switch'),
                'coves_m': r3(sum((z['cove'] or {}).get('length_m', 0) for z in zones_out)),
                'checksFailed': sum(1 for c in checks if not c['ok'])},
    'steps': [
        {'step': 'groundSlab', 'n': 1, 'title': 'צנרת ביציקת רצפת הקרקע (= תקרת המרתף) – נקודות תקרה ביחידת הדיור'},
        {'step': 'groundCeiling', 'n': 2, 'title': 'צנרת ביציקת תקרת הקרקע (ממ"ד, אזורים בלי הנמכה)'},
        {'step': 'firstCeiling', 'n': 3, 'title': 'צנרת ביציקת תקרת הגג – תאורה בקומה א\' ובחלל הכפול, הזנת הגג'},
        {'step': 'electricalRough', 'n': 4, 'title': 'הכנות חשמל: קופסאות, צנרת בקירות, ברצפה (לפני המילוי) ובהנמכה'},
        {'step': 'finishes', 'n': 5, 'title': 'גמר: אביזרים, קרניז LED, גופי תאורה'}],
}
out = os.path.join(ROOT, 'data', 'electrical', 'points.json')
json.dump(doc, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('wrote', os.path.relpath(out, ROOT), f"{len(points)} points, cove {doc['summary']['coves_m']} m")
print('excel ', tot); print('placed', pl)
print('failed checks:', [c['ref'] + ' ' + c['text'] for c in checks if not c['ok']])
print('warnings:', warnings)
