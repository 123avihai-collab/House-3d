#!/usr/bin/env python3
"""Corrections found by tools/sheet_check.py (skeleton and reinforcement against the sheets, 22.12.2026).

Runs after the extraction (npm run extract) – idempotent. Every outline below is a rectangle of drawn lines: the script
looks the four lines up in the sheet's DXF / PDF and stops if one of them is not there (coordinates: cm of the DXF, all
the K-11…K-41 sheets share them). Derived files are then rebuilt: derive_slab_display, derive_joints, derive_finishes.
"""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry import Polygon, Point
import sheet_check as C
import extract_framing as F
import extract_blocks as BK
import extract_rebar as RB

ROOT, J, r3 = C.ROOT, C.J, lambda v: round(float(v), 3)
itm = lambda x, y: [r3(v) for v in F.sheet2itm(x * C.S + C.T21[0], -y * C.S + C.T21[1])]
KG = lambda d: 0.00617 * d * d          # kg per metre, d in mm


def save(p, d, **k):
    old = open(os.path.join(ROOT, p), encoding='utf-8').read()
    compact = '\n' not in old.strip()
    s = json.dumps(d, ensure_ascii=False, **({'separators': (',', ':')} if compact else {'indent': 1}))
    open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s + ('\n' if old.endswith('\n') else ''))


def drawn(lines, x0, x1, y0, y1, what, sides='xXyY'):
    """the sides of the rectangle are drawn lines (within 0.3 cm)"""
    for s, c, a, b, ax in (('x', x0, y0, y1, 0), ('X', x1, y0, y1, 0), ('y', y0, x0, x1, 1), ('Y', y1, x0, x1, 1)):
        if s not in sides: continue
        seg = sorted((min(p[1 - ax], q[1 - ax]), max(p[1 - ax], q[1 - ax])) for p, q in lines if abs(p[ax] - c) < 0.3 and abs(q[ax] - c) < 0.3)
        at = a
        for u, v in seg:
            if u <= at + 0.3: at = max(at, v)
        if at < b - 0.3: raise SystemExit(f'{what}: side {s}={c} is not drawn all along ({at} < {b})')


def dxf_lines(n):
    return [((e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)) for e in F.read_dxf(f'sources/structure/{n}.dxf').query('LINE') if e.dxf.layer == 'IfcWall']


# ------------------------------------------------------------------ geometry
WALLS = {'FW3': (1062.02, 1082.02, 319.69, 665.69), 'FW5': (811.87, 973.87, 635.66, 665.66),
         'FW6': (333.38, 353.38, 837.76, 957.61), 'FW10': (1061.87, 1117.85, 289.69, 319.69)}
WNOTE = {'FW3': 'הקיר נמשך עד קיר חדר השינה (y 665.7): קווי "Beton Ole" ב-k-31.dxf והאצ\' ב-K-31 וב-K-41; עד 22.12.2026 נעצר במודל 43 ס"מ לפני כן',
         'FW5': 'W5 באורך 162 ס"מ (K-31, חתך W5 ב-K-42: 162×30); עד 22.12.2026 פוצל במודל לשני קירות (FW5 + FW11)',
         'FW6': 'W6 ‏20×120 ס"מ (K-31, חתך W6 ב-K-42); עד 22.12.2026 היה במודל 27×130', 'FW10': ''}
BEAMS = {'B-47': ((1516.5, 1842.5, 588.7, 613.7), 'x', 'yY'), 'B-49': ((1516.9, 1541.9, 437.7, 588.7), 'y', 'xX')}
# ends (cm, end of the axis: coordinate, axis 0 = x / 1 = y, value) moved to the drawn line / wall face they stop at
ENDS = {'B-37': [(1, 0, 2135.3)], 'B-53': [(1, 1, 588.7)], 'B-54': [(0, 1, 615.0)], 'B-51': [(1, 1, -51.7)], 'B-59': [(1, 1, -57.9)], 'BU-1': [(0, 1, 1172.9)]}
B60 = ((1316.3, -64.2), (1317.0, -44.3)), ((1436.3, -68.4), (1436.9, -48.4))   # K-21 / K-400: B-60 spans the gate opening, wall to wall
# one bar drawn over two beams in a row (K-22: the line of the bar runs along both) – counted with the first
CORNER = {4: (862.0, 686.0), 10: (874.0, 264.0)}   # cm – the wall corners the two arrows end at
RUNS = [('B-49', 'B-51', 'bottom', 695), ('B-52', 'B-47', 'bottom', 715), ('B-54', 'B-53', 'bottom', 1200), ('B-57', 'B-58', 'bottom', 460), ('B-59', 'B-58', 'bottom', 460)]
BSRC = 'sources/structure/K-21-תוכנית קרקע- גיאומטריה.pdf + K-22 – שני קווי השפה של הקורה'


def walls():
    L = dxf_lines('k-31'); D = J('data/structure/floor-first.json')
    for w in D['walls']:
        if w['id'] not in WALLS: continue
        x0, x1, y0, y1 = WALLS[w['id']]; drawn(L, x0, x1, y0, y1, w['id'])
        w['footprintITM'] = [itm(x0, y0), itm(x0, y1), itm(x1, y1), itm(x1, y0)]; w['holesITM'] = []
        w['area_m2'] = r3((x1 - x0) * (y1 - y0) / 1e4); w['thickness_m'] = r3(min(x1 - x0, y1 - y0) / 100)
        if WNOTE[w['id']]: w['note'] = WNOTE[w['id']]
    D['walls'] = [w for w in D['walls'] if w['id'] != 'FW11']
    save('data/structure/floor-first.json', D)


def beams():
    L = C.sheet_lines(RB.GEOM_PDF['K-21'], RB.geom_translation('K-21')); D = J('data/structure/framing.json')
    for b in D['groundBeams']:
        if b['id'] not in BEAMS: continue
        (x0, x1, y0, y1), ax, sides = BEAMS[b['id']]; drawn(L, x0, x1, y0, y1, b['id'], sides)
        b['axisITM'] = [itm(x0, (y0 + y1) / 2), itm(x1, (y0 + y1) / 2)] if ax == 'x' else [itm((x0 + x1) / 2, y1), itm((x0 + x1) / 2, y0)]
        b['status'] = 'source'; b['geometrySource'] = BSRC; b.pop('matchDistance_pt', None)
    for b in D['groundBeams']:
        P = [list(C.itm2cm(*q)) for q in b['axisITM']]
        if b['id'] in ENDS:
            for i, k, v in ENDS[b['id']]:
                m = P[i][1 - k]
                if not any(abs(p[k] - v) < 0.3 and abs(q[k] - v) < 0.3 and min(p[1 - k], q[1 - k]) - 1 <= m <= max(p[1 - k], q[1 - k]) + 1 for p, q in L): raise SystemExit(f"{b['id']}: no drawn line at {v}")
                P[i][k] = v
        elif b['id'] == 'B-60': P = [[sum(q[k] for q in e) / 2 for k in (0, 1)] for e in B60]
        else: continue
        b['axisITM'] = [itm(*q) for q in P]; b['status'] = 'source'; b['geometrySource'] = BSRC; b.pop('matchDistance_pt', None)
    save('data/structure/framing.json', D)
    return {b['id']: b for b in D['groundBeams'] if b['id'] in BEAMS or b['id'] in ENDS or b['id'] == 'B-60'}


def slabs():
    """FS2: a 2 cm strip past the face of W1 (x 1287.9 against the wall line 1285.9) is not drawn"""
    def fix(ring):
        n = 0
        for i, q in enumerate(ring):
            x, y = C.itm2cm(*q)
            if abs(x - 1287.9) < 0.3 and 280 < y < 480: ring[i] = itm(1285.9, y); n += 1
        return n
    D = J('data/structure/floor-ground.json'); n = 0
    def walk(o):
        nonlocal n
        if isinstance(o, dict):
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            if o and isinstance(o[0], list) and len(o[0]) == 2 and isinstance(o[0][0], (int, float)): n += fix(o)
            else:
                for v in o: walk(v)
    walk(D['ceiling']['slab']); save('data/structure/floor-ground.json', D)
    P = J('data/plans/floors.json')
    for f in P['floors']:
        for e in f['elements']:
            if e['id'] == 'FS2': walk(e.get('rings')); walk(e.get('holesBy'))
    save('data/plans/floors.json', P); print('FS2 edge points moved', n)


def notches():
    """23.12.2026 (Avihai): the outer face of GW19 is one straight line in K-21 (x 1287.9, from the foot up); the hatch of the foot stops 2 cm short of
    it. C1 (K-31, 20/50) stands on the 30 cm upstand beam B 30/70 (O.K +4.15): what overhangs it is closed down to the slab (provisional)."""
    X, Y0, Y1 = 1287.89, 289.69, 319.69
    seg = [(p, q) for p, q in dxf_lines('k-21') if abs(p[0] - X) < 0.1 and abs(q[0] - X) < 0.1 and min(p[1], q[1]) < Y0 + 0.3 and max(p[1], q[1]) > Y1 + 100]
    if not seg: raise SystemExit('GW19: the outer face is not drawn as one line')
    G = J('data/structure/floor-ground.json'); w = next(w for w in G['walls'] if w['id'] == 'GW19'); foot = Polygon([itm(1280, Y0), itm(X, Y0), itm(X, Y1 + 3), itm(1280, Y1 + 3)])
    old = Polygon(w['footprintITM']); new = old.union(foot).buffer(0.004, join_style=2).buffer(-0.004, join_style=2).simplify(0.003)
    if new.area - old.area > 0.001:
        w['footprintITM'] = [[r3(a), r3(b)] for a, b in new.exterior.coords[:-1]]; w['area_m2'] = r3(new.area)
        w['note'] += ' הפנים החיצוניים יושרו: ב-K-21 הקו רציף מהפינה, ורק המילוי המקווקו נעצר 2 ס"מ לפניו (הערת אביחי 23.12.2026).'
        save('data/structure/floor-ground.json', G)
        P = J('data/plans/floors.json'); e = next(e for f in P['floors'] if f['id'] == 'K-21' for e in f['elements'] if e['id'] == 'GW19')
        e['rings'] = [w['footprintITM']]; e['area_m2'] = w['area_m2']; e['volume_m3'] = r3(w['area_m2'] * e['height_m'])
        for r in e['rebar']:
            if r.get('ratio'): r['volume_m3'] = e['volume_m3']; r['kg'] = round(r['volume_m3'] * r['ratioKgM3'], 1)
        save('data/plans/floors.json', P)
    F1 = J('data/structure/floor-first.json'); c = next(c for c in F1['columns'] if c['id'] == 'C1'); jd = J('data/structure/joint-display.json')['elements']
    ring = lambda b: Polygon(jd['ground:' + b['id']]['pieces'][0]['ringITM']).buffer(0) if 'ground:' + b['id'] in jd else Polygon()
    beam = max((b for b in G['ceiling']['beams'] if b['topRel'] == c['bottomRel']), key=lambda b: ring(b).intersection(Polygon(c['footprintITM']).buffer(0)).area)
    col = Polygon(c['footprintITM']).buffer(0); rest = col.difference(ring(beam).buffer(0.001)); slab = next(s for s in G['ceiling']['slab'] if s['id'] == 'FS1')
    c['foot'] = {'pieces': [{'ringITM': [[r3(a), r3(b)] for a, b in g.simplify(0.002).exterior.coords[:-1]], 'bottomRel': slab['topRel']} for g in rest.geoms if g.area > 0.001], 'status': 'provisional',
                 'note': f"העמוד באורך 50 ס\"מ והקורה ההפוכה שמתחתיו ברוחב {round(beam['width_m'] * 100)} ס\"מ. מה שבולט מעבר לקורה נסגר בבטון עד התקרה (+{slab['topRel']:.2f}) – זמני, אין פרט בגיליון (שאלה #263)."}
    print('C1 foot', [round(Polygon(p['ringITM']).area, 4) for p in c['foot']['pieces']]); save('data/structure/floor-first.json', F1)


def quantities(D):
    Q = {}
    for w in D['walls']:
        if (w.get('variant') or {}).get('show') == 'changed': continue
        q = Q.setdefault(w['floor'], {}); t = f"t{round(w['thickness_m'] * 100)}"
        for k, v in (('full', w['blocksFull']), ('cut', w['blocksCut']), ('m2', w['area_m2'])): q[f'{t}_{k}'] = q.get(f'{t}_{k}', 0) + v
    new = {f: {k: round(v, 2) if k.endswith('m2') else int(v) for k, v in sorted(q.items())} for f, q in Q.items()}
    print('blocks', {f: {k: (D['quantities'].get(f, {}).get(k), v) for k, v in q.items() if D['quantities'].get(f, {}).get(k) != v} for f, q in new.items()})
    D['quantities'] = new


def blocks():
    """the block walls that met the old outlines: BK-F66 (the 43 cm that are concrete) goes, BK-F54 / BK-F67 reach W6"""
    D = J('data/architecture/blocks.json'); CFG = J('data/config/blocks.json')
    BL, BH = D['block']['length_m'], D['block']['height_m']; W = {w['id']: w for w in D['walls']}
    D['walls'] = [w for w in D['walls'] if w['id'] != 'BK-F66']
    x0, x1, y0, y1 = WALLS['FW6']
    for wid, end, face in (('BK-F54', 0, y1), ('BK-F67', 1, y0)):
        w = W[wid]; P = [C.itm2cm(*p) for p in w['axisITM']]; d = abs(P[end][1] - face) / 100
        if d < 0.002: continue
        w['axisITM'][end] = itm(P[end][0], face); L0 = w['length_m']; w['length_m'] = r3(L0 + d)
        rows = [o for k in ('openings', 'lintels', 'voids', 'segments') for o in w.get(k, [])]
        if end == 0:
            w['bond']['p0'] = r3(w['bond']['p0'] - w['bond']['sign'] * d)
            for o in rows: o['s0'], o['s1'] = r3(o['s0'] + d), r3(o['s1'] + d)
        else:
            for o in rows:
                if abs(o['s1'] - L0) < 0.002:
                    o['s1'] = w['length_m']
                    if 'length_m' in o: o['length_m'] = r3(o['s1'] - o['s0'])
        # the grid shift of the line again (fewest cut blocks, as in extract_blocks.main)
        n = lambda g: BK.count_blocks(w['length_m'], w['bottomRel'], w['topRel'], w['openings'] + w.get('lintels', []) + w.get('voids', []), BL, BH, {**w['bond'], 'g': g}, w['courseDatum'])[1]
        w['bond']['g'] = min((n(i / 100), i / 100) for i in range(round(BL * 100)))[1]
        w['blocksFull'], w['blocksCut'], w['courses'], a = BK.count_blocks(w['length_m'], w['bottomRel'], w['topRel'], w['openings'] + w.get('lintels', []) + w.get('voids', []), BL, BH, w['bond'], w['courseDatum'])
        w['area_m2'] = r3(a); w['bonding'] = BK.bonding_q(w, BL, BH, CFG['bonding'])
    quantities(D)
    save('data/architecture/blocks.json', D)


# ------------------------------------------------------------------ reinforcement
def plans(moved):
    R = J('data/structure/rebar.json'); RB.link(R)
    # K-42, west side: the leaders of the bar lines – 6ø12 L=1010 (top) runs over B-3 and on into B-2; 3ø14 L=460 points at B-8
    B = {b['id']: b for b in R['beams'] if b['sheet'] == 'K-42'}
    B['B-8']['bars'] += [x for x in B['B-2']['bars'] if x['dia_mm'] == 14]; B['B-2']['bars'] = [x for x in B['B-2']['bars'] if x['dia_mm'] != 14]
    if not any(x['position'] == 'top' for x in B['B-3']['bars']):
        B['B-3']['bars'].append({**next(x for x in B['B-2']['bars'] if x['count'] == 6), 'countedIn': 'B-2'})
    B22 = {b['id']: b for b in R['beams'] if b['sheet'] == 'K-22'}
    for bid, host, pos, L in RUNS:
        x = next(x for x in B22[host]['bars'] if x['position'] == pos and x['length_cm'] == L)
        if not any(y['position'] == pos for y in B22[bid]['bars']): B22[bid]['bars'].append({**x, 'countedIn': host})
    # K-12: two more corner concentrations of the basement walls – the arrows point at the corners of BW1
    for x in R['plan']:
        if x['sheet'] == 'K-12' and x['kind'] == 'columnBars' and not x.get('element') and x['text'] in ('4ï12', '10ï12'):
            x['element'], x['elementKind'], x['leader'] = 'BW1', 'wall', True
    save('data/structure/rebar.json', R)
    P = J('data/plans/floors.json'); FL = {f['id']: f for f in P['floors']}; lap = P['lap_d']['value']
    E = {(f, e['id']): e for f in FL for e in FL[f]['elements']}
    FW = {w['id']: w for w in J('data/structure/floor-first.json')['walls']}
    bars = lambda n, d, L, desc, src, **k: {'desc': desc, 'dia': d, 'count': float(n), 'length_m': r3(L), 'total_m': r3(n * L), 'kg': round(n * L * KG(d), 1), 'src': src, 'status': 'source', **k}
    FL['K-31']['elements'] = [e for e in FL['K-31']['elements'] if e['id'] != 'FW11']
    for i, w in FW.items():
        if i not in WALLS: continue
        e = E[('K-31', i)]; x0, x1, y0, y1 = WALLS[i]; mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        e['rings'] = [w['footprintITM']]; e['holesBy'] = [[]]; e['thickness_m'], e['area_m2'] = w['thickness_m'], w['area_m2']
        e['length_m'] = r3(max(x1 - x0, y1 - y0) / 100); e['volume_m3'] = r3(w['area_m2'] * e['height_m'])
        # keep the drawn direction of the axis, so along_m keeps its side
        a0 = C.itm2cm(*e['axis'][0]); A = [(x0, my), (x1, my)] if x1 - x0 > y1 - y0 else [(mx, y0), (mx, y1)]
        if math.dist(a0, A[0]) > math.dist(a0, A[1]): A.reverse()
        e['axis'] = [itm(*p) for p in A]; e['note'] = w.get('note', '')
        e['name'] = re.sub(r'\(\d+ ס"מ\)', f"({round(w['thickness_m'] * 100)} ס\"מ)", e['name'])
        for z in e['zones']:
            q = C.itm2cm(*z['itm']); z['along_m'] = r3(abs(q[0] - A[0][0] if A[0][1] == A[1][1] else q[1] - A[0][1]) / 100)
            z['snapITM'] = itm(q[0], my) if A[0][1] == A[1][1] else itm(mx, q[1])
        for r in e['rebar']:
            if r.get('ratio'): r['volume_m3'] = e['volume_m3']; r['kg'] = round(r['volume_m3'] * r['ratioKgM3'], 1)
    # the concentration of a wall is drawn on K-32 and again on K-42 – one set of bars, not two
    for i in ('FW5', 'FW6'):
        e = E[('K-31', i)]
        if sum(1 for r in e['rebar'] if 'מוטות אנכיים' in r['desc']) > 1:
            k42 = next(r for r in e['rebar'] if r['src'].startswith('K-42')); e['rebar'].remove(k42)
            next(r for r in e['rebar'] if r['src'].startswith('K-32'))['src'] += ' (אותו ריכוז גם ב-K-42)'
            e['zones'] = [z for z in e['zones'] if z['sheet'] != 'K-42']
    # K-32 also draws the ground-floor walls / columns under the slab with their bars: 30ø12 is W3 (GW6), 14ø12 is C9 60/65
    e = E[('K-31', 'FW7')]; e['rebar'] = [r for r in e['rebar'] if not r['src'].startswith('K-32: 30')]; e['zones'] = [z for z in e['zones'] if z['count'] != 30]
    c = E[('K-31', 'C9@first')]; L = c['rebar'][0]['length_m']
    c['rebar'][0] = bars(8, 12, L, f'מוטות אורך 8ø12 + חפייה {lap}d', 'K-32 + K-42 חתך "עמוד בחתך 60/44": 8ø12 (בתוכנית K-42 כתוב ליד העמוד 8ø8 – לבירור)'); c['nBars'] = 8
    c = E[('K-21', 'C10@ground')]
    c['rebar'][0] = bars(16, 12, c['height_m'] + lap * 0.012, f'מוטות אורך 16ø12 + חפייה {lap}d', 'K-22 חתך "עמוד בחתך 20/80": 16ø12; K-32: 16ø12 ליד העמוד'); c['nBars'] = 16
    for i in ('FW4', 'FW10'):       # drawn on K-32 and again on K-42
        e = E[('K-31', i)]; v = [r for r in e['rebar'] if 'מוטות אנכיים' in r['desc']]
        if len(v) > 1: e['rebar'].remove(v[1]); v[0]['src'] += ' (אותו ריכוז גם ב-K-42)'
    e = E[('K-11', 'BW1')]; tags = [x for x in R['plan'] if x['sheet'] == 'K-12' and x['kind'] == 'columnBars' and x.get('element') == 'BW1']
    for r in e['rebar']:
        if 'מוטות אנכיים' not in r['desc']: continue
        k = int(re.search(r'(\d+)ø', r['desc'])[1]); n = sum(1 for x in tags if x['count'] == k)
        r.update(bars(k * n, r['dia'], r['length_m'], f"מוטות אנכיים {k}ø{r['dia']} × {n} מקומות (קצה / פינה)", f"K-12: {k}ø{r['dia']}, {n} תוויות"))
    have = {tuple(z['itm']) for z in e['zones']}
    for x in tags:
        if tuple(x['itm']) in have: continue
        w = next(w for w in J('data/structure/framing.json')['basementWalls'] if w['id'] == 'BW1'); at = CORNER[x['count']]
        if not Polygon(w['footprintITM'], w.get('holesITM') or []).buffer(0.02).contains(Point(itm(*at))): raise SystemExit('BW1 corner')
        o, u = e['axis']; L = e['length_m']; q = itm(*at)
        e['zones'].append({**e['zones'][0], 'count': x['count'], 'dia': x['dia_mm'], 'itm': x['itm'], 'snapITM': q,
                           'along_m': r3(min(L, max(0, sum((q[i] - o[i]) * (u[i] - o[i]) for i in (0, 1)) / L)))})
    for bid, host, pos, L in RUNS:
        h = E[('K-21', host)]; t = E[('K-21', bid)]
        x = next(x for x in h['bars'] if x['position'] == pos and x['length_cm'] == L)
        if not any(y['position'] == pos for y in t['bars']):
            t['bars'].append({**x, 'along_m': r3(t['length_m'] / 2), 'countedIn': host})
            d = x['dia_mm']; t['rebar'].insert(1, {'desc': f"{x['count']}ø{d} L={L} ב.ת – רציף אל {host} (המשקל נספר שם)", 'dia': d, 'count': float(x['count']), 'length_m': L / 100, 'total_m': 0, 'kg': 0, 'src': f"K-22 {x['text']}", 'status': 'source'})
    # K-42: mesh of the parapet walls
    got = {p['element'] for p in R['plan'] if p['sheet'] == 'K-42' and p['kind'] == 'mesh' and p.get('element')}
    for i in sorted(got):
        e = E[('K-41', i)]; A = r3(e['volume_m3'] / e['thickness_m']); m = 2 * (100 / 15 + 100 / 15)
        old = [r for r in e['rebar'] if not r.get('ratio') and not r.get('mesh')]
        e['rebar'] = [{'desc': 'רשת 2 שכבות ø8@15/15 (שני כיוונים)', 'dia': 8, 'count': None, 'length_m': None, 'mesh': [2, 8, 15, 15], 'pos': None, 'area_m2': A, 'total_m': r3(A * m),
                       'kg': round(A * m * KG(8), 1), 'src': 'K-42: 2#ø8@15/15', 'status': 'source', 'calc': f"2 שכבות × (100/15 + 100/15) = {m:.2f} מ' מוט למ\"ר × {A:.2f} מ\"ר"}] + old
    e = E[('K-41', 'RW21')]; r = e['rebar'][0]
    r['desc'] = '3 רשתות (2 לקיר 30 + רשת נוספת עם קלמרות) – הקוטר והפסיעה לא כתובים, כמות לפי יחס'; r['src'] = 'K-32 תוכנית ברזל והערה ליד הקיר'
    n = ' ברזל לפי K-32: יוצקים קיר 30 עם 2 רשתות לכל אורכו וקושרים רשת נוספת עם קלמרות; 3ø16 L=685 עליון ותחתון נמשכים לתוכו מ-B-27, ו-3ø16 L=710 עליון ב-K-42; "אין לפרק טפסנות לפני קשיחות תקרה!".'
    if n not in e['note']: e['note'] += n
    print('K-42 mesh on', sorted(got))
    b2, b3, b8 = (E[('K-41', i)] for i in ('B-2', 'B-3', 'B-8'))
    if any(x['dia_mm'] == 14 for x in b2['bars']):
        b8['bars'] = [{**x, 'along_m': r3(b8['length_m'] - 2.3)} for x in b2['bars'] if x['dia_mm'] == 14]; b8['rebar'] = [r for r in b2['rebar'] if r['dia'] == 14] + b8['rebar']
        b2['bars'] = [x for x in b2['bars'] if x['dia_mm'] != 14]; b2['rebar'] = [r for r in b2['rebar'] if r['dia'] != 14]
    if not any(x['position'] == 'top' for x in b3['bars']):
        b3['bars'].append({**next(x for x in b2['bars'] if x['count'] == 6), 'along_m': r3(b3['length_m'] / 2)})
        b3['rebar'].insert(1, {'desc': '6ø12 L=1010 ב.ע – רציף אל B-2 (המשקל נספר שם)', 'dia': 12, 'count': 6.0, 'length_m': 10.1, 'total_m': 0, 'kg': 0, 'src': 'K-42 6 ï12 L=1010 -ב.ע', 'status': 'source'})
    # beams moved to the drawn lines
    K = J('data/plans/k400.json')
    for bid, b in moved.items():
        a, z = b['axisITM']; L = r3(math.dist(a, z))
        for t, ax in ((E[('K-21', bid)], 'axis'), (next(x for x in K['beams'] if x['id'] == bid), 'axisITM')):
            o, dl = t[ax][0], L - t['length_m']; u = [(z[i] - a[i]) / L for i in (0, 1)]
            shift = sum((o[i] - a[i]) * u[i] for i in (0, 1))
            for q in t.get('bars', []) + t.get('piles', []):
                if q.get('along_m') is not None: q['along_m'] = r3(min(L, max(0, q['along_m'] + shift)) if 'text' in q else q['along_m'] + shift)
            t[ax] = b['axisITM']; t['length_m'] = L; t['volume_m3'] = r3(L * t['width_m'] * t['depth_m']); t['status'] = 'source'
            if 'geometrySource' in t: t['geometrySource'] = BSRC; t.pop('matchDistance_pt', None)
            if abs(dl) > 0.001:
                for r in t['rebar']:
                    if (g := re.match(r'חישוקים (\d*)ø8@(\d+)', r['desc'])):
                        r['count'] = float(int(g[1] or 1) * (math.ceil(L / (int(g[2]) / 100) - 1e-6) + 1)); r['total_m'] = r3(r['count'] * r['length_m']); r['kg'] = round(r['total_m'] * KG(8), 1)
    for x in K['beams']:            # the same bars on the live K-400 sheet
        e = E.get(('K-21', x['id']))
        if e and x['id'] in {r[0] for r in RUNS}: x['rebar'] = e['rebar']; x['bars'] = [{k: v for k, v in y.items() if k != 'along_m'} for y in e['bars']]
    w = next(w for w in K['basementWalls'] if w['id'] == 'BW1'); w['rebar'] = E[('K-11', 'BW1')]['rebar']
    per = J('data/structure/perimeter.json')     # as in tools/plans/build_k400.py
    old = {f['id']: f for f in K['footings']}; K['footings'] = [dict(f, rebar=old[f['id']]['rebar']) for f in per['footings']]
    K['perimeterWalls'] = [{k: w[k] for k in ('id', 'side', 'ringITM', 'thickness_m', 'length_m', 'topRel', 'topAbs', 'status', 'topSource') if k in w} for w in per['walls']]
    for x in K['piles']: x['footings'] = [f['id'] for f in per['footings'] if x['id'] in f.get('piles', [])]
    save('data/plans/k400.json', K)
    for f in P['floors']: f['rebarKg'] = round(sum(r.get('kg') or 0 for e in f['elements'] for r in e['rebar']), 1)
    print('rebarKg', {f['id']: f['rebarKg'] for f in P['floors']})
    save('data/plans/floors.json', P)


def mamad_wall():
    """23.12.2026 (Avihai: "two shelter walls that do not meet"): GW4 is one closed outline in K-21 (Beton Ole, x 244.7–609.4, y 1172.9–1192.9),
    hatched all along – past the corner with GW7. The model had it only from x 361.4 and a block wall (BK-G47) in its place."""
    R = (244.7, 609.4, 1172.9, 1192.9); drawn(dxf_lines('k-21'), *R, 'GW4')
    ring = [itm(R[0], R[2]), itm(R[1], R[2]), itm(R[1], R[3]), itm(R[0], R[3])]; A = Polygon(ring).area
    G = J('data/structure/floor-ground.json'); w = next(w for w in G['walls'] if w['id'] == 'GW4')
    if abs(w['area_m2'] - A) < 0.005: return print('GW4: already whole')
    w['footprintITM'], w['holesITM'], w['area_m2'] = ring, [], r3(A)
    w['note'] = (w.get('note', '') + ' אורך 365 ס"מ לפי הקו הסגור ב-K-21 – עובר את הפינה עם GW7; עד 23.12.2026 חסרו 117 ס"מ ובמקומם הוצג קיר בלוקים (הערת אביחי).').strip()
    save('data/structure/floor-ground.json', G)
    P = J('data/plans/floors.json'); e = next(e for f in P['floors'] if f['id'] == 'K-21' for e in f['elements'] if e['id'] == 'GW4')
    e['rings'] = [ring]; e['axis'] = [itm(R[1], (R[2] + R[3]) / 2), itm(R[0], (R[2] + R[3]) / 2)]; e['length_m'] = r3((R[1] - R[0]) / 100); e['area_m2'] = r3(A); e['volume_m3'] = r3(A * e['height_m']); e['note'] = w['note']
    for r in e['rebar']:
        if r.get('ratio'): r['volume_m3'] = e['volume_m3']; r['kg'] = round(e['volume_m3'] * r['ratioKgM3'], 1)
    for f in P['floors']: f['rebarKg'] = round(sum(r.get('kg') or 0 for e in f['elements'] for r in e['rebar']), 1)
    save('data/plans/floors.json', P)
    # the block walls: BK-G47 is this concrete; BK-G42 starts at its north face
    D = J('data/architecture/blocks.json'); CFG = J('data/config/blocks.json'); BL, BH = D['block']['length_m'], D['block']['height_m']
    D['walls'] = [b for b in D['walls'] if b['id'] != 'BK-G47']; b = next(b for b in D['walls'] if b['id'] == 'BK-G42')
    q = C.itm2cm(*b['axisITM'][0]); d = r3((R[3] - q[1]) / 100); b['axisITM'][0] = itm(q[0], R[3]); b['length_m'] = r3(b['length_m'] - d); b['bond']['p0'] = r3(b['bond']['p0'] + b['bond']['sign'] * d)
    for k in ('openings', 'lintels', 'voids', 'segments'):
        for o in b.get(k, []): o['s0'], o['s1'] = r3(max(0, o['s0'] - d)), r3(o['s1'] - d)
    n = lambda g: BK.count_blocks(b['length_m'], b['bottomRel'], b['topRel'], b['openings'] + b.get('lintels', []) + b.get('voids', []), BL, BH, {**b['bond'], 'g': g}, b['courseDatum'])[1]
    b['bond']['g'] = min((n(i / 100), i / 100) for i in range(round(BL * 100)))[1]
    b['blocksFull'], b['blocksCut'], b['courses'], a = BK.count_blocks(b['length_m'], b['bottomRel'], b['topRel'], b['openings'] + b.get('lintels', []) + b.get('voids', []), BL, BH, b['bond'], b['courseDatum'])
    b['area_m2'] = r3(a); b['bonding'] = BK.bonding_q(b, BL, BH, CFG['bonding']); quantities(D); save('data/architecture/blocks.json', D)
    print('GW4', e['length_m'], 'm, BK-G47 out, BK-G42', b['length_m'])


def pillar_footing():
    """23.12.2026 (Avihai: "why does the electric pillar have a footing inside it"): K-400 does not show the pillar at all – PF1 (west wall
    footing) and pile 115 run through its place at -0.80…-0.60, 55 cm above the trash-room floor (= the street, 279.35). In the pillar the
    footing steps down so that its top is the street level, same section; the pile head follows. A proposal for the engineer (OC-19)."""
    PM = J('data/structure/perimeter.json'); PL = J('data/structure/piles.json'); T = J('data/structure/stairs.json')['pillar']; fl = T['bottomRel']
    hull = max((Polygon(r).buffer(0) for r in T['wallsITM']), key=lambda g: g.area).convex_hull
    f = next(f for f in PM['footings'] if f['id'] == 'PF1'); w = next(w for w in PM['walls'] if w['id'] == 'PW1'); q = next(p for p in PL['piles'] if p['id'] == '115')
    # the north face of the pillar: the edge of its outline farthest to the north
    e = list(hull.exterior.coords); n = max(e, key=lambda c: c[1]); i = [c for c in e[:-1]].index(n); nb = max((e[i - 1], e[i + 1]), key=lambda c: math.dist(c, n) if c[0] > n[0] else 0)
    d = [(nb[k] - n[k]) / math.dist(nb, n) for k in (0, 1)]; at = lambda s, v: (n[0] + d[0] * s + d[1] * v, n[1] + d[1] * s - d[0] * v)
    half = Polygon([at(-5, 0), at(5, 0), at(5, 6), at(-5, 6)]); src = 'הצעה (OC-19): ראש היסוד בגובה הרחוב 279.35 – '
    for x, lo, hi in ((f, r3(fl - f['thickness_m']), fl), (w, fl, w['topRel'])):
        c = Polygon(x['ringITM']).buffer(0).intersection(half); c = max(getattr(c, 'geoms', [c]), key=lambda g: g.area)
        x['stepDown'] = dict(ringITM=[[r3(a), r3(b)] for a, b in list(c.exterior.coords)[:-1]], bottomRel=lo, topRel=hi, status='provisional', source=src + 'data/structure/stairs.json pillar.bottomRel')
    f['note'] = 'בתוך הפילר היסוד יורד 55 ס"מ (‎-1.35…‎-1.15), כדי שראשו יהיה בגובה הרחוב. ב-K-400 הוא עובר שם ב-‎-0.80…‎-0.60, כי הפילר לא מופיע בגיליון. זמני – לאישור הקונסטרוקטור (OC-19).'
    if 'sheetHeadRel' not in q: q['sheetHeadRel'] = q['headRel']
    q['headRel'] = f['stepDown']['bottomRel']; q['tipRel'] = r3(q['headRel'] - q['length_m']); q['headNote'] = 'K-400: ראש ‎-0.80. הונמך עם יסוד החומה בתוך הפילר (OC-19) – זמני, לאישור הקונסטרוקטור.'
    save('data/structure/perimeter.json', PM); save('data/structure/piles.json', PL); print('PF1 / pile 115 in the pillar', f['stepDown']['bottomRel'], f['stepDown']['topRel'], round(Polygon(f['stepDown']['ringITM']).area, 2), 'm2')


def yard_step():
    """23.12.2026 (Avihai): the step between the parking and the east yard. K-21 names the 29 cm strip next to B-52 "מדרגה" and puts the
    O.K=-0.31 D=25 tag on it – it is poured with the yard GS6; the model had it on the house slab GS1 (-0.15), 16 cm too high."""
    X0, X1, Y0, Y1 = 1872.6, 2198.0, 680.1, 708.7
    G = J('data/structure/floor-ground.json'); S = {x['id']: x for x in G['slab']}; ring = lambda P: [[r3(a), r3(b)] for a, b in list(P.exterior.coords)[:-1]]
    a, b = (Polygon(S[i]['footprintITM'], S[i].get('holesITM') or []) for i in ('GS1', 'GS6'))
    st = a.intersection(Polygon([itm(X0, Y0 - .3), itm(X1, Y0 - .3), itm(X1, Y1 + .3), itm(X0, Y1 + .3)]))
    st = max(getattr(st, 'geoms', [st]), key=lambda g: g.area)
    if st.area < 0.5: return print('yard step: already with GS6')
    a = a.difference(st.buffer(0.001, join_style=2)).buffer(-0.002, join_style=2).buffer(0.002, join_style=2)
    b = b.union(st).buffer(0.004, join_style=2).buffer(-0.004, join_style=2).simplify(0.002)
    if a.geom_type != 'Polygon' or b.geom_type != 'Polygon': raise SystemExit('yard step: the outlines do not close')
    for i, P, n in (('GS1', a, 'הרצועה ליד B-52 (המדרגה לחצר המזרחית) עברה ל-GS6 (23.12.2026).'), ('GS6', b, 'כולל המדרגה ליד B-52: ב-K-21 הרצועה (29 ס"מ) נקראת "מדרגה" ועליה התגית O.K=-0.31 D=25 – נוצקת עם החצר (הערת אביחי 23.12.2026).')):
        S[i]['footprintITM'] = ring(P); S[i]['holesITM'] = [[[r3(x), r3(y)] for x, y in list(h.coords)[:-1]] for h in P.interiors]; S[i]['area_m2'] = r3(P.area); S[i]['note'] += ' ' + n
    for p in G['underSlab']['pieces']:      # lean concrete / void formers of the strip: under the yard slab
        if p['on'] == 'GS1' and Polygon(p['footprintITM']).intersection(st).area > 0.9 * Polygon(p['footprintITM']).area: p.update(on='GS6', zone=S['GS6']['zone'], topRel=S['GS6']['bottomRel'])
    save('data/structure/floor-ground.json', G)
    P = J('data/plans/floors.json'); f = next(f for f in P['floors'] if f['id'] == 'K-21')
    for e in f['elements']:
        if e['id'] in ('GS1', 'GS6') and e['kind'] == 'slab':
            s = S[e['id']]; e['ring'] = s['footprintITM']; e['holes'] = s['holesITM']; e['area_m2'] = s['area_m2']; e['volume_m3'] = r3(s['area_m2'] * s['thickness_m'])
    save('data/plans/floors.json', P); print('yard step', r3(st.area), 'm2 GS1 -> GS6')


if __name__ == '__main__':
    if sys.argv[1:] == ['yard']: mamad_wall(); yard_step(); pillar_footing(); sys.exit()
    if sys.argv[1:] == ['notches']: notches(); sys.exit()
    walls(); slabs(); m = beams(); blocks(); plans(m); notches(); mamad_wall(); yard_step(); pillar_footing()
