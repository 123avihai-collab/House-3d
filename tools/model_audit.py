#!/usr/bin/env python3
"""Geometric audit of the structural model (Avihai 11.12.2026, overnight audit).

Reads the model data (data/structure/*.json) and lists, element by element:
  - overlaps: two vertical elements (walls / columns) in the same volume, beams through walls they don't frame into
  - supports: what each column / wall bottom stands on (share of its footprint), what each beam end rests on
  - stubs: a beam that runs past its last support
  - shapes: walls whose outline is not a straight band (many vertices, bumps), drawn thickness vs area / length
  - names: elements with neither a sheet tag nor our name
Nothing is changed; the report is printed and written to docs/verification/model-audit.json for the morning report.
"""
import json, math, os, sys
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
TOL = 0.02


def P(ring, holes=None):
    return Polygon(ring, holes or []).buffer(0)


def beam_rect(b, ext=0.0):
    (E1, N1), (E2, N2) = b['axisITM']
    L = math.hypot(E2 - E1, N2 - N1); ux, uy = (E2 - E1) / L, (N2 - N1) / L; hw = b['width_m'] / 2
    A = (E1 - ux * ext, N1 - uy * ext); B = (E2 + ux * ext, N2 + uy * ext)
    return Polygon([(A[0] - uy * hw, A[1] + ux * hw), (B[0] - uy * hw, B[1] + ux * hw), (B[0] + uy * hw, B[1] - ux * hw), (A[0] + uy * hw, A[1] - ux * hw)])


def load():
    names = J('data/structure/our-names.json')['names']
    E = []   # dict(id, floor, kind, poly, bot, top, tag, raw)
    fl = {f: J(f'data/structure/floor-{f}.json') for f in ('ground', 'first', 'roof')}
    fr = J('data/structure/framing.json')
    for f, F in fl.items():
        for w in F['walls']:
            E.append(dict(id=w['id'], floor=f, kind='wall', poly=P(w['footprintITM'], w.get('holesITM')), bot=w['bottomRel'], top=w['topRel'], tag=w.get('tag'), raw=w))
        for c in F['columns']:
            E.append(dict(id=c['id'], floor=f, kind='column', poly=P(c['footprintITM']), bot=c['bottomRel'], top=c['topRel'], tag=c['id'], raw=c))
        for s in F.get('slab') or []:
            E.append(dict(id=s['id'], floor=f, kind='slab', poly=P(s['footprintITM'], s.get('holesITM')), bot=s['bottomRel'], top=s['topRel'], tag=None, raw=s))
        C = F.get('ceiling') or {}
        for s in C.get('slab', []):
            E.append(dict(id=s['id'], floor=f, kind='slab', poly=P(s['footprintITM'], s.get('holesITM')), bot=s['bottomRel'], top=s['topRel'], tag=None, raw=s))
        for b in C.get('beams', []):
            if b.get('axisITM'):
                E.append(dict(id=b['id'], floor=f, kind='beam', poly=beam_rect(b), bot=b['bottomRel'], top=b['topRel'], tag=b['id'] if b.get('numbered', True) else None, raw=b))
    for b in fr['groundBeams']:
        if b.get('axisITM'):
            E.append(dict(id=b['id'], floor='found', kind='beam', poly=beam_rect(b), bot=b['bottomRel'], top=b['topRel'], tag=b['id'], raw=b))
    for w in fr['basementWalls']:
        E.append(dict(id=w['id'], floor='basement', kind='wall', poly=P(w['footprintITM'], w.get('holesITM')), bot=w['bottomRel'], top=w['topRel'], tag=w['id'], raw=w))
    for s in fr['slabs']:
        E.append(dict(id=s['id'], floor='basement', kind='slab', poly=P(s['outlineITM'], s.get('holesITM')), bot=s['top'] - s['thickness_m'], top=s['top'], tag=None, raw=s))
    for c in fr['pileCaps']:
        E.append(dict(id=c['id'], floor='found', kind='cap', poly=P(c['ringITM']), bot=c['bottomRel'], top=c['topRel'], tag=c['id'], raw=c))
    for pl in J('data/structure/piles.json')['piles']:
        E.append(dict(id='P' + pl['id'], floor='found', kind='pile', poly=Point(pl['E'], pl['N']).buffer(pl['diameter_m'] / 2, 16), bot=pl['tipRel'], top=pl['headRel'], tag='כלונס ' + pl['id'], raw=pl))
    K4 = J('data/plans/k400.json')   # perimeter footings and the perimeter walls on them (K-400): beam ends rest on them too
    for f in K4['footings']:
        E.append(dict(id=f['id'], floor='found', kind='support', poly=P(f['ringITM']), bot=f['bottomRel'], top=f['topRel'], tag='רגל היקפית ' + f['id'], raw=f))
    for w in K4['perimeterWalls']:
        E.append(dict(id=w['id'], floor='found', kind='support', poly=P(w['ringITM']), bot=-0.6, top=w['topRel'], tag='קיר היקפי ' + w['id'], raw=w))
    for e in E:
        e['name'] = e['tag'] or (names.get(e['id']) or {}).get('name')
    return E


def zov(a, b):
    return min(a['top'], b['top']) - max(a['bot'], b['bot'])


def main():
    E = load(); out = {'overlaps': [], 'columnSupport': [], 'wallSupport': [], 'beamEnds': [], 'shapes': [], 'names': []}
    V = [e for e in E if e['kind'] in ('wall', 'column')]
    nm = lambda e: f"{e['name'] or e['id']} [{e['floor']}:{e['id']}]"
    # 1. vertical elements sharing a volume (each pair once)
    for i, a in enumerate(V):
        for b in V[i + 1:]:
            if zov(a, b) <= TOL: continue
            ar = a['poly'].intersection(b['poly']).area
            if ar > 0.002:
                out['overlaps'].append(dict(a=nm(a), b=nm(b), area_m2=round(ar, 4), z=[max(a['bot'], b['bot']), min(a['top'], b['top'])]))
    # 2. column / wall bottoms: share of the footprint resting on an element whose top is at the bottom (±2 cm) or that it passes into
    sup_kinds = ('wall', 'column', 'beam', 'slab', 'cap')
    for e in V:
        below = [s for s in E if s is not e and s['kind'] in sup_kinds and abs(s['top'] - e['bot']) <= TOL + 0.005 or
                 (s is not e and s['kind'] in sup_kinds and s['bot'] < e['bot'] - TOL < s['top'])]
        cover = unary_union([s['poly'] for s in below]).intersection(e['poly']).area if below else 0
        share = cover / e['poly'].area if e['poly'].area else 0
        by = sorted({nm(s) for s in below if s['poly'].intersection(e['poly']).area > 0.002})
        rec = dict(el=nm(e), bottom=e['bot'], share=round(share, 2), on=by)
        (out['columnSupport'] if e['kind'] == 'column' else out['wallSupport']).append(rec)
    # 3. beam ends: what is under / around each end (a square of the beam width at the end)
    for b in [e for e in E if e['kind'] == 'beam']:
        (E1, N1), (E2, N2) = b['raw']['axisITM']; L = math.hypot(E2 - E1, N2 - N1)
        res = []
        for end, (x, y), sgn in (('start', (E1, N1), 1), ('end', (E2, N2), -1)):
            w = b['raw']['width_m']; ux, uy = (E2 - E1) / L * sgn, (N2 - N1) / L * sgn
            seg = LineString([(x, y), (x + ux * w, y + uy * w)]).buffer(w / 2, cap_style=2)
            hits = []
            for s in E:
                if s is b or s['kind'] not in ('wall', 'column', 'beam', 'cap', 'pile', 'support'): continue
                if s['kind'] == 'beam':
                    if zov(s, b) <= TOL: continue
                else:
                    if not (s['top'] >= b['bot'] - TOL and s['bot'] <= b['top'] + TOL): continue   # under it, through it or above it
                a = s['poly'].intersection(seg).area
                if a > 0.15 * seg.area: hits.append((round(a / seg.area, 2), nm(s), s['kind'], round(s['top'], 2)))
            # nothing at the end square: how far back along the beam is the nearest support (a stub that runs past its last support)
            back = None
            if not hits:
                for t in range(1, 400):
                    d = t * 0.01; px, py = x + ux * d, y + uy * d
                    sq = Point(px, py).buffer(w / 2, cap_style=3)
                    if any(s is not b and s['kind'] in ('wall', 'column', 'beam', 'cap', 'pile', 'support') and
                           (zov(s, b) > TOL if s['kind'] == 'beam' else (s['top'] >= b['bot'] - TOL and s['bot'] <= b['top'] + TOL)) and
                           s['poly'].intersection(sq).area > 0.15 * sq.area for s in E):
                        back = round(d, 2); break
            res.append(dict(end=end, supports=sorted(hits, reverse=True), freeLength=back, at=[round(x, 2), round(y, 2)]))
        out['beamEnds'].append(dict(beam=nm(b), size=f"{round(b['raw']['width_m']*100)}/{round(b['raw'].get('depth_m', b['top']-b['bot'])*100)}", z=[b['bot'], b['top']], length=round(L, 3), ends=res))
    # 4. wall outlines: vertex count, bumps (area vs minimum rectangle), thickness drawn vs area / length
    for e in [e for e in E if e['kind'] == 'wall']:
        pg = e['poly']; mr = pg.minimum_rotated_rectangle; xy = list(mr.exterior.coords)
        s1, s2 = math.dist(xy[0], xy[1]), math.dist(xy[1], xy[2]); Lg, Th = max(s1, s2), min(s1, s2)
        n = len(e['raw']['footprintITM']); fill = pg.area / mr.area if mr.area else 1
        t_drawn = e['raw'].get('thickness_m')
        if n > 8 or fill < 0.9 or (t_drawn and abs(t_drawn - pg.area / Lg) > 0.02 and fill > 0.9):
            out['shapes'].append(dict(el=nm(e), vertices=n, fill=round(fill, 3), mrr=[round(Lg, 3), round(Th, 3)], area=round(pg.area, 3),
                                      thicknessData=t_drawn, areaOverLength=round(pg.area / Lg, 3)))
    for e in E:
        if not e['name'] and e['kind'] in ('wall', 'column', 'beam', 'slab'): out['names'].append(nm(e))
    json.dump(out, open(os.path.join(ROOT, 'docs/verification/model-audit.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if '-q' not in sys.argv:
        for k, v in out.items(): print(k, len(v))


if __name__ == '__main__':
    main()
