#!/usr/bin/env python3
"""Concrete counted twice: every pair of cast elements whose volumes overlap, as the quantities count them.

Avihai 11.12.2026: "חדירות רצפה ... יוצר לי חיובים כפולים". Each element's volume is computed from its own sheet outline and
levels (slab = area x thickness, wall = footprint x height, column = footprint x height, beam = length x width x depth,
pile cap = ring x depth). Where two of them share space, that space is in both quantities. This lists the shared volume per pair
and per kind pair, and the totals before / after one ownership rule:
  slab  > column > wall > beam > pile cap   (the first owns the shared volume, the other is counted without it)
Ceiling beams in the model's stats already leave out the part inside their slab (beams_m3 = below the slab only), so those pairs
are reported but marked as already handled.
Output: docs/verification/quantity-overlaps.json
"""
import json, math, os, itertools
from shapely.geometry import Polygon, LineString

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
P = lambda r, h=None: Polygon(r, h or []).buffer(0)
RANK = {'slab': 0, 'column': 1, 'wall': 2, 'beam': 3, 'cap': 4, 'pile': 5}   # same order as the constructor dashboard (js/plans)
KIND_HE = {'slab': 'רצפות ותקרות', 'column': 'עמודים', 'beam': 'קורות', 'wall': 'קירות', 'cap': 'ראשי כלונסאות', 'pile': 'כלונסאות'}


def main():
    names = J('data/structure/our-names.json')['names']
    fl = {f: J(f'data/structure/floor-{f}.json') for f in ('ground', 'first', 'roof')}
    fr = J('data/structure/framing.json')
    E = []
    def add(id_, kind, g, b, t, ceilBeamOf=None, label=None):
        E.append(dict(id=id_, kind=kind, g=g, b=b, t=t, ceil=ceilBeamOf, label=label or (names.get(id_.split(':')[1]) or {}).get('name') or id_.split(':')[1]))
    for f, F in fl.items():
        for w in F['walls']: add(f'{f}:{w["id"]}', 'wall', P(w['footprintITM'], w.get('holesITM')), w['bottomRel'], w['topRel'], label=w.get('tag'))
        for c in F['columns']: add(f'{f}:{c["id"]}', 'column', P(c['footprintITM']), c['bottomRel'], c['topRel'], label=c['id'])
        for s in F.get('slab') or []: add(f'{f}:{s["id"]}', 'slab', P(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel'])
        C = F.get('ceiling') or {}
        for s in C.get('slab', []): add(f'{f}:{s["id"]}', 'slab', P(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel'])
        for b in C.get('beams', []):
            if b.get('axisITM'): add(f'{f}:{b["id"]}', 'beam', LineString(b['axisITM']).buffer(b['width_m'] / 2, cap_style=2), b['bottomRel'], b['topRel'], ceilBeamOf=f, label=b['id'] if b.get('numbered', True) else None)
    for b in fr['groundBeams']:
        if b.get('axisITM'): add(f'found:{b["id"]}', 'beam', LineString(b['axisITM']).buffer(b['width_m'] / 2, cap_style=2), b['bottomRel'], b['topRel'], label=b['id'])
    for w in fr['basementWalls']: add(f'basement:{w["id"]}', 'wall', P(w['footprintITM'], w.get('holesITM')), w['bottomRel'], w['topRel'], label=w['id'])
    for s in fr['slabs']: add(f'basement:{s["id"]}', 'slab', P(s['outlineITM'], s.get('holesITM')), s['top'] - s['thickness_m'], s['top'])
    from shapely.geometry import Point
    for c in J('data/plans/k400.json')['piles']:
        add(f'found:{c["id"]}', 'pile', Point(c['E'], c['N']).buffer(c['diameter_m'] / 2, 64), c['tipRel'], c['headRel'], label=c['id'])
    for c in fr['pileCaps']: add(f'found:{c["id"]}', 'cap', P(c['ringITM']), c['bottomRel'], c['topRel'], label=c['id'])

    total = {}
    for e in E:
        e['v'] = e['g'].area * (e['t'] - e['b']); total[e['kind']] = total.get(e['kind'], 0) + e['v']
    # Each element loses the space it shares with every element ranked above it, counted once: where three elements meet
    # (a beam end inside both a slab and a wall), that space is taken once, by the highest-ranked owner.
    # Same kind (beam/beam, slab/slab): the one listed first owns it.
    order = {id(e): i for i, e in enumerate(E)}
    above = lambda a, b: (RANK[a['kind']], order[id(a)]) < (RANK[b['kind']], order[id(b)])
    pairAcc, byKind, minus = {}, {}, {k: 0.0 for k in RANK}
    for e in E:
        hs = [h for h in E if h is not e and above(h, e) and min(h['t'], e['t']) - max(h['b'], e['b']) > 0.005 and h['g'].intersects(e['g'])]
        if not hs: continue
        hs.sort(key=lambda h: (RANK[h['kind']], order[id(h)]))
        zs = sorted({e['b'], e['t']} | {z for h in hs for z in (h['b'], h['t']) if e['b'] < z < e['t']})
        for z0, z1 in zip(zs, zs[1:]):
            rest = e['g']
            for h in hs:
                if h['b'] >= z1 - 1e-9 or h['t'] <= z0 + 1e-9: continue
                cut = rest.intersection(h['g'])
                if cut.area < 1e-6: continue
                rest = rest.difference(h['g'])
                k = (id(h), id(e)); pairAcc[k] = pairAcc.get(k, 0) + cut.area * (z1 - z0)
                pairAcc.setdefault(('a', k), 0); pairAcc[('a', k)] = max(pairAcc[('a', k)], cut.area)
                if rest.is_empty: break
    byId = {id(e): e for e in E}
    pairs = []
    for k, v in pairAcc.items():
        if k[0] == 'a' or v < 0.0005: continue
        owner, other = byId[k[0]], byId[k[1]]
        handled = owner['kind'] == 'slab' and other['kind'] == 'beam' and other['ceil'] is not None
        pairs.append(dict(owner=f"{owner['label']} [{owner['id']}]", other=f"{other['label']} [{other['id']}]", kinds=[owner['kind'], other['kind']],
                          area_m2=round(pairAcc[('a', k)], 3), volume_m3=round(v, 3), alreadyHandledInModelStats=handled))
        kk = f"{KIND_HE[owner['kind']]} / {KIND_HE[other['kind']]}"
        byKind[kk] = round(byKind.get(kk, 0) + v, 3)
        minus[other['kind']] += v
    pairs.sort(key=lambda p: -p['volume_m3'])
    out = dict(_doc=__doc__.strip().split('\n')[0], rule='רצפה > עמוד > קיר > קורה > ראש כלונס משותף > כלונס: הנפח המשותף נספר פעם אחת, אצל הראשון ברשימה',
               before={KIND_HE[k]: round(v, 2) for k, v in total.items()}, after={KIND_HE[k]: round(total[k] - minus[k], 2) for k in total},
               doubleCounted_m3=round(sum(minus.values()), 2), byKindPair=byKind, pairs=pairs)
    json.dump(out, open(os.path.join(ROOT, 'docs/verification/quantity-overlaps.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('before', 'after', 'doubleCounted_m3', 'byKindPair')}, ensure_ascii=False, indent=1))
    for p in pairs[:25]: print(p['volume_m3'], p['owner'][:50], '|', p['other'][:50], p['alreadyHandledInModelStats'])


if __name__ == '__main__':
    main()
