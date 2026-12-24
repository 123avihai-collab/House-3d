#!/usr/bin/env python3
"""ח4 – electrical points per room (lighting, sockets, power, 3-phase, shutters, comm) + conduit routes + LED cove.

Counts per zone: tools/electrical/points-inputs.json (from Avihai's Excel, draft). Positions: planning rules + the
architect's furniture blocks (sources/plumbing/אינסטלציה חתכים הכל.dxf, I-FURN / Q-SPCQ / P-SANR-FIXT, the same placement
chain as the plumbing layer). Everything written is a design proposal (status "proposal" / "provisional").

Routing (schematic, orthogonal in the house axes):
  * low wall points (sockets, comm, appliances)  -> down in the wall -> floor fill under the tiles -> panel
  * high wall points (switches, shutters, AC, heaters, wall lights) and ceiling lights -> up in the wall -> ceiling:
      in the gypsum drop (ground floor, +3.10) or cast in the ceiling slab elsewhere -> panel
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
FLOOR_REL = {'unit': -2.60, 'ground': 0.0, 'first': 3.85, 'roof': 6.90}
ROOF_TOP_REL = 6.90  # RS1 topRel (data/structure/floor-first.json ceiling) – roof build-up unknown


def to_loc(E, N):
    d = (E - OU[0], N - OU[1]); return (d[0] * VV[0] + d[1] * VV[1], d[0] * UU[0] + d[1] * UU[1])


def to_itm(v, u):
    return (OU[0] + v * VV[0] + u * UU[0], OU[1] + v * VV[1] + u * UU[1])


def lpoly(ring): return Polygon([to_loc(*p) for p in ring]).buffer(0)


# ---------------------------------------------------------------- sources
rooms = {r['key']: r for r in J('data/architecture/rooms.json')['rooms']}
tiling = J('data/finishes/tiling/surfaces.json')['rooms']
openings = J('data/architecture/openings.json')['openings']
OPN = {o['id']: o for o in openings}
ceilings = J('data/finishes/plaster/surfaces.json')['ceilings']
drop = J('data/finishes/dropped-ceiling.json')
DROP_REL = drop['floors']['ground']['height_rel']
supply = J('data/electrical/supply.json'); units = J('data/electrical/units.json')
proposal = J('data/plumbing/proposal.json')

ceil_polys = defaultdict(list)   # floor -> [(poly, soffitRel, slab, roomType)]
for c in ceilings:
    p = lpoly(c['ringITM'])
    for h in c.get('holesITM') or []: p = p.difference(lpoly(h))
    ceil_polys[c['floor']].append((p, float(c['z']), c['slab'], c.get('roomType')))


def ceiling_at(floor, v, u):
    """(soffitRel, slab, isDrop) of the ceiling above (v,u); the drop applies on the ground floor under FS slabs (not mamad)."""
    pt = Point(v, u); best = None
    for p, z, slab, rt in ceil_polys.get(floor, []):
        d = p.distance(pt)
        if best is None or d < best[0]: best = (d, z, slab, rt)
    if best is None: return None
    _, z, slab, rt = best
    isdrop = floor == 'ground' and slab.startswith('FS') and rt != 'mamad'
    return z, slab, isdrop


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


# ---------------------------------------------------------------- geometry helpers
def wall_edges(roompoly, zonepoly):
    """wall segments of the room ring (interior faces) that bound the zone: [(a, b, inwardNormal)]"""
    out = []
    rings = [roompoly.exterior] + list(roompoly.interiors)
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
    rps = [lpoly(r['ringITM']) for r in rooms.values() if r['floor'] == floor]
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
    return not any(lpoly(r['ringITM']).contains(q) for r in rooms.values() if r['floor'] == floor)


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
points, routes, zones_out, checks, warnings = [], [], [], [], []
pid = defaultdict(int)


def zone_poly(z):
    if z.get('room'):
        rp = lpoly(rooms[z['room']]['ringITM'])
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
    if extra: p.update(extra)
    points.append(p); return p


def place_ceiling(z, pts_vu, label, role='ceilingLight', typ='מ'):
    out = []
    for v, u in pts_vu:
        c = ceiling_at(z['floor'], v, u)
        if c is None: continue
        zrel, slab, isdrop = c
        crel = DROP_REL if isdrop else zrel
        p = add_point(z, typ, role, label, v, u, 0, 'ceiling')
        p['H'] = r3(H0 + crel); p['ceilingRel'] = r3(crel); p['ceiling'] = ('הנמכת גבס ‎+%.2f' % crel) if isdrop else f'תקרת בטון {slab} ‎{zrel:+.2f}'
        p['slab'] = slab; p['inDrop'] = isdrop; out.append(p)
    return out


def bed_head(bed, edges):
    v0, v1, u0, u1 = bed['box']
    sides = {'-v': ((v0, (u0 + u1) / 2), (1, 0)), '+v': ((v1, (u0 + u1) / 2), (-1, 0)), '-u': (((v0 + v1) / 2, u0), (0, 1)), '+u': (((v0 + v1) / 2, u1), (0, -1))}
    best = None
    for k, (c, inward) in sides.items():
        s = snap_to_wall(edges, c[0], c[1], inward)
        if s and (best is None or s[0] < best[0]): best = (s[0], k, s[1], s[2])
    return best


def run_zone(z):
    rp, zp = zone_poly(z)
    note = []
    if z['id'] == 'R-ROOF': return roof_zone(z)
    edges = real_walls(wall_edges(rp, zp), z['floor'], z.get('outdoor'))
    cnt = dict(z['counts']); placed = defaultdict(int)
    taken = []

    def wall_pt(typ, role, label, v, u, normal, h, floor=None, floor_rel=None, extra=None):
        ed = edges
        if floor and floor != z['floor']:   # anchor on another floor (stair): snap to the room there
            rr = [lpoly(r['ringITM']) for r in rooms.values() if r['floor'] == floor and lpoly(r['ringITM']).buffer(0.6).contains(Point(v, u))]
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
            c = ceiling_at(z['floor'], v, u); p['H'] = r3(H0 + (DROP_REL + c[0]) / 2); p['ceilingRel'] = r3(DROP_REL); p['inDrop'] = True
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
        wall_pt(typ if typ != 'switch' else 'switch', a['role'], a['label'], a['at'][0], a['at'][1], n, h, a.get('floor'), frel)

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
    beds = furn_find(z['floor'], 'bed', zp)
    for bed in beds[:1]:
        hb = bed_head(bed, edges)
        if not hb: continue
        _, side, (hv, hu), n = hb
        v0, v1, u0, u1 = bed['box']
        along = (0, 1) if side in ('-v', '+v') else (1, 0)
        half = ((u1 - u0) if side in ('-v', '+v') else (v1 - v0)) / 2 + 0.25
        for sg in (-1, 1):
            if cnt.get('ש', 0) - placed['ש'] <= 0: break
            wall_pt('ש', 'bedSocket', 'שקע ליד המיטה', hv + along[0] * sg * half, hu + along[1] * sg * half, n, 'bedSocket')
        # opposite wall: comm (TV)
        opp = (-n[0], -n[1])
        far = (hv + n[0] * 6, hu + n[1] * 6)
        s = snap_to_wall(edges, far[0], far[1], opp)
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
    if z.get('ac') and cnt.get('כ', 0) - placed['כ'] > 0:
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

    # remaining appliances (unit kitchenette) on the longest free wall, 0.6 m apart
    if z.get('appliances'):
        fs = free_segments(edges, z['floor'], taken)
        if fs:
            sg = max(fs, key=lambda s: s[3]); a, b = sg[0], sg[1]; L = sg[3]
            for k, nm in enumerate(z['appliances']):
                if cnt.get('כ', 0) - placed['כ'] <= 0: break
                t = min(1, (0.3 + 0.6 * k) / L)
                wall_pt('כ', 'appliance', nm + ' (מטבחון)', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, sg[2], 'socket' if nm != 'מקרר' else 'fridge')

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
            for k in range(rest):
                d = (k + 0.5) / rest * tot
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
        if sa.get('at'):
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
                            rp2 = lpoly(r['ringITM'])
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
            seg = ring.intersection(zp).intersection(drop_area.buffer(0.01))
            for g in ([seg] if seg.geom_type == 'LineString' else getattr(seg, 'geoms', [])):
                if g.geom_type == 'LineString' and g.length > 0.3: lines.append(g)
        if lines:
            L = sum(g.length for g in lines)
            sp = nearest_points(MultiLineString(lines), Point(sw['loc']) if sw else zp.centroid)[0]
            feed = place_ceiling(z, [(sp.x, sp.y)], 'ספק כוח לקרניז LED ההיקפי', 'coveFeed'); placed['מ'] += 1; nl -= 1
            cove = {'zone': z['id'], 'floor': z['floor'], 'length_m': r3(L), 'offset_m': RU['coveOffset_m'], 'recess_m': RU['coveRecess_m'], 'Hrel': r3(DROP_REL),
                    'H': r3(H0 + DROP_REL), 'lines': [[[r3(c) for c in to_itm(*q)] for q in g.coords] for g in lines], 'feed': feed[0]['id'] if feed else None,
                    'status': 'proposal', 'source': 'החלטת אביחי 07.12.2026 (E20): קרניז LED היקפי בהנמכה; ההנמכה ‎+3.10 – data/finishes/dropped-ceiling.json (זמני)'}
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
        lp = kmeans_points(area.buffer(-0.35) if area.buffer(-0.35).area > 0.3 else area, nl)
        place_ceiling(z, lp, 'נקודת תאורה בתקרה'); placed['מ'] += len(lp)
    for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ'):
        if k == 'מ': placed[k] += cnt.get('_mirror', 0)
    zones_out.append({'id': z['id'], 'excelRow': z['excel'], 'name': z['name'], 'floor': z['floor'], 'panel': z['panel'], 'counts': z['counts'],
                      'placed': {k: placed.get(k, 0) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}, 'switches': sum(1 for p in points if p['zone'] == z['id'] and p['type'] == 'switch'),
                      'cove': cove, 'note': z.get('note', ''), 'polyITM': [[r3(c) for c in to_itm(*q)] for q in (zp.exterior.coords if zp.geom_type == 'Polygon' else max(zp.geoms, key=lambda g: g.area).exterior.coords)]})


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
        p = add_point(z, 'כ', 'boiler', f'{title} – גוף חימום (דרך שעון שבת / טיימר)', v, u - 0.55, 'boiler', 'post', (0, 1), 'roof', ROOF_TOP_REL)
        p['heater'] = hid; placed['כ'] += 1
    # light + socket by the roof exit (roof room = stair exit)
    rr = next((r for r in rooms.values() if r['floor'] == 'roof'), None)
    if rr:
        rp = lpoly(rr['ringITM']); e = wall_edges(rp, rp)
        a, b, n = max(e, key=lambda s: math.dist(s[0], s[1]))
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        add_point(z, 'מ', 'wallLight', 'גוף תאורה מוגן מים ביציאה לגג', m[0], m[1], 'wallLight', 'wall', n, 'roof', ROOF_TOP_REL); placed['מ'] += 1
        t = (b[0] - a[0], b[1] - a[1]); Lt = math.hypot(*t); t = (t[0] / Lt, t[1] / Lt)
        add_point(z, 'ש', 'socket', 'שקע מוגן מים (IP44)', m[0] + t[0] * 0.6, m[1] + t[1] * 0.6, 'outdoorSocket', 'wall', n, 'roof', ROOF_TOP_REL); placed['ש'] += 1
        add_point(z, 'switch', 'switch', 'מפסק תאורת הגג (ביציאה)', m[0] - t[0] * 0.5, m[1] - t[1] * 0.5, 'switch', 'wall', n, 'roof', ROOF_TOP_REL)
    zones_out.append({'id': z['id'], 'excelRow': z['excel'], 'name': z['name'], 'floor': 'roof', 'panel': z['panel'], 'counts': z['counts'],
                      'placed': {k: placed.get(k, 0) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}, 'switches': 1, 'cove': None, 'note': z.get('note', ''), 'polyITM': None})


for z in INP['zones']: run_zone(z)

# ---------------------------------------------------------------- panels
PANELS = {}
mp = supply['mainPanel']
PANELS['MDB'] = {'id': 'MDB', 'floor': 'ground', 'face': to_loc(*mp['faceITM']), 'normal': None, 'bottom': H0 + mp['bottomRel'], 'top': H0 + mp['topRel'], 'name': mp['name']}
for u in units['units']:
    p = u['panel']; PANELS[p['id']] = {'id': p['id'], 'floor': 'unit', 'face': to_loc(*p['faceITM']), 'bottom': p['bottomAbs'], 'top': p['topAbs'], 'name': p['name']}
db1 = next(p for p in INP['panels'] if p['id'] == 'DB-1')
rpg = next(t for t in tiling if t.get('roomName') == 'חלל עולה / מדרגות קלות / פ תקן מדרגות' and t['floor'] == 'first')
gal = lpoly(rpg['ringITM']); s = snap_to_wall(wall_edges(gal, gal), *db1['at'], NORM[db1['normal']])
fb = H0 + FLOOR_REL['first'] + db1['bottomAboveFloor_m']
PANELS['DB-1'] = {'id': 'DB-1', 'floor': 'first', 'face': s[1], 'bottom': fb, 'top': fb + db1['height_m'], 'name': db1['name']}
panels_out = [{'id': 'DB-1', 'name': db1['name'], 'floor': 'first', 'faceITM': [r3(c) for c in to_itm(*s[1])], 'alongITM': [r3(-s[2][1] * VV[0] + s[2][0] * UU[0]), r3(-s[2][1] * VV[1] + s[2][0] * UU[1])],
               'normalITM': [r3(s[2][0] * VV[0] + s[2][1] * UU[0]), r3(s[2][0] * VV[1] + s[2][1] * UU[1])], 'width_m': db1['width_m'], 'height_m': db1['height_m'], 'depth_m': db1['depth_m'],
               'bottomAbs': r3(fb), 'topAbs': r3(fb + db1['height_m']), 'modules': db1['modules'], 'status': db1['status'], 'note': db1['note'], 'source': db1['source']}]


# ---------------------------------------------------------------- routing
def route_level(p, plane):
    """absolute z of the conduit plane above / below a point"""
    fl = p['floor']; frel = p['floorRel']
    if plane == 'floor':
        if fl == 'roof': return H0 + ROOF_TOP_REL - RU['roofConduitBelowTop_m']
        return H0 + frel - RU['floorConduitBelowFinish_m']
    if fl == 'roof': return H0 + ROOF_TOP_REL - RU['roofConduitBelowTop_m']
    c = ceiling_at(fl if fl in ceil_polys else 'first', *p['loc'])
    if c is None: return H0 + frel + 2.6
    zrel, slab, isdrop = c
    if p['floor'] != fl: pass
    return H0 + (DROP_REL + RU['plenumConduitAboveDrop_m'] if isdrop else zrel + RU['slabConduitAboveSoffit_m'])


def plane_kind(p, plane):
    if plane == 'floor': return 'roof' if p['floor'] == 'roof' else 'floor'
    if p['floor'] == 'roof': return 'roof'
    c = ceiling_at(p['floor'], *p['loc'])
    return 'plenum' if c and c[2] else 'slab'


def orth(a, b):
    """L-path in plan between two local points (u first, then v)"""
    if abs(a[0] - b[0]) < 0.02 or abs(a[1] - b[1]) < 0.02: return [a, b]
    return [a, (a[0], b[1]), b]


def mst(nodes, root):
    """Prim over Manhattan distance; returns edges (i, j) with node 0 = root"""
    allp = [root] + nodes; inT = {0}; E = []
    while len(inT) < len(allp):
        best = None
        for i in inT:
            for j in range(len(allp)):
                if j in inT: continue
                d = abs(allp[i][0] - allp[j][0]) + abs(allp[i][1] - allp[j][1])
                if best is None or d < best[0]: best = (d, i, j)
        inT.add(best[2]); E.append((best[1], best[2]))
    return allp, E


rid = defaultdict(int)


def add_route(zone, plane, pts, kind, D, note=''):
    rid[zone] += 1
    clean = [pts[0]]
    for q in pts[1:]:
        if math.dist(q, clean[-1]) > 1e-3: clean.append(q)
    if len(clean) < 2: return
    L = sum(math.dist(clean[i], clean[i + 1]) for i in range(len(clean) - 1))
    routes.append({'id': f'{zone}-R{rid[zone]:02d}', 'zone': zone, 'plane': plane, 'kind': kind, 'D_mm': D, 'length_m': r3(L),
                   'pts3d': [[r3(c) for c in to_itm(q[0], q[1])] + [r3(q[2])] for q in clean], 'note': note, 'status': 'proposal'})


def pkey(p):
    return 'floor' if (p['mount'] in ('wall', 'island', 'floorBox', 'post') and (p.get('heightAboveFloor') or 0) < RU['lowRouteMax_m'] and p['type'] not in ('switch', 'ר')) or p['mount'] == 'floorBox' else 'ceiling'


groups = defaultdict(list)
zmap = {z['id']: z for z in INP['zones']}
for p in points:
    panel = zmap[p['zone']]['panel']
    if p['floor'] == 'roof': panel = 'DB-1'
    if p['floor'] == 'unit' and p['zone'] == 'G-STAIR': panel = 'DB-U1'
    if p['floor'] == 'first' and p['zone'] == 'G-STAIR': panel = 'DB-1'
    p['panel'] = panel
    if p['type'] == 'ר': continue   # shutters: circuits of their own, below
    groups[(p['zone'], p['floor'], pkey(p), panel)].append(p)

PLANE_STEP = {'floor': 'electricalRough', 'plenum': 'electricalRough', 'slab': None, 'roof': 'electricalRough', 'wall': 'electricalRough'}
for (zone, fl, side, panel), ps in groups.items():
    P = PANELS[panel]
    stubs = []
    for p in ps:
        v, u = p['loc']; z0 = p['H'] if p['H'] is not None else H0 + p['floorRel']
        if p['mount'] == 'ceiling':
            zl = route_level(p, 'ceiling'); stubs.append((v, u, zl)); p['route'] = plane_kind(p, 'ceiling'); continue
        if p['mount'] == 'plenum':
            zl = route_level(p, 'ceiling'); stubs.append((v, u, zl)); p['route'] = 'plenum'; continue
        zl = route_level(p, 'floor' if side == 'floor' else 'ceiling')
        add_route(zone, 'wall', [(v, u, z0), (v, u, zl)], 'drop' if side == 'floor' else 'riser', RU['conduitD_mm'], 'בקיר')
        stubs.append((v, u, zl)); p['route'] = plane_kind(p, 'floor' if side == 'floor' else 'ceiling')
    # trunk end at the panel
    pv, pu = P['face']
    if side == 'floor':
        ref = ps[0]; zl = route_level(dict(ref, loc=[pv, pu], floor=P['floor'], floorRel=FLOOR_REL[P['floor']]), 'floor'); root = (pv, pu, zl); pz = P['bottom']
    else:
        ref = ps[0]; zl = route_level(dict(ref, loc=[pv, pu], floor=P['floor'], floorRel=FLOOR_REL[P['floor']]), 'ceiling'); root = (pv, pu, zl); pz = P['top']
    allp, E = mst([(s[0], s[1]) for s in stubs], (pv, pu))
    lev = [root[2]] + [s[2] for s in stubs]
    plane = (side if side == 'floor' else plane_kind(ps[0], 'ceiling'))
    for i, j in E:
        a, b = allp[i], allp[j]
        path = orth(b, a)          # from the point towards the tree
        zz = lev[j]
        pts3 = [(q[0], q[1], zz) for q in path]
        if abs(lev[i] - zz) > 1e-3: pts3.append((a[0], a[1], lev[i]))
        add_route(zone, plane if not (i == 0 and fl != P['floor']) else 'riser', pts3, 'branch' if i else 'homerun', RU['trunkD_mm'] if i == 0 else RU['conduitD_mm'])
    # the home run: from the tree root to the panel box (in the panel wall / riser)
    add_route(zone, 'wall', [(pv, pu, root[2]), (pv, pu, pz)], 'panelDrop', RU['trunkD_mm'], f'אל {panel}')

# feeder MDB -> DB-1 (in the ground ceiling, then up in the gallery wall)
M = PANELS['MDB']; D1 = PANELS['DB-1']
zc = H0 + DROP_REL + RU['plenumConduitAboveDrop_m']
add_route('FEED', 'feeder', [(M['face'][0], M['face'][1], M['top']), (M['face'][0], M['face'][1], zc)] + [(q[0], q[1], zc) for q in orth(M['face'], D1['face'])[1:]] + [(D1['face'][0], D1['face'][1], D1['bottom'])],
          'feeder', 32, "הזנה לתת-לוח קומה א' – בהנמכה ואז בקיר הגלריה")

# ---------------------------------------------------------------- shutter circuits: panel -> switch -> switch, and switch -> motor
SC = INP['shutterCircuits']; WIN = J('data/architecture/windows.json')['items']; shc = []
at3 = lambda q: [r3(c) for c in to_itm(q[0], q[1])] + [r3(q[2])]
plen = lambda q: r3(sum(math.dist(q[i], q[i + 1]) for i in range(len(q) - 1)))
def inside_path(a, b, area):
    """the axis-parallel way from a to b that stays in the house (one or two bends); cost = length, heavily more outside"""
    ways = [[a, (a[0], b[1]), b], [a, (b[0], a[1]), b]]
    for t in (0.2, 0.35, 0.5, 0.65, 0.8):
        m = a[0] + (b[0] - a[0]) * t; ways.append([a, (m, a[1]), (m, b[1]), b]); m = a[1] + (b[1] - a[1]) * t; ways.append([a, (a[0], m), (b[0], m), b])
    def cost(w):
        l = LineString(w); return l.length + 100 * l.difference(area).length + 0.2 * len(w)
    w = min(ways, key=cost); out = [w[0]]
    for q in w[1:]:
        if math.dist(q, out[-1]) > 0.02: out.append(q)
    return cost(w), out, LineString(w).difference(area).length


for C in SC['circuits']:
    P = PANELS[C['panel']]; pv, pu = P['face']; sw = [p for p in points if p['type'] == 'ר' and p['floor'] == C['floor']]
    runs, motors = [], []
    # in the floor fill: one level all the way, short rises to the switches, and no crossing of the double-height rooms (stairs, living)
    side = {p['id']: 'floor' for p in sw}
    for s, ps in (('floor', sw),):
        lv = [route_level(p, s) for p in ps]; zl = route_level(dict(ps[0], loc=[pv, pu], floor=P['floor'], floorRel=FLOOR_REL[P['floor']]), s)
        runs.append([(pv, pu, P['top'] if s == 'ceiling' else P['bottom']), (pv, pu, zl)])
        area = unary_union([p for p, zr, slab, rt in ceil_polys[C['floor']] if rt not in ('mamad', 'wet')]).buffer(SC['wallReach_m'], join_style=2); allp = [(pv, pu)] + [tuple(p['loc']) for p in ps]; lev = [zl] + lv; inT = {0}
        while len(inT) < len(allp):
            (_, way, out), i, j = min(((inside_path(allp[i], allp[j], area), i, j) for i in inT for j in range(len(allp)) if j not in inT), key=lambda x: x[0][0]); inT.add(j)
            if out > 0.01: warnings.append(f"{C['id']}: {out:.2f} מ' מהקו מחוץ לבית")
            q = [(a[0], a[1], lev[i]) for a in way]
            if abs(lev[i] - lev[j]) > 1e-3: q.append((*allp[j], lev[j]))
            runs.append(q)
        for p, z in zip(ps, lv): runs.append([(*p['loc'], z), (*p['loc'], p['H'])]); p['route'] = plane_kind(p, s)
    for p in sw:
        for w in [w for w in WIN if w['id'] == p['window'] and w.get('shutter')]:
            B, h = w['box'], w['width_m'] / 2; o = to_loc(*w['originITM']); f = lambda a: (a[0] * VV[0] + a[1] * VV[1], a[0] * UU[0] + a[1] * UU[1])
            u, v = f(w['uITM']), f(w['vITM']); d = (p['loc'][0] - o[0], p['loc'][1] - o[1]); s = 1 if d[0] * u[0] + d[1] * u[1] >= 0 else -1
            su = d[0] * u[0] + d[1] * u[1]; at = lambda a, b, z: (o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, H0 + z)
            z = B['z'][1] - SC['junction']['belowBoxTop_m']; vi = w['wallV'][0] + SC['junction']['insetFromInnerFace_m']
            path = [(*p['loc'], p['H']), at(su, vi, p['H'] - H0), at(su, vi, z), at(s * h, vi, z)]
            m = dict(window=w['id'], switch=p['id'], side=s, boxITM=at3(at(s * h, vi, z)), cable3d=[at3(q) for q in path], length_m=plen(path), motor_Nm=w['shutter']['motor_Nm'], amps=w['shutter']['amps'] or SC['typicalAmps_strong'], ampsKnown=w['shutter']['amps'] is not None)
            if w.get('variant'): m['variant'] = w['variant']
            motors.append(m)
    live = [m for m in motors if (m.get('variant') or {}).get('show') != 'changed']
    shc.append({**C, 'breaker': SC['breaker'], 'rcd_mA': SC['rcd_mA'], 'supplyCable': SC['supplyCable'], 'motorCable': SC['motorCable'], 'amps': round(sum(m['amps'] for m in live), 2), 'lineLength_m': r3(sum(plen(q) for q in runs)),
                'motorLength_m': r3(sum(m['length_m'] for m in live)), 'runs3d': [[at3(q) for q in r] for r in runs], 'sides': side, 'motors': motors})
json.dump({'_doc': 'מעגלי התריסים: קו מהלוח למפסקים, ומכל מפסק למנוע בקצה ארגז התריס. נוצר ע"י tools/electrical/propose_points.py – לא לערוך ידנית.', 'status': SC['status'], 'source': SC['source'], 'conduitD_mm': SC['conduitD_mm'], 'junction': SC['junction'], 'circuits': shc},
          open(os.path.join(ROOT, 'data/electrical/shutters.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for c in shc: print(c['id'], c['panel'], c['amps'], 'A, line', c['lineLength_m'], 'm, motors', c['motorLength_m'], 'm', c['sides'], [(m['window'], m['side'], m['length_m']) for m in c['motors']])


# ---------------------------------------------------------------- checks
def chk(ref, ok, text):
    checks.append({'ref': ref, 'ok': bool(ok), 'text': text})


for z in zones_out:
    for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ'):
        chk(f"{z['id']}/{k}", z['placed'][k] == z['counts'][k], f"{z['name']}: {TYPE_INFO[k]} – אקסל {z['counts'][k]}, במודל {z['placed'][k]}")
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
        chk(p['id'] + '/plenum', (c[0] - DROP_REL) >= 0.30, f"{p['id']}: חלל ההנמכה {round((c[0] - DROP_REL) * 100)} ס\"מ (מיני מרכזי דורש כ-30)")

# ---------------------------------------------------------------- summary
tot = {k: sum(z['counts'][k] for z in zones_out) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}
pl = {k: sum(z['placed'][k] for z in zones_out) for k in ('מ', 'ש', 'כ', 'ת', 'ר', 'נ')}
rl = defaultdict(float)
for r in routes: rl[r['plane']] += r['length_m']
doc = {
    '_doc': 'ח4 – נקודות חשמל לכל חדר / אזור, צנרת (רצפה / קיר / הנמכה / יציקה) וקרניז LED היקפי. נוצר ע"י tools/electrical/propose_points.py – לא לערוך ידנית. הצעת תכנון (proposal).',
    'status': 'proposal',
    'source': INP['source'] + ' · מיקום: ' + G.DXF + ' (I-FURN / Q-SPCQ / P-SANR-FIXT), data/architecture/rooms.json, openings.json, data/finishes/plaster/surfaces.json (תקרות), data/finishes/dropped-ceiling.json',
    'decisions': INP['decisions'], 'heights': HT, 'rules': RU,
    'frame': FR, 'dropRel': DROP_REL, 'dropStatus': drop['status'],
    'panels': panels_out,
    'zones': zones_out, 'points': points, 'routes': routes, 'checks': checks, 'warnings': warnings,
    'notPlaced': INP['notPlaced'],
    'summary': {'excel': tot, 'placed': pl, 'points': len(points), 'switchStations': sum(1 for p in points if p['type'] == 'switch'),
                'coves_m': r3(sum((z['cove'] or {}).get('length_m', 0) for z in zones_out)), 'conduit_m': {k: r3(v) for k, v in rl.items()},
                'conduitTotal_m': r3(sum(rl.values())), 'checksFailed': sum(1 for c in checks if not c['ok'])},
    'steps': [
        {'step': 'groundSlab', 'n': 1, 'title': 'צנרת ביציקת רצפת הקרקע (= תקרת המרתף) – נקודות תקרה ביחידת הדיור'},
        {'step': 'groundCeiling', 'n': 2, 'title': 'צנרת ביציקת תקרת הקרקע (ממ"ד, אזורים בלי הנמכה)'},
        {'step': 'firstCeiling', 'n': 3, 'title': 'צנרת ביציקת תקרת הגג – תאורה בקומה א\' ובחלל הכפול, הזנת הגג'},
        {'step': 'electricalRough', 'n': 4, 'title': 'הכנות חשמל: קופסאות, צנרת בקירות, ברצפה (לפני המילוי) ובהנמכה'},
        {'step': 'finishes', 'n': 5, 'title': 'גמר: אביזרים, קרניז LED, גופי תאורה'}],
}
out = os.path.join(ROOT, 'data', 'electrical', 'points.json')
json.dump(doc, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('wrote', os.path.relpath(out, ROOT), f"{len(points)} points, {len(routes)} routes, cove {doc['summary']['coves_m']} m, conduit {doc['summary']['conduitTotal_m']} m")
print('excel ', tot); print('placed', pl)
print('failed checks:', [c['ref'] + ' ' + c['text'] for c in checks if not c['ok']])
print('warnings:', warnings)
