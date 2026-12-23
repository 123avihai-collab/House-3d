#!/usr/bin/env python3
"""Load path of the skeleton: what every element stands on, sheet data only -> docs/verification/load-path.json (+ printed).

Reasonableness only – it does not replace the structural engineer.
  beams   – points along the axis that sit on a pile / wall / column, or meet another beam at the same level; spans, free ends
  walls   – share of the footprint over a wall / column / pile, over a beam, over a slab only, over nothing
  piles   – rules of the soil report (sections 6.4–6.10, 7.6): capacity, spacing, tip step, spacing under the plot walls
  loads   – tributary areas x the loads written on the sheets, static moment of each beam against its drawn bars
Run: python3 tools/load_path.py
"""
import json, math, os
import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from scipy.spatial import Delaunay
from scipy.interpolate import LinearNDInterpolator

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
P = J('data/config/load-path.json')
T, L = P['tolerances_m'], P['loads']
r2 = lambda v: round(float(v), 2)
SUP = ('pile', 'cap', 'wall', 'column', 'pool')


def poly(ring, holes=None): return Polygon(ring, holes or []).buffer(0)


def elements():
    F, G, A, R, PM, PO = (J(f'data/structure/{n}.json') for n in ('framing', 'floor-ground', 'floor-first', 'floor-roof', 'perimeter', 'pool'))
    o = []
    def add(kind, i, g, z0, z1, floor, **k): o.append({'kind': kind, 'id': i, 'g': g, 'z0': z0, 'z1': z1, 'floor': floor, **k})
    for q in J('data/structure/piles.json')['piles']: add('pile', 'כלונס ' + q['id'], Point(q['E'], q['N']).buffer(q['diameter_m'] / 2), q['tipRel'], q['headRel'], 'piles')
    for c in F['pileCaps']: add('cap', c['id'], poly(c['ringITM']), c['bottomRel'], c['topRel'], 'piles')
    wp = lambda w: unary_union([poly(p['ringITM'], p['holesITM']) for p in w['partsITM']]) if w.get('partsITM') else poly(w['footprintITM'], w.get('holesITM'))
    for w in F['basementWalls']: add('wall', w['id'], wp(w), w['bottomRel'], w['topRel'], 'K-11')
    for w in G.get('basementWallCaps', []): add('wall', w['wall'] + ' (המשך)', wp(w), w['bottomRel'] - .3, w['topRel'], 'K-11', cap=True)
    for s in F['slabs']: add('slab', s['id'], poly(s['outlineITM'], s['holesITM']), s['top'] - s['thickness_m'], s['top'], 'K-11')
    bm = lambda b, fl: b.get('axisITM') and add('beam', b['id'], LineString(b['axisITM']).buffer(b['width_m'] / 2, cap_style=2), b['topRel'] - b['depth_m'], b['topRel'], fl, axis=b['axisITM'], w=b['width_m'], h=b['depth_m'])
    for b in F['groundBeams']: bm(b, b['sheet'])
    for D, fl, ceil in ((G, 'K-21', 'K-31'), (A, 'K-31', 'K-41'), (R, 'K-41', 'K-41')):
        for s in D.get('slab') or []: add('slab', s['id'], poly(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel'], fl, zone=s.get('zone'))
        for w in D['walls']: add('wall', w['id'], wp(w), w['bottomRel'], w['topRel'], fl, tag=w.get('tag'))
        for c in D['columns'] or []: add('column', c['id'], poly(c['footprintITM']), c['bottomRel'], c['topRel'], fl)
        for s in D['ceiling'].get('slab') or []: add('slab', s['id'], poly(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel'], ceil)
        for b in D['ceiling'].get('beams') or []: bm(b, ceil)
    for w in PM['footings']: add('footing', w['id'], poly(w['ringITM'], w.get('holesITM')), w['bottomRel'], w['topRel'], 'K-400')
    for w in PM['walls']: add('plotWall', w['id'], poly(w['ringITM'], w.get('holesITM')), w['bottomRel'], w['topRel'], 'K-400')
    H0 = J('data/site/origin.json').get('H0', 280.5); H0 = H0 if isinstance(H0, (int, float)) else H0.get('value', 280.5)
    for k, bot in (('pool', PO['pool']['wallBottom']), ('tank', PO['tank']['wallBottom'])):
        W = PO[k]['wallsITM']; W = W if isinstance(W[0][0], list) and isinstance(W[0][0][0], (int, float)) else W
        add('pool', {'pool': 'קיר הבריכה', 'tank': 'קיר חדר המכונות'}[k], poly(PO[k]['outerITM']), bot - H0, (PO['pool']['deckSlabTop'] if k == 'pool' else PO['tank']['top']) - H0, 'K-21')
    for i, e in enumerate(o): e['key'] = i; e['name'] = e['id'] + ('' if e['kind'] != 'column' else f" {e['floor']}")
    return o


def bears(s, z):
    """s carries something whose underside is at z: it starts lower and reaches it, or is cast at the same level and rises past it (beam framed into a wall)"""
    return (s['z0'] < z - .02 and s['z1'] >= z - T['bearing']) or (abs(s['z0'] - z) <= .05 and s['z1'] >= z + .2)


def beam_supports(b, E):
    """supports as intervals along the axis: the part of the beam (lengthened a little at both ends) that lies on / touches each one"""
    a, c = np.array(b['axis'][0]), np.array(b['axis'][-1]); L_ = float(np.linalg.norm(c - a)); u = (c - a) / L_; out = []
    ext = LineString([tuple(a - u * T['end']), tuple(c + u * T['end'])]).buffer(b['w'] / 2, cap_style=2)
    for s in E:
        if s is b or s['kind'] not in SUP + ('footing', 'beam', 'plotWall') or not s['g'].buffer(.03).intersects(ext): continue
        if s['kind'] == 'beam':
            if not (s['z0'] < b['z1'] - .1 and s['z1'] > b['z0'] + .1): continue
        elif not bears(s, b['z0']): continue
        q = s['g'].buffer(.03).intersection(ext)
        for g in getattr(q, 'geoms', [q]):
            if g.area < .002: continue
            t = [float(np.dot(np.array(p) - a, u)) for p in g.exterior.coords]
            out.append({'by': s['name'], 'kind': s['kind'], 'key': s['key'], 'from': r2(min(max(0, min(t)), L_)), 'to': r2(max(0, min(L_, max(t))))})
    return sorted(out, key=lambda x: x['from']), L_


def beams(E):
    """order of trust: 1 – two separate supports that reach the ground; 2 – one support only: the beam works as a cantilever
    (or hangs on another beam). A beam may lean only on beams placed before it."""
    B = [e for e in E if e['kind'] == 'beam']; S = {}; order = {}; cls = {}
    for b in B: S[b['key']], b['L'] = beam_supports(b, E)
    avail = lambda b: [s for s in S[b['key']] if s['kind'] != 'beam' or s['key'] in order]
    def two(b): v = avail(b); return bool(v) and max(s['to'] for s in v) - min(s['from'] for s in v) >= min(.6 * b['L'], T['couple'])
    use = {}; n = 0
    while True:
        rest = [b for b in B if b['key'] not in order]; n += 1
        new = [(b, 'נשענת') for b in rest if two(b)] or [(b, 'זיז') for b in rest if any(s['kind'] != 'beam' for s in avail(b))][:1] or [(b, 'זיז מקורה') for b in rest if avail(b)][:1]
        if not new: break
        for b, c in new: use[b['key']] = avail(b); cls[b['key']] = c
        for b, c in new: order[b['key']] = n
    rows = []
    for b in B:
        v = use.get(b['key'], []); m = []
        for s in v:
            if m and s['from'] <= m[-1][1] + .05: m[-1][1] = max(m[-1][1], s['to']); m[-1][2].append(s['by'])
            else: m.append([s['from'], s['to'], [s['by']]])
        rows.append({'id': b['id'], 'sheet': b['floor'], 'size': f"{b['w'] * 100:.0f}/{b['h'] * 100:.0f}", 'length_m': r2(b['L']), 'class': cls.get(b['key'], 'באוויר'), 'order': order.get(b['key']),
                     'supports': [{'from': r2(x), 'to': r2(y), 'by': list(dict.fromkeys(k))} for x, y, k in m], 'spans_m': [r2(m[i + 1][0] - m[i][1]) for i in range(len(m) - 1)],
                     'freeStart_m': r2(m[0][0]) if m else None, 'freeEnd_m': r2(b['L'] - m[-1][1]) if m else None,
                     'meets': [s['by'] for s in S[b['key']] if s['kind'] == 'beam' and s not in v], 'key': b['key']})
    return rows


def verticals(E):
    rows = []
    for w in E:
        if w['kind'] not in ('wall', 'column', 'cap', 'footing', 'pool') or w.get('cap'): continue
        U = {'strong': [], 'beam': [], 'slab': []}; names = {}
        for s in E:
            if s is w or s['kind'] in ('plotWall',) or s['z0'] >= w['z0'] - (.05 if s['kind'] != 'beam' or w['kind'] != 'column' else -.02): continue
            thick = T['slab'] if s['kind'] in SUP + ('beam',) else 0
            if s['z1'] < w['z0'] - thick - T['bearing'] or not s['g'].intersects(w['g']): continue
            k = 'strong' if s['kind'] in SUP + ('footing',) else s['kind']
            if k not in U: continue
            a = s['g'].intersection(w['g']).area
            if a > .003: U[k].append(s['g']); names.setdefault(k, []).append(s['name'])
        A = w['g'].area; st = unary_union(U['strong']).intersection(w['g']); be = unary_union(U['beam']).intersection(w['g']).difference(st) if U['beam'] else Polygon()
        sl = unary_union(U['slab']).intersection(w['g']).difference(st).difference(be) if U['slab'] else Polygon()
        rest = w['g'].difference(unary_union([st, be])) if not st.is_empty or not be.is_empty else w['g']
        far = 0
        if w['kind'] in ('wall', 'column') and w['floor'] != 'K-11':
            base = unary_union([st, be]); far = max((Point(p).distance(base) for q in getattr(w['g'], 'geoms', [w['g']]) for p in q.exterior.coords), default=0) if not base.is_empty else None
        rows.append({'kind': w['kind'], 'id': w['id'], 'floor': w['floor'], 'tag': w.get('tag'), 'bottom': w['z0'], 'area_m2': r2(A), 'onWall_pct': round(100 * st.area / A), 'onBeam_pct': round(100 * be.area / A), 'onSlabOnly_pct': round(100 * sl.area / A),
                     'onNothing_pct': round(100 * (A - st.area - be.area - sl.area) / A), 'farthestFromSupport_m': None if far is None else r2(far), 'on': names})
    return rows


def pile_rows():
    D = J('data/structure/piles.json')['piles']; q = {p['id']: p for p in D}; S = P['soilReport']; o = {'capacity': [], 'spacing': [], 'tipStep': [], 'plotWallSpacing': [], 'fill': []}
    dist = lambda a, b: math.dist((a['E'], a['N']), (b['E'], b['N']))
    for p in D:
        lim = S['capacity_t'][f"{p['diameter_m'] * 100:.0f}/{p['length_m']:.0f}"]
        if p['designLoad_t'] > lim: o['capacity'].append({'id': p['id'], 'N_t': p['designLoad_t'], 'allowed_t': lim})
    tri = Delaunay([(p['E'], p['N']) for p in D]); nb = {tuple(sorted((t[i], t[j]))) for t in tri.simplices for i in range(3) for j in range(i)}
    for i, j in sorted(nb):
        a, b = D[i], D[j]; d = dist(a, b); need = S['spacing_d'] * max(a['diameter_m'], b['diameter_m'])
        if d < need - .01: o['spacing'].append({'ids': [a['id'], b['id']], 'axis_m': r2(d), 'needed_m': r2(need), 'net_m': r2(d - (a['diameter_m'] + b['diameter_m']) / 2), 'N_t': [a['designLoad_t'], b['designLoad_t']]})
        dz = abs(a['tipRel'] - b['tipRel'])
        if dz > d * S['tipStep_VperH'] + .05: o['tipStep'].append({'ids': [a['id'], b['id']], 'axis_m': r2(d), 'step_m': r2(dz), 'allowed_m': r2(d * S['tipStep_VperH'])})
    for run in P['plotWallPiles']:
        for a, b in zip(run, run[1:]):
            d = dist(q[a], q[b]); o['plotWallSpacing'].append({'ids': [a, b], 'axis_m': r2(d), 'max_m': S['plotWallSpacing_m'], 'ok': d <= S['plotWallSpacing_m'] + .01})
    g = J('data/site/survey-existing.json')['survey2025']['points']; f = LinearNDInterpolator([(v['E'], v['N']) for v in g], [v['z'] for v in g])
    for p in D:
        z = float(f(p['E'], p['N'])) - 280.5
        if z < p['headRel'] - .1: o['fill'].append({'id': p['id'], 'existing': r2(z), 'head': p['headRel'], 'fill_m': r2(p['headRel'] - z)})
    return o


def tributary(E, rows):
    """45-degree rule: every point of a slab goes to its nearest supporting line (wall, column, beam)"""
    REB = {b['id']: b for b in J('data/structure/rebar.json')['beams']}; held = {r['key']: r for r in rows}; load = {}; panels = []
    for s in E:
        if s['kind'] != 'slab': continue
        sup = [e for e in E if e['g'].intersects(s['g'].buffer(.05)) and ((e['kind'] in SUP and e['z0'] < s['z0'] - .05 and e['z1'] >= s['z0'] - T['bearing'])
               or (e['kind'] == 'beam' and e['z0'] <= s['z0'] + .05 and e['z1'] >= s['z0'] + .05 and held[e['key']]['order']))]
        if not sup: panels.append({'slab': s['id'], 'maxClear_m': None}); continue
        x0, y0, x1, y1 = s['g'].bounds; h = .1; X, Y = np.meshgrid(np.arange(x0, x1, h), np.arange(y0, y1, h)); m = contains_xy(s['g'], X, Y); q = np.c_[X[m], Y[m]]
        from shapely import distance, points
        D = np.array([distance(points(q), e['g']) for e in sup]); k = D.argmin(0); d = D.min(0); t = s['z1'] - s['z0']
        live = L['balcony'] if s.get('zone') in P['balconyZones'] or s['id'] in P['balconyZones'] else L['live']
        w = t * L['concrete'] + L['dead'] + live; wu = P['factors']['G'] * (t * L['concrete'] + L['dead']) + P['factors']['Q'] * live
        for i, e in enumerate(sup):
            v = load.setdefault(e['key'], {'area': 0, 'w': 0, 'wu': 0}); a = (k == i).sum() * h * h; v['area'] += a; v['w'] += a * w; v['wu'] += a * wu
        j = d.argmax(); panels.append({'slab': s['id'], 'thickness_cm': round(t * 100), 'maxDistToSupport_m': r2(d.max()), 'at': [r2(v) for v in q[j]], 'area_m2': r2(m.sum() * h * h)})
    out = []
    for r in rows:
        b = next(e for e in E if e['key'] == r['key']); v = load.get(r['key'], {'area': 0, 'w': 0, 'wu': 0}); Ln = r['length_m']
        above = [(e, e['g'].intersection(b['g']).area) for e in E if e['kind'] in ('wall', 'column') and e['z0'] > b['z0'] + .1 and b['z1'] >= e['z0'] - T['slab'] - .05 and e['g'].intersection(b['g']).area > .01]
        above = [(e, a) for e, a in above if a > .25 * e['g'].area]
        conc = sum(a * (e['z1'] - max(e['z0'], b['z1'])) for e, a in above) * L['concrete']
        q = (P['factors']['G'] * (b['w'] * b['h'] * L['concrete'] + conc / Ln) + v['wu'] / Ln) / 1000
        rb = REB.get(r['id']); cap = None
        if rb and rb.get('bars'):
            d = b['h'] - .05
            As = lambda pos: max((sum(x['count'] * math.pi * x['dia_mm'] ** 2 / 400 for x in rb['bars'] if x['position'] == pos and x['length_cm'] == l) for l in {x['length_cm'] for x in rb['bars'] if x['position'] == pos}), default=0)
            Mr = lambda a: a * P['fyd_t_cm2'] * (d - a * P['fyd_t_cm2'] / (2 * b['w'] * 100 * P['fcd_t_cm2']) / 100)
            cap = [r2(Mr(As('bottom'))), r2(Mr(As('top')))]
        sp = max(r['spans_m'], default=0); ca = max(r['freeStart_m'] or 0, r['freeEnd_m'] or 0)
        o = {**{k: r[k] for k in ('id', 'sheet', 'size', 'length_m')}, 'maxSpan_m': sp, 'maxFree_m': ca, 'tributary_m2': r2(v['area']), 'carries': [e['id'] for e, _ in above], 'qu_t_m': r2(q), 'M_static_tm': r2(q * sp * sp / 8), 'M_free_tm': r2(q * ca * ca / 2), 'Mr_bottom_top_tm': cap}
        if cap: o['useSpan_pct'] = round(100 * o['M_static_tm'] / (cap[0] + cap[1])) if sum(cap) else None; o['useFree_pct'] = round(100 * o['M_free_tm'] / cap[1]) if cap[1] else None
        out.append(o)
    return out, panels


def wall_loads(E):
    """rough service load that reaches the ground-floor walls that stand on a slab only: nearest-support areas of the ceilings above + own weight"""
    out = []; S = [e for e in E if e['kind'] == 'slab']
    from shapely import distance, points
    area = {}
    for s in S:
        sup = [e for e in E if e['kind'] in ('wall', 'column') and e['z0'] < s['z0'] - .05 and e['z1'] >= s['z0'] - T['slab'] and e['g'].intersects(s['g'].buffer(.05))]
        if not sup: continue
        x0, y0, x1, y1 = s['g'].bounds; h = .1; X, Y = np.meshgrid(np.arange(x0, x1, h), np.arange(y0, y1, h)); m = contains_xy(s['g'], X, Y); q = np.c_[X[m], Y[m]]
        k = np.array([distance(points(q), e['g']) for e in sup]).argmin(0)
        for i, e in enumerate(sup): area.setdefault(e['key'], []).append((s['id'], float((k == i).sum() * h * h), (s['z1'] - s['z0']) * L['concrete'] + L['dead'] + L['live']))
    def down(w, seen=()):
        a = area.get(w['key'], []); v = w['g'].area * (w['z1'] - w['z0']) * L['concrete'] + sum(x * y for _, x, y in a); m2 = sum(x for _, x, _ in a)
        for u in E:
            if u['kind'] in ('wall', 'column') and u['key'] not in seen and w['z1'] - .1 <= u['z0'] <= w['z1'] + .6:
                f = u['g'].intersection(w['g']).area / u['g'].area
                if f > .2: x, y = down(u, seen + (w['key'],)); v += x; m2 += y
        return v, m2
    for e in E:
        if e['kind'] == 'wall' and e['id'] in P['onSlabWalls']: v, m2 = down(e); out.append({'id': e['id'], 'tag': e.get('tag'), 'service_t': r2(v / 1000), 'tributary_m2': r2(m2)})
    return out


def main():
    E = elements(); B = beams(E); V = verticals(E); PI = pile_rows(); M, PN = tributary(E, B); W = wall_loads(E)
    for r in B: r.pop('key')
    json.dump({'_doc': 'Generated by tools/load_path.py – do not edit by hand.', 'beams': B, 'verticals': V, 'piles': PI, 'beamMoments': M, 'wallsOnSlab': W, 'panels': PN}, open(os.path.join(ROOT, 'docs/verification/load-path.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('## beams', sum(r['class'] == 'נשענת' for r in B), '/', len(B), 'on two supports')
    for r in B:
        if r['class'] != 'נשענת' or max(r['freeStart_m'] or 0, r['freeEnd_m'] or 0) > .3: print('  ', r['sheet'], r['id'], r['size'], 'L', r['length_m'], r['class'], 'free', r['freeStart_m'], r['freeEnd_m'], 'spans', r['spans_m'], [(s['from'], s['to'], s['by']) for s in r['supports']], 'meets', r['meets'])
    print('## walls / columns with more than 15% on slab only or nothing')
    for r in V:
        if r['onSlabOnly_pct'] + r['onNothing_pct'] > 15 and r['kind'] in ('wall', 'column'): print('  ', {k: v for k, v in r.items() if k != 'area_m2'})
    for k, v in PI.items(): print('## piles', k, len(v)); [print('  ', x) for x in v if x.get('ok') is not True]
    print('## moments'); [print('  ', m) for m in sorted(M, key=lambda m: -max(m.get('useSpan_pct') or 0, m.get('useFree_pct') or 0))[:26]]
    print('## walls on slab'); [print('  ', w) for w in W]
    print('## panels'); [print('  ', p) for p in PN]


if __name__ == '__main__':
    main()
