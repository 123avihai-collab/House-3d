#!/usr/bin/env python3
"""The live plans follow the model: geometry and levels of every element of data/plans/floors.json (K-11, K-21, K-31, K-41) from the
structure data. The reinforcement stays as read from the rebar sheets. New elements of the model are added, ones that are gone are reported.
--check: fails when the plans are behind the model. Run: python3 tools/plans/sync_floors.py"""
import json, math, os, sys
from shapely.geometry import Polygon
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
P = J('data/plans/floors.json'); fr, gr, fi, ro = (J(f'data/structure/{n}.json') for n in ('framing', 'floor-ground', 'floor-first', 'floor-roof'))
r3 = lambda x: round(float(x), 3)
SRC = {'K-11': dict(slab=fr['slabs'], beam=fr['groundBeams'], wall=fr['basementWalls']),
       'K-21': dict(slab=gr['slab'], beam=fr['groundBeams'], wall=gr['walls'], column=gr['columns']),
       'K-31': dict(slab=gr['ceiling']['slab'], beam=gr['ceiling']['beams'], wall=fi['walls'], column=fi['columns']),
       'K-41': dict(slab=fi['ceiling']['slab'], beam=ro['ceiling']['beams'], wall=ro['walls'])}
# one wall drawn on two sheets: K-31 holds it up to the roof ceiling, K-41 from there up. The level where it is cut is the one of the K-31 record
CUT = {'RW21': next((e['topRel'] for F in P['floors'] if F['id'] == 'K-31' for e in F['elements'] if e['id'] == 'RW21'), None)}
SRC['K-31']['wall'] = SRC['K-31']['wall'] + [w | {'topRel': CUT[w['id']]} for w in ro['walls'] if CUT.get(w['id'])]
SRC['K-41']['wall'] = [w | {'bottomRel': CUT[w['id']]} if CUT.get(w['id']) else w for w in ro['walls']]
same = lambda a, b: json.dumps(a) == json.dumps(b)
log, diff = [], 0
def bars(e, tag):
    """a column whose height changed: its long bars, stirrups and links follow the height, by the plan's own rule (height + lap 45d, one every spacing)"""
    h = e['height_m']; put(e, 'volume_m3', r3(h * Polygon(e['ring']).area), tag) if abs(e['volume_m3'] - h * Polygon(e['ring']).area) > .02 else None
    for r in e['rebar']:
        if r['desc'].startswith('מוטות אורך') and '45d' in r['desc']: v = ('length_m', round(h + 45 * r['dia'] / 1000, 2))
        elif r.get('spacing_cm'): v = ('count', float(math.ceil(round(h / (r['spacing_cm'] / 100), 6)) + 1))
        else: continue
        if abs(r[v[0]] - v[1]) > .011:
            put(r | {'id': e['id'] + ' ברזל'}, *v, tag); r[v[0]] = v[1]; r['total_m'] = round(r['count'] * r['length_m'], 2); r['kg'] = round(r['total_m'] * r['dia'] ** 2 / 162, 1)
def put(e, k, v, tag):
    global diff
    if v is None or same(e.get(k), v): return
    if isinstance(v, (int, float)) and isinstance(e.get(k), (int, float)) and abs(v - e[k]) < 0.0015: return
    log.append(f"{tag} {e['id']} {k}: {str(e.get(k))[:40]} -> {str(v)[:40]}"); e[k] = v; diff += 1
for F in P['floors']:
    S = SRC[F['id']]; have = set()
    for e in F['elements']:
        cand = S.get(e['kind'], []); m = next((x for x in cand if x['id'] == e['id'].split('@')[0]), None)
        if not m: log.append(f"{F['id']} {e['kind']} {e['id']}: לא במודל"); continue
        have.add((e['kind'], m['id'])); tag = F['id']
        if 'topRel' not in m or m.get('footprintITM', m.get('axisITM')) is None: log.append(f"{tag} {m['id']}: בלי מפלס במודל, נשאר כמו שהוא"); continue
        bottom = m.get('bottomRel', m['topRel'] - (m.get('depth_m') or m.get('thickness_m') or 0))
        put(e, 'topRel', r3(m['topRel']), tag); put(e, 'bottomRel', r3(bottom), tag)
        if e['kind'] == 'beam':
            if m.get('axisITM'): put(e, 'axis', m['axisITM'], tag); put(e, 'length_m', r3(math.dist(*m['axisITM'])), tag) if len(m['axisITM']) == 2 and abs(math.dist(*m['axisITM']) - e['length_m']) > .05 else None
            put(e, 'width_m', m['width_m'], tag); put(e, 'depth_m', m['depth_m'], tag)
        elif e['kind'] == 'slab':
            put(e, 'ring', m['footprintITM'], tag); put(e, 'holes', m.get('holesITM') or [], tag); put(e, 'thickness_m', r3(m['topRel'] - bottom), tag)
            a = r3(Polygon(m['footprintITM'], m.get('holesITM') or []).buffer(0).area)
            if abs(a - e['area_m2']) > .01: put(e, 'area_m2', a, tag); put(e, 'volume_m3', r3(a * e['thickness_m']), tag)
        elif e['kind'] == 'column': put(e, 'ring', m['footprintITM'], tag); put(e, 'height_m', r3(m['topRel'] - bottom), tag); bars(e, tag)
        else:
            pt = m.get('partsITM'); put(e, 'rings', [p['ringITM'] for p in pt] if pt else [m['footprintITM']], tag); put(e, 'holesBy', [p['holesITM'] for p in pt] if pt else [m.get('holesITM') or []], tag)
            put(e, 'height_m', r3(m['topRel'] - bottom), tag)
            if m.get('thickness_m') and abs(m['thickness_m'] - e['thickness_m']) > .006: put(e, 'thickness_m', m['thickness_m'], tag)
    for k, L in S.items():
        for m in L:
            if (k, m['id']) in have or (k == 'beam' and F['id'] in ('K-11', 'K-21') and any(e['kind'] == 'beam' and e['id'] == m['id'] for G in P['floors'][:2] for e in G['elements'])): continue
            put(dict(id=m['id']), 'חדש', k, F['id'])
            if k == 'slab': F['elements'].insert(next(i for i, e in enumerate(F['elements']) if e['kind'] != 'slab'), dict(kind='slab', id=m['id'], name=f"{m['id']} – {m.get('zoneLabel', '')}", ring=m['footprintITM'], holes=m.get('holesITM') or [], topRel=m['topRel'], bottomRel=m['bottomRel'],
                thickness_m=m['thickness_m'], area_m2=m['area_m2'], zone=m.get('zoneLabel'), volume_m3=r3(m['area_m2'] * m['thickness_m']), rebar=[], extras=[], source=m['source'], status=m['status'], note=m.get('note', ''), rebarSheet=None))
# the names without a number on the sheet: the same words as in the model (tools/our_names.py)
OURS = J('data/structure/our-names.json')['names']
for F in P['floors']:
    for e in F['elements']:
        if OURS.get(e['id']): put(e, 'ourName', OURS[e['id']]['name'], F['id'])
for F in P['floors']: put(F, 'rebarKg', round(sum(r.get('kg') or 0 for e in F['elements'] for r in e['rebar']), 1), 'סה"כ')
if __name__ == '__main__':
    for l in log: print(l)
    print(diff, 'values')
    if '--check' in sys.argv: sys.exit(1 if diff else 0)
    open(os.path.join(ROOT, 'data/plans/floors.json'), 'w', encoding='utf-8').write(json.dumps(P, ensure_ascii=False, separators=(',', ':')))
