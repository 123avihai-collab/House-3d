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
RANK = {'slab': 0, 'column': 1, 'wall': 2, 'beam': 3, 'cap': 4}   # same order as the constructor dashboard (js/plans)
KIND_HE = {'slab': 'רצפות ותקרות', 'column': 'עמודים', 'beam': 'קורות', 'wall': 'קירות', 'cap': 'ראשי כלונסאות'}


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
    for c in fr['pileCaps']: add(f'found:{c["id"]}', 'cap', P(c['ringITM']), c['bottomRel'], c['topRel'], label=c['id'])

    total = {}
    for e in E:
        e['v'] = e['g'].area * (e['t'] - e['b']); total[e['kind']] = total.get(e['kind'], 0) + e['v']
    pairs, byKind, minus = [], {}, {k: 0.0 for k in RANK}
    for a, b in itertools.combinations(E, 2):
        dz = min(a['t'], b['t']) - max(a['b'], b['b'])
        if dz <= 0.005: continue
        ar = a['g'].intersection(b['g']).area
        if ar < 0.002: continue
        v = ar * dz
        if v < 0.0005: continue
        owner, other = (a, b) if RANK[a['kind']] <= RANK[b['kind']] else (b, a)
        handled = owner['kind'] == 'slab' and other['kind'] == 'beam' and other['ceil'] is not None
        pairs.append(dict(owner=f"{owner['label']} [{owner['id']}]", other=f"{other['label']} [{other['id']}]", kinds=[owner['kind'], other['kind']],
                          area_m2=round(ar, 3), height_m=round(dz, 3), volume_m3=round(v, 3), alreadyHandledInModelStats=handled))
        k = f"{KIND_HE[owner['kind']]} / {KIND_HE[other['kind']]}"
        byKind[k] = round(byKind.get(k, 0) + v, 3)
        minus[other['kind']] += v
    pairs.sort(key=lambda p: -p['volume_m3'])
    out = dict(_doc=__doc__.strip().split('\n')[0], rule='רצפה > עמוד > קיר > קורה > ראש כלונס: הנפח המשותף נספר פעם אחת, אצל הראשון ברשימה',
               before={KIND_HE[k]: round(v, 2) for k, v in total.items()}, after={KIND_HE[k]: round(total[k] - minus[k], 2) for k in total},
               doubleCounted_m3=round(sum(minus.values()), 2), byKindPair=byKind, pairs=pairs)
    json.dump(out, open(os.path.join(ROOT, 'docs/verification/quantity-overlaps.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ('before', 'after', 'doubleCounted_m3', 'byKindPair')}, ensure_ascii=False, indent=1))
    for p in pairs[:25]: print(p['volume_m3'], p['owner'][:50], '|', p['other'][:50], p['alreadyHandledInModelStats'])


if __name__ == '__main__':
    main()
