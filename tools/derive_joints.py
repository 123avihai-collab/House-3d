#!/usr/bin/env python3
"""Joints of the cast elements: no material passes through material (Avihai 22.12.2026).

The sheets give every beam / wall / column its full size, so where two of them meet the same space belongs to both. This gives
each shared space to ONE element, by the order of construction, and the other element stops at its face:
  - a pile ends at the underside of the beam / footing it carries, only its bars go in (K-400, pile head detail); void formers stop at it
  - a wall / column stops at the underside of the beam it carries; a wall / column on top of a beam starts at the beam's top
  - beam-column node under a ceiling: the column runs through up to the slab, the beam stops at the column's faces
  - two beams: the one that runs on past the other is the main beam, the secondary one stops at its side face; at a corner where
    both end (one cast) the deeper / wider / longer one takes the corner
  - a beam that reaches a perimeter footing / wall stays whole, the footing joins its sides and the wall stands on it (one pour)
  - a perimeter footing / wall is cast before the outdoor slabs that reach it, and after the house slabs
  - the ממ"ד window niches are hollow in the walls; the utilities pillar stands on the footings and pile under it
  - stairs, block walls, lintels and shutter boxes stop at the concrete (tools/joint_fit.py)
  - lean concrete and void formers fill only what is left under the slabs and beams
Display outlines only: axes, sections, levels and quantities stay as on the sheets. Joints that the sheets do not settle are listed
in "open" (docs/verification/joints.md, docs/open-issues.md) and nothing is assumed about them beyond the order above.

Input : data/structure/{framing,floor-*,perimeter,piles,pool,slab-display}.json, data/finishes/exterior/hatches.json, data/config/{display,tags}.json, data/changes/owner-changes-geometry.json
Output: data/structure/joint-display.json, docs/verification/joints.json.   Run after tools/derive_slab_display.py.  --check = report only
"""
import json, math, os, sys
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import joint_fit

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
P = lambda r, h=None: Polygon(r, h or []).buffer(0)
MIN_H, MIN_A = 0.01, 0.0005     # shared height / area below this = drawing tolerance
SLIVER = 0.012                  # strips up to 2 x this left beside a cut are dropped (drawing tolerance)
BEARS = 0.25                     # share of a pile's head under a beam: more than this = the pile carries it
ALONG = 0.5                      # share of a beam's area over one column: more than this = the beam runs along the column
polys = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if isinstance(q, Polygon) and q.area > 0.002]


def rect(b):
    return LineString(b['axisITM']).buffer(b['width_m'] / 2, cap_style=2)


class El:
    def __init__(s, key, kind, parts, axis=None, step='house', variant=False, order=0, depth=0, width=0):
        s.key, s.kind, s.parts, s.axis, s.step, s.variant, s.order, s.depth, s.width = key, kind, parts, axis, step, variant, order, depth, width
        s.b, s.t = min(p[1] for p in parts), max(p[2] for p in parts)
        s.g = unary_union([p[0] for p in parts])


def load():
    fr, per = J('data/structure/framing.json'), J('data/structure/perimeter.json')
    fl = {f: J(f'data/structure/floor-{f}.json') for f in ('ground', 'first', 'roof')}
    sd, outdoor = J('data/structure/slab-display.json')['slabs'], set(J('data/config/tags.json')['outdoorZones'])
    zone = fl['ground']['beamZones']; early = set(fl['ground']['outdoorBeamsCheck'].get('earlyFootings') or [])
    E = []; add = lambda *a, **k: E.append(El(*a, order=len(E), **k))
    wp = lambda w: ([(P(p['ringITM'], p.get('holesITM')), w['bottomRel'], w['topRel']) for p in w['partsITM']] if w.get('partsITM') else [(P(w['footprintITM'], w.get('holesITM')), w['bottomRel'], w['topRel'])]) \
        + [(P(x['ringITM'], x.get('holesITM')), x['bottomRel'], x['topRel']) for x in (w.get('infill') or []) + (w.get('raisedITM') or [])]
    for p in J('data/structure/piles.json')['piles']:
        add(f"pile:{p['id']}", 'pile', [(Point(p['E'], p['N']).buffer(p['diameter_m'] / 2, 6), p.get('tipRel', p['headRel'] - 1), p['headRel'])])
    for b in fr['groundBeams']:
        if b.get('axisITM'):
            add(f"found:{b['id']}", 'beam', [(rect(b), b['bottomRel'], b['topRel'])], axis=b['axisITM'], step='outdoor' if zone.get(b['id']) in outdoor else 'basement' if b['sheet'] == 'K-11' else 'house', depth=b['depth_m'], width=b['width_m'])
    for c in fr['pileCaps']: add(f"found:{c['id']}", 'cap', [(P(c['ringITM']), c['bottomRel'], c['topRel'])])
    for w in fr['basementWalls']: add(f"basement:{w['id']}", 'wall', wp(w))
    for ch, G in J('data/changes/owner-changes-geometry.json')['changes'].items():
        for x in G.get('wallsChanged') or []:
            w = next(w for w in fr['basementWalls'] if w['id'] == x['replaces'])
            for i, p in enumerate(x['pieces']): 
                q = P(p['footprintITM'], p.get('holesITM'))   # + the concrete sill / lintel of the windows that stay in this piece
                fill = [(P(f['ringITM']).difference(q), f['bottomRel'], f['topRel']) for f in w.get('infill') or [] if P(f['ringITM']).buffer(0.01).intersection(q).area > 0.002]
                add(f"basement:{w['id']}·{ch}-{i + 1}", 'wall', [(q, w['bottomRel'], w['topRel'])] + [f for f in fill if f[0].area > 0.002], variant=True)
    sl = lambda key, s, ring, z: add(key, 'slab', [(P(d['ringITM'], d['holesITM']), d.get('bottomRel', s[0]), d.get('topRel', s[1])) for d in sd.get(key.split(':')[1]) or [dict(ringITM=ring[0], holesITM=ring[1])]], step='outdoor' if z in outdoor else 'house')
    for s in fr['slabs']: sl(f"basement:{s['id']}", (s['top'] - s['thickness_m'], s['top']), (s['outlineITM'], s.get('holesITM')), None)
    for f, F in fl.items():
        for w in F['walls']: add(f"{f}:{w['id']}", 'wall', wp(w))
        for c in F['columns']: add(f"{f}:{c['id']}", 'column', [(P(c['footprintITM']), c['bottomRel'], c['topRel'])])
        C = F.get('ceiling') or {}
        for s in (F.get('slab') or []) + C.get('slab', []): sl(f"{f}:{s['id']}", (s['bottomRel'], s['topRel']), (s['footprintITM'], s.get('holesITM')), s.get('zone'))
        for b in C.get('beams', []):
            if b.get('axisITM'): add(f"{f}:{b['id']}", 'cbeam', [(rect(b), b['bottomRel'], b['topRel'])], axis=b['axisITM'], step=f, depth=b['depth_m'], width=b['width_m'])
    def stepped(w):   # a footing / wall with a part at another level (stepDown – the west footing inside the utilities pillar, OC-19)
        q = w.get('stepDown'); full = P(w['ringITM'])
        if not q: return [(full, w['bottomRel'], w['topRel'])]
        s = P(q['ringITM']); return [(full.difference(s.buffer(0.001, join_style=2)), w['bottomRel'], w['topRel']), (s, q['bottomRel'], q['topRel'])]
    for w in per['footings']: add(f"per:{w['id']}", 'footing', stepped(w), step='early' if w['id'] in early else 'yard')
    for w in per['walls']: add(f"per:{w['id']}", 'pwall', stepped(w), step='yard')
    pl = J('data/structure/stairs.json')['pillar']
    add('per:PIL1', 'pillar', [(P(r, (pl.get('wallHolesITM') or [])[i]), pl['bottomRel'], pl['topRel']) for i, r in enumerate(pl['wallsITM'])], step='yard')
    W = J('data/architecture/mamad.json')['window']
    for i, n in enumerate(W['niches']): add(f'niche:{i}', 'niche', [(joint_fit.quad(W['originITM'], W['uITM'], W['vITM'], *n['u'], *n['v']), *n['zRel'])])
    pool = pool_parts(); add('pool:walls', 'pool', pool['walls'], step='basement'); add('pool:slabs', 'pool', pool['slabs'], step='basement')
    U = fl['ground']['underSlab']; tot = sum(x['thickness_m'] for x in U['buildUp'])
    for i, p in enumerate(U['pieces']):
        z = p['topRel'] - tot
        for j, x in enumerate(U['buildUp']):
            add(f'lean:{i}:{j}', 'lean', [(P(p['footprintITM'], p['holesITM']), z, z + x['thickness_m'])]); z += x['thickness_m']
    return E, fl


def pool_parts():
    """the pool, its overflow gutter, the machine room under the deck and the cover pit (pool.json, sections A / B): concrete up to the deck
    slab 280.35 (the pool walls up to the deck). The slabs lie between the walls; the pit shares the gutter's outer lip"""
    PL = J('data/structure/pool.json'); H0 = J('data/site/origin.json')['H0']; q, g, t, c = (PL[k] for k in ('pool', 'gutter', 'tank', 'channel')); z = lambda v: round(v - H0, 4)
    roof = J('data/finishes/exterior/hatches.json')['roof']['bottom']; low = min(q['slabUndersideWest'], q['slabUndersideEast'])
    pw = unary_union([P(w).buffer(0.004, join_style=2) for w in q['wallsITM']]).buffer(-0.004, join_style=2); pin = P(q['outerITM']).difference(pw.buffer(0.002))
    pin = max(polys(pin), key=lambda x: x.area); pw = P(q['outerITM']).difference(pin); lip = P(g['ringOuterITM'], [g['ringInnerITM']]); trough = P(g['ringInnerITM'], [q['outerITM']])
    tank, tw = P(t['outerITM']), unary_union([P(w).buffer(0.004, join_style=2) for w in t['wallsITM']]).buffer(-0.004, join_style=2).difference(lip)
    # the strip under the gutter is one room with the machine room (its side walls run on to the pool wall)
    room = P(t['pitITM']).difference(pw)
    walls = [(pw, z(low), z(q['deck'])), (lip, z(g['bottom']), z(g['lipTop'])), (trough, z(g['bottom']), z(g['floor']))] \
        + [(x, z(t['slabUnderside']), z(roof)) for x in polys(tw)] + [(x, z(t['slabUnderside']), z(g['bottom'])) for x in polys(tank.intersection(lip))] \
        + [(P(w).difference(pw), z(t['slabUnderside']), z(t['underGutterWallsTop'])) for w in t['underGutterWallsITM']]
    def pit(f, b):   # floor over the whole outline (under the lip too), walls beside the lip
        solid = lambda x: x.buffer(-0.01, join_style=2).buffer(0.01, join_style=2)   # no mm-wide sliver along the lip (drawn as a lid over the pit, model 43)
        out, inn = P(c['outerITM']), P(c['innerITM']).difference(lip); ring = solid(out.difference(lip))
        return [(out, z(b), min(z(f), z(g['bottom'])))] + ([(ring, z(g['bottom']), z(f))] if f > g['bottom'] else []) + ([(out.intersection(lip), z(f), z(g['bottom']))] if f < g['bottom'] else []) + [(solid(ring.difference(inn)), z(f), z(q['deckSlabTop']))]
    pits = {'orig': pit(c['floor'], c['bottom'])}
    for x in J('data/changes/owner-changes.json')['changes']:
        y = x.get('poolChannel')
        if y: f = c['top'] - y['lidThickness_m'] - y['clearUnderLid_m']; pits[x['id']] = pit(f, f - y['slabThickness_m'])
    return dict(walls=walls, pits=pits, slabs=[(pin, z(low), z(q['floorFinish'])), (room.difference(unary_union([w[0] for w in walls[3:]])), z(t['slabUnderside']), z(t['floorFinish']))])


def column_tops(E, fl):
    """beam-column nodes: a column under ceiling beams runs up to the slab (or the beam's top where there is no slab) – same rule as before (Avihai 11.12.2026)"""
    tops, by = {}, {e.key: e for e in E}
    for f, F in fl.items():
        C = F.get('ceiling') or {}
        for c in F['columns']:
            e, top = by[f"{f}:{c['id']}"], c['topRel']; ce = Point(sum(p[0] for p in c['footprintITM']) / len(c['footprintITM']), sum(p[1] for p in c['footprintITM']) / len(c['footprintITM']))
            # a beam that lies along the column (wider than it, over most of its own length) is cast on top of it as a whole beam: B-21 on C10 (K-31, K-32)
            if any(b.get('axisITM') and abs(b['bottomRel'] - c['topRel']) < 0.01 and e.g.intersection(rect(b)).area > ALONG * rect(b).area for b in C.get('beams', [])): continue
            for b in C.get('beams', []):
                if not b.get('axisITM') or b['bottomRel'] > c['topRel'] + 0.01 or b['topRel'] < c['topRel'] - 0.01 or e.g.intersection(rect(b)).area < 0.001: continue
                s = next((s for s in C.get('slab', []) if P(s['footprintITM'], s.get('holesITM')).contains(ce)), None)
                top = max(top, s['bottomRel'] if s and abs(b['topRel'] - s['topRel']) < 0.01 else b['topRel'])
            up = next((u for u in ({'ground': fl['first'], 'first': fl['roof']}.get(f) or {}).get('columns', []) if u['id'] == c['id']), None)
            if up and up['bottomRel'] < top: top = max(c['topRel'], up['bottomRel'])
            if top > c['topRel'] + 0.001: tops[e.key] = top; e.parts = [(g, b, top) for g, b, _ in e.parts]; e.t = top
    return tops


def runs_past(m, s):
    """does beam m continue on both sides of beam s"""
    x = m.g.intersection(s.g)
    if x.is_empty: return False
    (E1, N1), (E2, N2) = m.axis; L = math.hypot(E2 - E1, N2 - N1); u = ((E2 - E1) / L, (N2 - N1) / L)
    t = [(p[0] - E1) * u[0] + (p[1] - N1) * u[1] for q in polys(x) or [x.envelope] for p in q.exterior.coords]
    return min(t) > 0.05 and max(t) < L - 0.05


HOUSE = {'basement': 0, 'house': 1, 'early': 0.5, 'yard': 2, 'outdoor': 3}   # order of casting (tags.json sequence)
def owner(a, b):
    """(owner, rule) of the space two elements share; None = not cut (reported)"""
    k = {a.kind, b.kind}; pick = lambda kind: a if a.kind == kind else b; first = a if a.order < b.order else b
    if 'lean' in k: return (first if a.kind == b.kind else b if a.kind == 'lean' else a), 'lean'
    if 'niche' in k: return pick('niche'), 'niche'
    if 'pile' in k and k & {'beam', 'footing', 'pool'}: return (a if b.kind == 'pile' else b), 'pile'   # K-400 pile head detail: only the bars go up into the beam
    if 'pool' in k: return pick('pool'), 'pool'   # cast with the basement, before the outdoor beams and slabs that reach it
    if 'pile' in k: return pick('pile'), 'pile'
    if k == {'cap', 'beam'}: return pick('beam'), 'cap'
    if a.kind == b.kind and a.kind in ('beam', 'cbeam'):
        if a.kind == 'beam' and HOUSE[a.step] != HOUSE[b.step]: return (a if HOUSE[a.step] < HOUSE[b.step] else b), 'beam-order'
        pa, pb = runs_past(a, b), runs_past(b, a)
        if pa != pb: return (a if pa else b), 'beam-main'
        L = lambda e: LineString(e.axis).length
        return max((a, b), key=lambda e: (e.depth, e.width, round(L(e), 3), -e.order)), 'beam-cross' if pa else 'beam-corner'
    if 'pillar' in k: return (a if b.kind == 'pillar' else b) if k & {'footing', 'pwall'} else pick('pillar'), 'pillar'
    if k & {'footing', 'pwall'} and 'beam' in k: return pick('beam'), 'yard'   # cast in one pour: the deeper beam is whole, the footing joins its sides (Avihai 23.12.2026: a beam never wraps a footing)
    if k & {'footing', 'pwall'} and 'slab' in k:
        y = a if a.kind in ('footing', 'pwall') else b; o = b if y is a else a
        return (y if HOUSE[y.step] < HOUSE[o.step] else o), 'yard'
    if k in ({'beam', 'column'}, {'cbeam', 'column'}):
        c, m = pick('column'), b if a.kind == 'column' else a
        if m.kind == 'cbeam': return c, 'node'
        return (c, 'node') if c.b <= m.b + 0.005 else (m, 'on-beam')
    if k & {'beam', 'cbeam'} and 'wall' in k:
        w = pick('wall'); m = b if a is w else a
        return m, 'on-beam' if w.b > m.b + 0.005 else 'under-beam'
    if a.kind == b.kind and a.kind in ('wall', 'pwall', 'footing'): return max((a, b), key=lambda e: (e.t, e.g.area)), 'corner'
    if 'slab' in k and k & {'column', 'wall'}: return (b if a.kind == 'slab' else a), 'slab'   # the slab is cast around the column / wall that runs through it
    return None, 'open'


def band(parts, z0, z1, by):
    """what is left of the parts in one height band"""
    g = unary_union([p[0] for p in parts if p[1] < z1 - 1e-6 and p[2] > z0 + 1e-6])
    cut = [q[0] for c in by for q in c.parts if q[1] < z1 - 1e-6 and q[2] > z0 + 1e-6 and min(q[2], z1) - max(q[1], z0) > 1e-6]
    if not cut: return g, False
    r = g.difference(unary_union(cut))
    return r.buffer(-SLIVER, join_style=2).buffer(SLIVER, join_style=2).intersection(g), True


def tidy(g):
    """close the hatch seams, drop corner patches of the extraction (not steps in the wall)"""
    g = g.buffer(SEAM, join_style=2).buffer(-SEAM - NUB, join_style=2).buffer(NUB, join_style=2); out = []
    for q in polys(g):
        def ring(c):   # drop the vertices whose triangle with the neighbours is a few cm2 (Visvalingam)
            p = list(c.coords)[:-1]
            while len(p) > 4:
                a, k = min((Polygon([p[i - 1], p[i], p[(i + 1) % len(p)]]).area, i) for i in range(len(p)))
                if a > 0.001: break
                p.pop(k)
            return p
        out.append(Polygon(ring(q.exterior), [ring(h) for h in q.interiors if Polygon(h).area > 0.01]).buffer(0))
    return unary_union(out)


def one_body(parts):
    """one outline for concrete cast together: no seam between the parts – only real corners, openings and steps. The faces come
    from the outline of the whole body, so the levels lie on the same lines"""
    zs = []
    for z in sorted(z for p in parts for z in p[1:]):
        if not zs or z - zs[-1] > MIN_H: zs.append(z)
    raw = [(unary_union([p[0] for p in parts if p[1] < z1 - MIN_H and p[2] > z0 + MIN_H]), z0, z1) for z0, z1 in zip(zs, zs[1:])]
    U = tidy(unary_union([r[0] for r in raw])); lv = []
    for r, z0, z1 in raw:
        void = unary_union([q for q in polys(U.difference(r.buffer(SEAM, join_style=2)).buffer(-NUB, join_style=2).buffer(NUB + SEAM, join_style=2))])
        g = U.difference(void) if not void.is_empty else U
        if g.is_empty: continue
        if lv and lv[-1][0].symmetric_difference(g).area < 0.002: lv[-1][2] = z1
        else: lv.append([g, z0, z1])
    r4 = lambda c: [[round(x, 4), round(y, 4)] for x, y in c][:-1]
    pcs = [dict(ringITM=r4(q.exterior.coords), holesITM=[r4(h.coords) for h in q.interiors], bottomRel=round(z0, 4), topRel=round(z1, 4)) for g, z0, z1 in lv for q in polys(g)]
    lines = []   # horizontal edges only where the section really changes
    for z, a, b in [(lv[0][1], None, lv[0][0])] + [(y[1], x[0], y[0]) for x, y in zip(lv, lv[1:])] + [(lv[-1][2], lv[-1][0], None)]:
        d = b if a is None else a if b is None else a.symmetric_difference(b).buffer(-SEAM, join_style=2).buffer(SEAM, join_style=2)
        lines += [[round(z, 4), r4(c.coords)] for q in polys(d) for c in [q.exterior, *q.interiors]]
    return dict(pieces=pcs, lines=lines), sum(g.area * (z1 - z0) for g, z0, z1 in lv)


def cast_together(fl, by, left):
    """bodies = what the sheet draws as one continuous concrete in one pour (Avihai 23.12.2026): walls of one floor that touch
    along a real contact; the mamad walls; the roof parapets (one ring – K-41 3D, K-42). A wall cancelled / held by an owner change stays apart"""
    out = {}
    for f, F in fl.items():
        W = [w for w in F['walls'] if not w.get('cancelledBy')]; p = {w['id']: w['id'] for w in W}
        def root(i):
            while p[i] != i: i = p[i]
            return i
        for i, a in enumerate(W):
            for b in W[i + 1:]:
                if bool(a.get('mamad')) != bool(b.get('mamad')) or min(a['topRel'], b['topRel']) - max(a['bottomRel'], b['bottomRel']) < 0.1: continue
                if by[f"{f}:{a['id']}"].g.buffer(NUB).intersection(by[f"{f}:{b['id']}"].g.buffer(NUB)).area > 0.1 * 2 * NUB or a.get('mamad'): p[root(b['id'])] = root(a['id'])
        G = {}
        for w in W: G.setdefault(root(w['id']), []).append(w)
        for ws in G.values():
            if len(ws) < 2: continue
            parts = [x for w in ws for x in left.get(f"{f}:{w['id']}") or by[f"{f}:{w['id']}"].parts]
            if f == 'roof': parts += [(P(q['ringITM'], q['holesITM']), q['bottomRel'], q['topRel']) for r in J('data/structure/slab-display.json')['ring'].values() for q in r if q['el'] and any(P(q['ringITM']).intersection(by[f"{f}:{w['id']}"].g).area > 0.003 for w in ws)]   # the ring hangs to the slab underside over the walls too
            shape, vol = one_body(parts); raw = sum(g.area * (t - b) for g, b, t in parts); kind = 'mamad' if ws[0].get('mamad') else 'parapet' if f == 'roof' else 'walls'
            ids = [w['id'] for w in sorted(ws, key=lambda w: -w['area_m2'])]; out[f'{f}:{ids[0]}'] = dict(shape, kind=kind, walls=ids)
            print(f'one pour {f}: {kind} {ids}: {raw:.3f} -> {vol:.3f} m3, {len(polys(unary_union([P(q["ringITM"], q["holesITM"]) for q in shape["pieces"]]).buffer(0.001)))} in plan')
            if abs(vol - raw) > 0.02 * raw + 0.01: print('  !! volume')
    return out


CRUMB, CRUMB_W = 0.06, 0.12   # m2, m: a leftover of lean concrete / void former smaller than this is not laid on site (Avihai 23.12.2026)
NUB = 0.03     # corner patches of the extraction, narrower than 2 x this, are not steps in the wall
SEAM = 0.012   # the hatch pieces of one wall on K-21 are up to ~1 cm apart in line
def main():
    E, fl = load(); D = J('data/config/display.json')['framing']; tops = column_tops(E, fl)
    pairs, cut, opened = [], {}, []
    for i, a in enumerate(E):
        for b in E[i + 1:]:
            if a.key == b.key or a.variant and b.variant or a.t <= b.b or b.t <= a.b or not a.g.intersects(b.g): continue
            if (a.variant or b.variant) and {a.kind, b.kind} == {'wall'}: continue
            if a.kind == b.kind == 'pool': continue
            v = sum(x[0].intersection(y[0]).area * (min(x[2], y[2]) - max(x[1], y[1])) for x in a.parts for y in b.parts if min(x[2], y[2]) - max(x[1], y[1]) > MIN_H and x[0].intersection(y[0]).area > MIN_A)
            if v < 0.001: continue
            o, rule = owner(a, b)
            pairs.append(dict(a=a.key, b=b.key, owner=o and o.key, rule=rule, volume_m3=round(v, 4), height_m=round(min(a.t, b.t) - max(a.b, b.b), 3)))
            if o is None: opened.append(pairs[-1]); continue
            cut.setdefault((b if o is a else a).key, []).append(o)
    out, by = {}, {e.key: e for e in E}; r4 = lambda c: [[round(x, 4), round(y, 4)] for x, y in c][:-1]
    ring = lambda q: dict(ringITM=r4(q.exterior.coords), holesITM=[r4(h.coords) for h in q.interiors])
    left = {}
    for key, cs in cut.items():
        e = by[key]; grow = {'beam': D['beamInflate_m'], 'cbeam': D['beamInflate_m'], 'column': D['columnInflate_m']}.get(e.kind, 0)
        groups = [[p] for p in e.parts] if e.kind == 'wall' else [e.parts]     # a wall keeps its pieces (sill / lintel) apart
        pcs, lines, left[key] = [], [], []
        for parts in groups:
            b, t = min(p[1] for p in parts), max(p[2] for p in parts)
            near = [c for c in cs if c.g.intersects(unary_union([p[0] for p in parts]))]
            zs = sorted({round(z, 4) for z in [b, t] + [z for q in parts for z in q[1:] if b + MIN_H < z < t - MIN_H] + [z for c in near for q in c.parts for z in q[1:] if b + MIN_H < z < t - MIN_H]}); lv = []
            for z0, z1 in zip(zs, zs[1:]):
                g = band(parts, z0, z1, near)[0]
                g = unary_union([q.simplify(0.0015) for q in polys(g)])
                if lv and lv[-1][0].symmetric_difference(g).area < 0.0005: lv[-1][2] = z1
                else: lv.append([g, z0, z1])
            if e.kind == 'lean': lv = [[unary_union([q for q in polys(g) if q.area > CRUMB and not q.buffer(-CRUMB_W / 2).is_empty]), z0, z1] for g, z0, z1 in lv]   # no crumbs of lean concrete / void former between two beams
            if e.kind == 'pile':   # trimmed as a whole under the beam it carries; a beam that only grazes it cuts its side (pile 7)
                stop = min([c.b for c in near if c.g.intersection(e.g).area > BEARS * e.g.area], default=t); lv = [x for x in lv if x[1] < stop - 1e-6]
            left[key] += [tuple(x) for x in lv if not x[0].is_empty]
            G = [(g.buffer(grow, join_style=2) if grow else g, z0 - (grow if z0 == b else 0), z1 + (grow if z1 == t else 0)) for g, z0, z1 in lv]
            for k, (g, z0, z1) in enumerate(G):
                pcs += [dict(ring(q), bottomRel=round(z0, 4), topRel=round(z1, 4)) for q in polys(g)]
                lines += [[round(z0, 4), r4(c.coords)] for q in polys(g if k == 0 else g.symmetric_difference(G[k - 1][0])) for c in [q.exterior, *q.interiors]]
            lines += [[round(G[-1][2], 4), r4(c.coords)] for q in polys(G[-1][0]) for c in [q.exterior, *q.interiors]]
        out[key] = dict(pieces=pcs, lines=lines)
    bodies = cast_together(fl, by, left)
    # basement: the short walls that grow out of the main wall are cast with it – as in the plans and with the owner change (its pieces)
    V = {e.key.split('·')[0] for e in E if e.key.startswith('basement:') and '·' in e.key}
    stubs = [e for e in E if e.key.startswith('basement:BW') and '·' not in e.key and e.key not in V]
    versions = [e for e in E if e.key in V], [e for e in E if e.key.startswith('basement:') and '·' in e.key]
    contact = lambda e, s: e.g.buffer(NUB).intersection(s.g.buffer(NUB)).area
    stubs = [s for s in stubs if all(max(contact(e, s) for e in v) > 0.1 * 2 * NUB for v in versions)]   # BW2 stands apart once OC-1 opens the wall beside it
    for version in versions:
        host = {}
        for s in stubs:
            host.setdefault(max(version, key=lambda e: contact(e, s)).key, []).append(s)
        for k, ss in host.items():
            parts = [x for e in [by[k], *ss] for x in left.get(e.key) or e.parts]; shape, vol = one_body(parts); raw = sum(g.area * (t - b) for g, b, t in parts)
            bodies[k] = dict(shape, kind='basement', with_=[s.key.split(':')[1] for s in ss]); print(f'one pour basement: {k} + {bodies[k]["with_"]}: {raw:.3f} -> {vol:.3f} m3')
            if abs(vol - raw) > 0.02 * raw + 0.01: print('  !! volume')
    # the strip behind the pool (OC-8) is the same slab as the terrace GS2: same top and thickness, one pour (Avihai 23.12.2026)
    for ch, G in J('data/changes/owner-changes-geometry.json')['changes'].items():
        x = G.get('slab') or {}
        if not x.get('applied') or not x.get('partOf'): continue
        S = next(q for q in fl['ground']['slab'] if q['id'] == x['partOf']); e = by[f"ground:{S['id']}"]
        assert abs(S['topRel'] - x['topRel']) < 0.001 and abs(S['thickness_m'] - x['thickness_m']) < 0.001, 'not one slab'
        parts = [y for y in left.get(e.key) or e.parts] + [(P(x['ringITM']), S['bottomRel'], S['topRel'])]
        shape, vol = one_body(parts); bodies[e.key] = dict(shape, kind='slab', change=ch)
        print(f"one slab {S['id']} + {ch}: {sum(g.area for g, *_ in parts):.3f} -> {vol / S['thickness_m']:.3f} m2, pieces {len(shape['pieces'])}")
    pool = pool_parts()
    for k, parts in [('pool:walls', pool['walls'])] + [(f'pool:pit:{v}', x) for v, x in pool['pits'].items()]:
        shape, vol = one_body(parts); raw = sum(g.area * (t - b) for g, b, t in parts); bodies[k] = dict(shape, kind='pool'); print(f'one pour {k}: {raw:.3f} -> {vol:.3f} m3')
        if abs(vol - raw) > 0.02 * raw + 0.01: print('  !! volume')
    bodies['pool:slabs'] = dict(pieces=[dict(ringITM=r4(q.exterior.coords), holesITM=[], bottomRel=b, topRel=t) for g, b, t in pool['slabs'] for q in polys(g)], lines=[], kind='pool')
    # proof: what is still shared after the cut
    rest = []
    for p in pairs:
        if not p['owner']: continue
        a, b = (left.get(k) or by[k].parts for k in (p['a'], p['b']))
        v = sum(x[0].intersection(y[0]).area * max(0, min(x[2], y[2]) - max(x[1], y[1])) for x in a for y in b)
        if v > 0.0015: rest.append(dict(p, left_m3=round(v, 4)))
    # not settled by the sheets: a pile head far above the underside of what sits on it, a house beam and a perimeter footing in one level
    ask = [dict(kind='pile-head', pile=p['a'], element=p['b'], height_m=p['height_m']) for p in pairs if p['rule'] == 'pile' and p['height_m'] > 0.1 and by[p['b']].kind != 'lean'] \
        + [dict(kind='footing', a=p['a'], b=p['b'], height_m=p['height_m'], volume_m3=p['volume_m3']) for p in pairs if p['rule'] == 'yard' and 'per:PF' in p['a'] + p['b']] \
        + [dict(kind='wall-beam', a=p['a'], b=p['b'], height_m=p['height_m']) for p in pairs if p['rule'] == 'under-beam' and 'basement:BW' in p['a'] + p['b'] and '·' not in p['a'] + p['b'] and by[p['a'] if p['a'].startswith('found') else p['b']].step != 'basement']
    fitted, done, clash, more, checked = joint_fit.fit(J, P, [(e.key, e.kind, left.get(e.key) or e.parts) for e in E if e.kind not in ('lean', 'niche', 'pool') and not e.variant])
    rest += more; print('stairs / mamad / blocks: pairs', checked, 'fitted', len(done), 'clashes in the drawings', [(c['a'], c['b']) for c in clash])
    n = {}
    for p in pairs: n.setdefault(p['rule'], [0, 0.0]); n[p['rule']][0] += 1; n[p['rule']][1] = round(n[p['rule']][1] + p['volume_m3'], 3)
    print('pairs', len(pairs), 'elements cut', len(out), 'pieces', sum(len(x['pieces']) for x in out.values())); print(n); print('still shared:', rest); print('open:', opened); print('ask:', len(ask))
    res = {'_doc': 'Display outlines at the joints (who stops at whom) – generated by tools/derive_joints.py, do not edit. Sizes, axes and quantities stay in the floor / framing files.',
           'source': 'derived from data/structure (K-11, K-21, K-31, K-41, K-400) by the order of construction in data/config/tags.json', 'columnTops': tops, 'elements': out, 'bodies': bodies, 'fit': fitted}
    if '--check' in sys.argv:   # npm test: nothing shared is left, and the saved file has the elements this data gives
        old = J('data/structure/joint-display.json'); stale = sorted(k for k in set(old['elements']) | set(out) if len((old['elements'].get(k) or {}).get('pieces', [])) != len((out.get(k) or {}).get('pieces', [])))
        if old.get('fit') != json.loads(json.dumps(fitted)): stale.append('fit')
        if old.get('bodies') != json.loads(json.dumps(bodies)): stale.append('bodies')
        # every outline must be a clean polygon: one that crosses or touches itself is drawn as triangles over the opening (model 43, the cover pit and the machine-room roof)
        rf = J('data/finishes/exterior/hatches.json')['roof']['pieces']
        broken = [k for S in (out, bodies, {'machine-room roof': dict(pieces=rf)}) for k, v in S.items() for q in v['pieces'] if not Polygon(q['ringITM'], q.get('holesITM') or []).is_valid]
        if broken: print('outline crosses itself:', sorted(set(broken)))
        if stale: print('joint-display.json is out of date – run tools/derive_joints.py:', stale)
        sys.exit(1 if rest or opened or stale or broken else 0)
    json.dump(res, open(os.path.join(ROOT, 'data/structure/joint-display.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'_doc': 'tools/derive_joints.py', 'byRule': n, 'stillShared': rest + opened, 'toAsk': ask, 'fitted': done, 'drawingClashes': clash, 'pairs': pairs}, open(os.path.join(ROOT, 'docs/verification/joints.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
