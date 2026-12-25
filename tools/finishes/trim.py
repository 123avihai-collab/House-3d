"""One plaster layer, only where it shows (25.12.2026, Avihai: "no double paint, no lower walls painted for no reason").

After the derivation and the one-plane step (flatten.py) the same spot of a wall could carry two sheets (the edge of a slab and
the beam in it, a wall of two floors at the slab band, the jamb of a double-height window), and sheets went on under the ground, behind
the flight of the outside stairs or behind another element. Here every vertical piece is cut:

  1. below what stands in front of it: the paving, the turf of the gardens, the treads of the outside stairs, the slab over the soil
  2. where another element stands against it (concrete, blocks), in a sealed void, under a stone sill or coping (skin.hidden_prisms)
  3. where nothing stands behind it: a face carried on along a wall that ended before it (25.12.2026, Avihai: "a wall in the middle of nowhere")
  4. where another sheet of the same plane already covers it (the one in front stays; the same plane - the order below)

A cut is a rectangle in `cuts` (s0, s1 along a->b, z0, z1), like an opening; the net area goes down with it. A piece with nothing
left is removed. Horizontal pieces (ceilings, heads, soffits, sills) lose the part another one covers. Reveals are cut into smaller quads.
Nothing here is typed in: the levels come from the model data, the tolerances from data/finishes/config.json -> trim.
"""
import math
from collections import defaultdict

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union


def rects(cuts, L, z0, z1):
    """the union of the cuts inside the piece as disjoint cells -> (cells cut, area cut, is everything cut)"""
    cs = [(max(0.0, a), min(L, b), max(z0, c), min(z1, d)) for a, b, c, d in cuts]
    cs = [c for c in cs if c[1] - c[0] > 1e-4 and c[3] - c[2] > 1e-4]
    if not cs: return 0.0
    U = sorted({0.0, L, *[v for c in cs for v in c[:2]]}); Z = sorted({z0, z1, *[v for c in cs for v in c[2:]]}); A = 0.0
    for a, b in zip(U, U[1:]):
        for c, d in zip(Z, Z[1:]):
            m, n = (a + b) / 2, (c + d) / 2
            if any(q[0] < m < q[1] and q[2] < n < q[3] for q in cs): A += (b - a) * (d - c)
    return A


def merge(cuts):
    """the cuts as few rectangles: cells of their own grid, joined along s and then in height"""
    if len(cuts) < 2: return cuts
    U = sorted({v for c in cuts for v in c[:2]}); Z = sorted({v for c in cuts for v in c[2:]}); rows = []
    for a, b in zip(U, U[1:]):
        run = None; col = []
        for c, d in zip(Z, Z[1:]):
            on = any(q[0] < (a + b) / 2 < q[1] and q[2] < (c + d) / 2 < q[3] for q in cuts)
            if on: run = [run[0] if run else c, d]
            elif run: col.append(tuple(run)); run = None
        if run: col.append(tuple(run))
        rows.append((a, b, col))
    out = {}; done = []
    for a, b, col in rows:
        nxt = {}
        for zz in col: nxt[zz] = [out[zz][0] if zz in out else a, b]
        done += [(v[0], v[1], *k) for k, v in out.items() if k not in nxt]; out = nxt
    return done + [(v[0], v[1], *k) for k, v in out.items()]


class Piece:
    def __init__(self, ref, kind, a, b, n, z0, z1, rank, holes=(), own=None, both=False):
        self.ref, self.kind, self.a, self.b, self.z0, self.z1, self.rank, self.own, self.both = ref, kind, a, b, z0, z1, rank, own, both
        self.L = math.dist(a, b); self.u = ((b[0] - a[0]) / self.L, (b[1] - a[1]) / self.L); q = math.hypot(*n); self.n = (n[0] / q, n[1] / q)
        self.off = 0.0 if both else (ref.get('shift') or 0.0); self.holes = [tuple(h) for h in holes] + [(c['s0'], c['s1'], c['z0'], c['z1']) for c in ref.get('cuts') or []]; self.cuts = []

    def s(self, p): return (p[0] - self.a[0]) * self.u[0] + (p[1] - self.a[1]) * self.u[1]
    def d(self, p): return (p[0] - self.a[0]) * self.n[0] + (p[1] - self.a[1]) * self.n[1] - self.off
    def at(self, s, o): return (self.a[0] + self.u[0] * s + self.n[0] * o, self.a[1] + self.u[1] * s + self.n[1] * o)


def air(p, prisms, PT, C):
    """the parts of a sheet with no concrete or block behind it -> [(s0, s1, z0, z1)]"""
    hs = []
    for d in C['airDepths_m']:
        ln = LineString([p.at(0, -d), p.at(p.L, -d)])
        for i in PT.query(ln):
            w = prisms[int(i)]
            if min(w['top'], p.z1) - max(w['bottom'], p.z0) < 1e-3: continue
            q = w['poly'].intersection(ln)
            for g in getattr(q, 'geoms', [q]):
                if g.geom_type == 'LineString' and g.length > 1e-3: ss = sorted(p.s(c) for c in g.coords); hs.append((ss[0] - 0.005, ss[-1] + 0.005, w['bottom'] - 0.005, w['top'] + 0.005))
    hs += p.holes; out = []; mn = C['airMin_m']
    U = sorted({0.0, p.L, *[min(max(v, 0.0), p.L) for h in hs for v in h[:2]]}); Z = sorted({p.z0, p.z1, *[min(max(v, p.z0), p.z1) for h in hs for v in h[2:]]})
    for a, b in zip(U, U[1:]):
        for c, d in zip(Z, Z[1:]):
            if b - a > 1e-6 and d - c > 1e-6 and not any(h[0] < (a + b) / 2 < h[1] and h[2] < (c + d) / 2 < h[3] for h in hs): out.append((a, b, c, d))
    return [h for h in merge(out) if h[1] - h[0] > mn and h[3] - h[2] > mn]


def trim(G, prisms, level, stairs, C):
    """G - derive_finishes globals; prisms - the solids (skin.model_prisms + boxes); level(X, Y) - the lowest level that shows;
    stairs - [(tread polygon, level)]; C - config.trim"""
    r3 = G['r3']; near, mn = C['samePlane_m'], C['minCut_m']; log = defaultdict(float)
    drawn = {t['id']: t.get('drawn', True) is not False for t in G['TYPES']['types']}
    V = []
    for f in G['FACES']:
        if drawn[f['type']]: V.append(Piece(f, 'wall', f['a'], f['b'], f['normal'], f['z0'], f['z1'], 0, [(o['s0'], o['s1'], o['z0'], o['z1']) for o in f['openings']]))
    for b in G['BEAMSURF']:
        if drawn[b['type']]:
            for x in b['sides']:
                if math.dist(x['a'], x['b']) > 1e-3: V.append(Piece(x, 'beam', x['a'], x['b'], x['normal'], x['z0'], x['z1'], 1, own=b))
    for p in G['PATCHES']:
        if p['vertical'] and drawn[p['type']] and math.dist(p['a'], p['b']) > 1e-3: V.append(Piece(p, 'patch', p['a'], p['b'], p['normal'], p['z0'], p['z1'], 2))
    for r in G['REVS']:
        if not drawn[r['type']]: continue
        for q in r['quads']:
            Q = q['q']
            if q['part'] != 'jamb' or math.dist(Q[0][:2], Q[1][:2]) < 1e-3: continue
            a, b = Q[0][:2], Q[1][:2]; L = math.dist(a, b); V.append(Piece(q, 'reveal', a, b, (-(b[1] - a[1]) / L, (b[0] - a[0]) / L), Q[0][2], Q[2][2], 3, own=r, both=True))
    V = [p for p in V if not p.ref.get('hidden')]
    PT = shapely.STRtree([p['poly'] for p in prisms])
    for p in V:
        # 1. the ground in front of it
        if p.kind != 'reveal':
            k = max(1, int(math.ceil(p.L / C['step_m']))); e = np.linspace(0, p.L, k * 4 + 1)
            P = np.array([p.at(min(max(s, 0.01), max(p.L - 0.01, 0.01)), p.off + 0.03) for s in e]); g = level(P[:, 0], P[:, 1])
            for i in range(k):
                lo = float(np.min(g[i * 4:i * 4 + 5]))
                if lo - p.z0 > mn: p.cuts.append((e[i * 4], e[i * 4 + 4], p.z0 - 1, lo)); log['ground'] += (e[i * 4 + 4] - e[i * 4]) * (min(lo, p.z1) - p.z0)
            for poly, z in stairs:
                q = poly.intersection(LineString([p.at(0, p.off + 0.05), p.at(p.L, p.off + 0.05)]))
                if q.is_empty or q.length < 0.02 or z - p.z0 < mn: continue
                ss = sorted(p.s(c) for c in q.coords); p.cuts.append((ss[0] - 0.012, ss[1] + 0.012, p.z0 - 1, z)); log['stairs'] += q.length * (min(z, p.z1) - p.z0)
        # 2. another element against it
        sides = (1, -1) if p.both else (1,)
        hit = []
        for sg in sides:
            ln = LineString([p.at(0.002, sg * (p.off + 0.02)), p.at(max(p.L - 0.002, 0.003), sg * (p.off + 0.02))]); hs = []
            for i in PT.query(ln):
                w = prisms[int(i)]; zb, zt = max(w['bottom'], p.z0), min(w['top'], p.z1)
                if zt - zb < mn: continue
                q = w['poly'].intersection(ln)
                for g_ in getattr(q, 'geoms', [q]):
                    if g_.geom_type != 'LineString' or g_.length < mn: continue
                    ss = sorted(p.s(c) for c in g_.coords); hs.append((ss[0] - 0.002, ss[-1] + 0.002, w['bottom'], w['top']))
            hit.append(hs)
        if p.both:   # a jamb: inside the wall only where there is material on both sides of it
            hs = [(max(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), min(a[3], b[3])) for a in hit[0] for b in hit[1]]
            hs = [h for h in hs if h[1] - h[0] > mn and h[3] - h[2] > mn]
        else: hs = hit[0]
        if p.kind != 'reveal':
            for h in air(p, prisms, PT, C): p.cuts.append(h); log['air'] += (min(h[1], p.L) - max(h[0], 0)) * (min(h[3], p.z1) - max(h[2], p.z0))
        for h in hs: p.cuts.append(h); log['against'] += (min(h[1], p.L) - max(h[0], 0)) * (min(h[3], p.z1) - max(h[2], p.z0))
    # 4. one sheet on one plane
    ST = shapely.STRtree([LineString([p.a, p.b]).buffer(near + 0.09) for p in V])
    for i, p in enumerate(V):
        for j in ST.query(LineString([p.a, p.b])):
            g = V[int(j)]
            if g is p or g.kind == 'reveal' and p.kind != 'reveal': continue
            dot = p.n[0] * g.n[0] + p.n[1] * g.n[1]
            if dot < 0.9995 and not (p.both and dot < -0.9995): continue
            da, db = p.d(g.at(0, g.off)), p.d(g.at(g.L, g.off)); dd = (da + db) / 2
            if max(abs(da), abs(db)) > near: continue
            # how far g stands in front of p - read in the frame of the first of the two, so that both see the same answer
            if p.both and not g.both: back = 1.0
            elif int(j) < i: back = -((g.d(p.at(0, p.off)) + g.d(p.at(p.L, p.off))) / 2)
            else: back = dd
            if back < -0.0015 or (back < 0.0015 and (g.rank, int(j)) > (p.rank, i)): continue
            s0, s1 = sorted((p.s(g.a), p.s(g.b)))
            if min(s1, p.L) - max(s0, 0) < mn or min(p.z1, g.z1) - max(p.z0, g.z0) < mn: continue
            # what g really covers: itself less its openings
            Zs = sorted({g.z0, g.z1, *[min(max(v, g.z0), g.z1) for h in g.holes for v in h[2:]]}); fw = p.s(g.b) > p.s(g.a)
            Ss = sorted({0.0, g.L, *[min(max(v, 0.0), g.L) for h in g.holes for v in h[:2]]})
            for a, b in zip(Ss, Ss[1:]):
                for c, d in zip(Zs, Zs[1:]):
                    if any(h[0] < (a + b) / 2 < h[1] and h[2] < (c + d) / 2 < h[3] for h in g.holes): continue
                    x0, x1 = (s0 + a, s0 + b) if fw else (s1 - b, s1 - a)
                    if min(x1, p.L) - max(x0, 0) > 1e-3 and min(d, p.z1) - max(c, p.z0) > 1e-3: p.cuts.append((x0, x1, c, d)); log['double'] += (min(x1, p.L) - max(x0, 0)) * (min(d, p.z1) - max(c, p.z0))
    # the records
    gone = set(); tot = 0.0; top = []
    for p in V:
        if not p.cuts: continue
        hol = rects(p.holes, p.L, p.z0, p.z1); cut = rects(p.holes + p.cuts, p.L, p.z0, p.z1) - hol; left = p.L * (p.z1 - p.z0) - hol - cut
        if cut < 1e-4: continue
        tot += cut; top.append((round(cut, 3), (p.own or p.ref).get('key')))
        x = p.ref; whole = left < C['minLeft_m2']
        if p.kind == 'reveal':
            A = p.L * (p.z1 - p.z0); qs = []
            if not whole:
                U = sorted({0.0, p.L, *[min(max(v, 0.0), p.L) for c in p.cuts for v in c[:2]]}); Z = sorted({p.z0, p.z1, *[min(max(v, p.z0), p.z1) for c in p.cuts for v in c[2:]]})
                for a, b in zip(U, U[1:]):
                    for c, d in zip(Z, Z[1:]):
                        if b - a < 1e-3 or d - c < 1e-3 or any(q[0] < (a + b) / 2 < q[1] and q[2] < (c + d) / 2 < q[3] for q in p.cuts): continue
                        A0, B0 = p.at(a, 0), p.at(b, 0); qs.append(dict(part='jamb', q=[[r3(A0[0]), r3(A0[1]), r3(c)], [r3(B0[0]), r3(B0[1]), r3(c)], [r3(B0[0]), r3(B0[1]), r3(d)], [r3(A0[0]), r3(A0[1]), r3(d)]]))
            R = p.own; R['quads'] = [y for q in R['quads'] for y in (qs if q is x else [q])]; R['area'] = R['net'] = r3(max(0.0, R['area'] - (A if whole else cut))); continue
        if whole: gone.add(id(x)); cut += left
        else: x['cuts'] = [dict(s0=r3(a), s1=r3(b), z0=r3(c), z1=r3(d)) for a, b, c, d in merge([h for h in p.holes[len(x.get('openings') or []):]] + [(max(a, -0.2) if a > 0.004 else -0.2, min(b, p.L + 0.2) if b < p.L - 0.004 else p.L + 0.2, max(c, p.z0 - 0.05), d if d < p.z1 - 0.004 else p.z1 + 0.05) for a, b, c, d in p.cuts])]
        if p.kind == 'beam':
            B = p.own; x['area'] = r3(max(0.0, x['area'] - cut)); B['area'] = B['net'] = r3(max(0.0, B['area'] - cut))
        else:
            k0 = x['net']; x['net'] = r3(max(0.0, k0 - cut))
            if p.kind == 'patch': x['area'] = x['net']
            if x.get('scaffoldArea') and k0: x['scaffoldArea'] = r3(x['scaffoldArea'] * x['net'] / k0)
    n0 = sum(len(G[k]) for k in ('FACES', 'PATCHES', 'BEAMSURF', 'REVS'))
    G['FACES'][:] = [f for f in G['FACES'] if id(f) not in gone]; G['PATCHES'][:] = [f for f in G['PATCHES'] if id(f) not in gone]
    for b in G['BEAMSURF']: b['sides'] = [x for x in b['sides'] if id(x) not in gone]
    # horizontal pieces: one sheet per level and direction
    H = [(0, False, c, c) for c in G['CEILS']] + [(1, True, t, t) for t in G['TOPS']] + [(2, x['part'] == 'top', x, b) for b in G['BEAMSURF'] for x in b['flats']] + [(3, p['up'], p, p) for p in G['PATCHES'] if not p['vertical'] and not p.get('hidden')]
    H = [(k, up, x, own, Polygon(x['ringITM'], x.get('holesITM') or []).buffer(0)) for k, up, x, own in H if drawn[own['type']]]; dead = set(); add = []
    for i, (k, up, x, own, P) in enumerate(H):
        sub = [Q for j, (k2, up2, y, _, Q) in enumerate(H) if j < i and up2 == up and id(y) not in dead and abs(y['z'] - x['z']) < near and Q.intersects(P)]
        z = x['z'] + (0.02 if up else -0.02)
        sub += [prisms[int(j)]['poly'] for j in PT.query(P) if prisms[int(j)]['bottom'] < z < prisms[int(j)]['top']]
        if up:   # the head of a wall or a beam under the ground / the paving / the treads
            c = P.representative_point()
            if float(level(np.array([c.x]), np.array([c.y]))[0]) - x['z'] > mn: sub.append(P)
        if not sub: continue
        R = P.difference(unary_union(sub).buffer(0.002, join_style=2)); cut = P.area - R.area
        if cut < C['minLeft_m2']: continue
        qs = [q for q in getattr(R.buffer(-0.004, join_style=2).buffer(0.004, join_style=2), 'geoms', [R.buffer(-0.004, join_style=2).buffer(0.004, join_style=2)]) if q.geom_type == 'Polygon' and q.area > C['minLeft_m2']]
        tot += P.area - sum(q.area for q in qs); log['flat'] += P.area - sum(q.area for q in qs)
        new = []
        for q in qs: new.append(dict(x, ringITM=[[r3(a), r3(b)] for a, b in list(q.exterior.coords)[:-1]], holesITM=[[[r3(a), r3(b)] for a, b in list(h.coords)[:-1]] for h in q.interiors], area=r3(q.area), **({'net': r3(q.area)} if 'net' in x else {})))
        if k == 2:
            own['flats'] = [y for f in own['flats'] for y in (new if f is x else [f])]; own['area'] = own['net'] = r3(max(0.0, own['area'] - P.area + sum(q.area for q in qs)))
        else:
            L = G[{0: 'CEILS', 1: 'TOPS', 3: 'PATCHES'}[k]]; i0 = next(n for n, y in enumerate(L) if y is x)
            for n, y in enumerate(new): y['key'] = x['key'] + (f'/{n + 1}' if n else '')
            L[i0:i0 + 1] = new
        dead.add(id(x))
    G['BEAMSURF'][:] = [b for b in G['BEAMSURF'] if b['sides'] or b['flats']]; G['REVS'][:] = [r for r in G['REVS'] if r['quads']]
    return dict(removed=n0 - sum(len(G[k]) for k in ('FACES', 'PATCHES', 'BEAMSURF', 'REVS')), cut=r3(tot), top=sorted(top, key=lambda t: -t[0])[:12], **{k: r3(v) for k, v in log.items()})
