"""Stairs, ממ"ד and block walls against the concrete (second part of tools/derive_joints.py – Avihai 22.12.2026).

What comes after the concrete stops at it: a stair at the wall top / beam face it reaches, a block, lintel or shutter box at the
concrete face beside it. The ממ"ד window niches are cut out of the walls in derive_joints.py itself (kind 'niche').
Display only. A clash the drawings contain (a window head inside a beam) is not trimmed – it is listed and stays marked red.
"""
import math
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

TOL_V, TOL_W = 0.002, 0.006    # shared volume (m³) / width (m) below this = drawing tolerance
polys = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if isinstance(q, Polygon) and q.area > 1e-5]
r3 = lambda v: round(v, 3)


class It:   # one solid: plan polygons with levels, in a local frame (o, u along, n across)
    def __init__(s, key, kind, parts, variant=None, frame=None, src=None):
        s.key, s.kind, s.parts, s.variant, s.frame, s.src = key, kind, parts, variant, frame, src


def quad(o, u, n, s0, s1, t0, t1):
    return Polygon([(o[0] + u[0] * s + n[0] * t, o[1] + u[1] * s + n[1] * t) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))])


def local(g, frame):
    o, u, n = frame; p = [((x - o[0]) * u[0] + (y - o[1]) * u[1], (x - o[0]) * n[0] + (y - o[1]) * n[1]) for q in polys(g) for x, y in q.exterior.coords]
    return min(a for a, _ in p), max(a for a, _ in p), min(b for _, b in p), max(b for _, b in p)


def flight_parts(f, prof):
    pg = Polygon(prof).buffer(0); ss = sorted({r3(p[0]) for p in prof}); a, b = ss[0], ss[-1]
    cuts = sorted(set(ss) | {r3(a + i * 0.02) for i in range(int((b - a) / 0.02) + 1)}); out = []
    for s0, s1 in zip(cuts, cuts[1:]):
        x = pg.intersection(LineString([((s0 + s1) / 2, -99), ((s0 + s1) / 2, 99)]))
        for q in (x.geoms if hasattr(x, 'geoms') else [x]):
            if q.length > 0.001: z = [c[1] for c in q.coords]; out.append((quad(f['originITM'], f['runDirITM'], f['rightDirITM'], s0, s1, 0, f['width_m']), min(z), max(z)))
    return out


def solids(J, P):
    X = []; S, B, M = J('data/structure/stairs.json'), J('data/architecture/blocks.json'), J('data/architecture/mamad.json')
    tiled = {x['flight']: x.get('concreteProfile') for x in J('data/finishes/tiling/exterior.json').get('stairs') or []}
    def flight(f, v=None):
        prof = tiled.get(f['id']) or f['profile']; X.append(It(f['id'], 'flight', flight_parts(f, prof), v, (f['originITM'], f['runDirITM'], f['rightDirITM']), dict(f, prof=prof)))
    for st in S['stairs']:
        for f in st.get('flights') or []: flight(f)
        for l in st.get('landings') or []: X.append(It(l['id'], 'landing', [(P(l['ringITM']), l['topRel'] - l['thickness_m'], l['topRel'])]))
        C = st.get('concreteProposal')
        for t in st.get('treads') or []: X.append(It(f"{st['id']}:{t['n']}", 'tread', [(P(t['ringITM']), t['topRel'] - st['treadThickness_m'], t['topRel'])], C and (C['change'], 'original')))
        if C:
            for f in C['flights']: flight(f, (C['change'], 'changed'))
            for n in C['turn']['treads']:
                t = next(t for t in st['treads'] if t['n'] == n); z = t['topRel'] - C['finish_m']; X.append(It(f"{st['id']}:turn{n}", 'landing', [(P(t['ringITM']), z - C['turn']['thickness_m'], z)], (C['change'], 'changed')))
    rem = {w: c for c, g in J('data/changes/owner-changes-geometry.json')['changes'].items() for w in (g.get('blocks') or {}).get('removeWalls') or [] if isinstance(w, str)}
    va = lambda x: (x['variant']['change'], x['variant']['show']) if x.get('variant') else None
    for w in B['walls']:
        rb = w.get('removedBy') or rem.get(w['id']); v = va(w) or (rb and (rb, 'original')); (a, b), L, t = w['axisITM'], w['length_m'], w['thickness_m'] / 2
        u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); n = (-u[1], u[0]); H = w['openings'] + (w.get('lintels') or []) + (w.get('voids') or [])
        cl = lambda x, lo, hi: min(max(x, lo), hi)
        ss = sorted({0, L} | {cl(h[k], 0, L) for h in H for k in ('s0', 's1')}); zs = sorted({w['bottomRel'], w['topRel']} | {cl(h[k], w['bottomRel'], w['topRel']) for h in H for k in ('z0', 'z1')})
        X.append(It(w['id'], 'block', [(quad(a, u, n, s0, s1, -t, t), z0, z1) for s0, s1 in zip(ss, ss[1:]) for z0, z1 in zip(zs, zs[1:]) if s1 - s0 > 0.004 and z1 - z0 > 0.004
                    and not any(h['s0'] - 1e-6 <= s0 and s1 <= h['s1'] + 1e-6 and h['z0'] - 1e-6 <= z0 and z1 <= h['z1'] + 1e-6 for h in H)], v, (a, u, n), w))
        for l in w.get('lintels') or []: X.append(It(l['id'], 'lintel', [(quad(a, u, n, l['s0'], l['s1'], -t, t), l['z0'], l['z1'])], v, (a, u, n), l))
    O = {o['id']: o for o in J('data/architecture/openings.json')['openings']}
    for b in B['shutterBoxes']:
        o = O.get(b['opening'])
        if not o or b.get('box_m') is None: continue
        t, u, W = b['depth_m'] / 2, o['axisITM'], o['width_m'] / 2; n = (-u[1], u[0])
        X.append(It('SB-' + b['opening'], 'box', [(quad(o['centerITM'], u, n, -W, W, -t, t), b['headRel'] - b['box_m'], b['headRel'])], va(b), (o['centerITM'], u, n), b))
    W, D = M['window'], M['door']
    mb = lambda e, u, v, z: [(quad(e['originITM'], e['uITM'], e['vITM'], *u, *v), *z)]
    for e, l in [(W, l) for l in W['leaves']] + [(D, D['leaf'])]:
        for k in ('closedU', 'openU'): X.append(It(f"{l['id']}/{k}", 'mamad', mb(e, l[k], l['v'], l['zRel'])))
    X.append(It('G09-glass', 'mamad', mb(W, W['glass']['u'], W['glass']['v'], W['glass']['zRel'])))
    return X


def shared(a, b):
    """[(plan polygon, z0, z1)] two solids share"""
    out = []
    for p in a.parts:
        for q in b.parts:
            z0, z1 = max(p[1], q[1]), min(p[2], q[2])
            if z1 - z0 > 0.004:
                g = p[0].intersection(q[0])
                if g.area > 1e-5: out.append((g, z0, z1))
    return out


vol = lambda sh: sum(g.area * (z1 - z0) for g, z0, z1 in sh)
apart = lambda a, b: a.variant and b.variant and a.variant[0] == b.variant[0] and a.variant[1] != b.variant[1]   # never in the model together


def fit(J, P, concrete):
    """concrete: [(key, kind, parts)] as displayed. Returns (display data, what was fitted, clashes of the drawings, what is left)"""
    X = solids(J, P); C = [It(k, 'conc:' + kind, parts) for k, kind, parts in concrete]
    tree = STRtree([unary_union([p[0] for p in c.parts]) for c in C]); hull = lambda x: unary_union([p[0] for p in x.parts])
    out = dict(flights={}, treads={}, blocks={}, lintels={}, boxes={}); done, clash = [], []
    for x in X:
        if not x.parts: continue
        for i in sorted(tree.query(hull(x))):
            c = C[i]; sh = shared(x, c); v = vol(sh)
            if v < 0.0005: continue
            rec = dict(a=x.key, b=c.key, kind=x.kind, volume_l=round(v * 1000, 1), z=[r3(min(s[1] for s in sh)), r3(max(s[2] for s in sh))])
            if x.kind == 'box' and c.kind in ('conc:cbeam', 'conc:beam'): clash.append(rec); continue
            if x.kind == 'flight':      # the side profile loses what is inside the wall top / beam (over the whole width)
                w, wide = x.src['width_m'], []
                for p in c.parts:
                    for q in x.parts:
                        if min(p[2], q[2]) - max(p[1], q[1]) > 0.004 and p[0].intersection(q[0]).area > 0.3 * q[0].area: l = local(q[0], x.frame); wide.append(box(l[0], p[1], l[1], p[2]))
                if not wide: continue
                pr = Polygon(out['flights'].get(x.key) or x.src['prof']).buffer(0)
                pr = max(polys(pr.difference(unary_union(wide)).buffer(-0.004, join_style=2).buffer(0.004, join_style=2).simplify(0.001)), key=lambda q: q.area); out['flights'][x.key] = [[r3(a), r3(b)] for a, b in pr.exterior.coords[:-1]]
                x.parts = flight_parts(x.src, out['flights'][x.key])
            elif x.kind == 'tread':
                g = max(polys(x.parts[0][0].difference(unary_union([s[0] for s in sh])).buffer(-0.005, join_style=2).buffer(0.005, join_style=2)), key=lambda q: q.area).simplify(0.001)
                out['treads'][x.key] = [[r3(a), r3(b)] for a, b in g.exterior.coords[:-1]]; x.parts = [(g, *x.parts[0][1:])]
            elif x.kind in ('block', 'lintel', 'box'):
                n0 = sum(len(out[k]) for k in ('lintels', 'boxes')) + sum(map(len, out['blocks'].values()))
                for g, z0, z1 in sh:
                    s0, s1, t0, t1 = local(g, x.frame)
                    if min(s1 - s0, t1 - t0) < TOL_W: continue
                    if x.kind == 'block': out['blocks'].setdefault(x.key, []).append([r3(s0), r3(s1), r3(z0), r3(z1), r3(t0), r3(t1)])
                    else:       # a lintel / box is shortened at that end
                        k = 'lintels' if x.kind == 'lintel' else 'boxes'; a, b, *_ = local(hull(x), x.frame); a, b = (s1, b) if s0 - a < b - s1 else (a, s0); out[k][x.key] = [r3(a), r3(b)]
                        n = local(hull(x), x.frame); x.parts = [(quad(*x.frame, a, b, n[2], n[3]), *x.parts[0][1:])]
                if sum(len(out[k]) for k in ('lintels', 'boxes')) + sum(map(len, out['blocks'].values())) == n0: continue
                if x.kind == 'block': x.parts = _minus(x, out['blocks'].get(x.key) or [])
            else: continue
            done.append(rec)
    # two lintels of one wall that overlap on the pier between two doors: the second starts where the first ends
    L = [x for x in X if x.kind == 'lintel']
    for i, a in enumerate(L):
        for b in L[i + 1:]:
            if a.frame[0] == b.frame[0] and not apart(a, b) and vol(shared(a, b)) > 0.0005:
                n = local(hull(b), b.frame); e = local(hull(a), a.frame)[1]; out['lintels'][b.key] = [r3(e), r3(n[1])]
                done.append(dict(a=b.key, b=a.key, kind='lintel-lintel', volume_l=round(vol(shared(a, b)) * 1000, 1), z=[a.parts[0][1], a.parts[0][2]])); b.parts = [(quad(*b.frame, e, n[1], n[2], n[3]), *b.parts[0][1:])]
    # proof: everything against everything
    A = [x for x in X if x.parts] + C; T = STRtree([hull(a) for a in A]); known = {(c['a'], c['b']) for c in clash}; left = []; n = 0
    for i, a in enumerate(A[:len(A) - len(C)]):
        for j in T.query(hull(a)):
            b = A[j]
            if j <= i or apart(a, b) or a.kind == b.kind == 'mamad' or {a.kind, b.kind} <= {'flight', 'landing', 'tread'} or (a.key, b.key) in known: continue
            n += 1; v = vol(shared(a, b))
            if v > TOL_V: left.append(dict(a=a.key, b=b.key, volume_l=round(v * 1000, 1)))
    return out, done, clash, left, n


def _minus(x, cuts):
    res = x.parts
    for s0, s1, z0, z1, t0, t1 in cuts:
        q = quad(*x.frame, s0, s1, t0, t1); nxt = []
        for g, a, b in res:
            if b <= z0 or a >= z1 or not g.intersects(q): nxt.append((g, a, b)); continue
            nxt += [(h, max(a, z0), min(b, z1)) for h in polys(g.difference(q))] + ([(g, a, z0)] if a < z0 else []) + ([(g, z1, b)] if b > z1 else [])
        res = nxt
    return res
