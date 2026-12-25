#!/usr/bin/env python3
"""A 3D Builds design into the house model, on the walls and beams of the model of today (tools/design/inputs.json: what comes in and how it is grouped).
  python3 tools/design/pack_design.py <pergola | tvwall> <built.json>   (export of the design; its text sources: tools/design/<name>-3d/)
  python3 tools/design/pack_design.py --check                           the places and the findings again
Design axes in mm. Every group has its own place: origin, x and y directions in ITM, and the level of the design's z = 0. One shape is kept once, with a list of places."""
import base64, json, math, os, re, struct, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); load = lambda p: json.load(open(os.path.join(R, p)))
IN = load('tools/design/inputs.json'); PT = load('data/electrical/points.json'); O, U, V = (PT['frame'][k] for k in ('origin', 'u', 'v')); H0 = load('data/site/origin.json')['H0']
loc = lambda p: ((p[0] - O[0]) * V[0] + (p[1] - O[1]) * V[1], (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1])
itm = lambda v, u: [round(O[0] + v * V[0] + u * U[0], 4), round(O[1] + v * V[1] + u * U[1], 4)]
near = lambda a, b, what, tol=.012: abs(a - b) <= tol or sys.exit(f'{what}: design {a:.3f}, model {b:.3f}')

def pergola():
    B = {b['id']: b for b in load('data/structure/floor-ground.json')['ceiling']['beams']}; ax = lambda i, k: sum(loc(p)[k] for p in B[i]['axisITM']) / 2; half = lambda i: B[i]['width_m'] / 2
    v0, u0, u1, z0 = ax('B-29', 0) + half('B-29'), ax('B-28', 1) + half('B-28'), ax('B-30', 1) - half('B-30'), B['B-28']['bottomRel']
    near(3.100, u1 - u0, 'the opening between B-28 and B-30'); near(B['B-30']['bottomRel'], z0, 'the undersides')
    S = {s['id']: s for s in load('data/architecture/pergola.json')['sets']}; near(z0 + .340, S['PG']['bottomRel'], 'underside of the slats'); near(z0 + .400, S['PG']['topRel'], 'top of the slats')
    q = {w['id']: [loc(p) for p in w['footprintITM']] for w in load('data/structure/floor-roof.json')['walls'] if w['id'] in ('RW1', 'RW8', 'RW9')}   # the walls around the opening above the balcony
    vb, va, a, b = min(p[0] for p in q['RW8']), max(p[0] for p in q['RW1'] if p[0] < 1 and p[1] > 4.4), max(p[1] for p in q['RW1'] if p[0] > 5), min(p[1] for p in q['RW9'])
    near(4.860, vb - va, 'the length of the opening of the balcony'); near(1.027, b - a, 'the width of the opening of the balcony'); rib = min(loc(p)[0] for r in S['PL']['ribs'] for p in r)
    F = [{'id': 'ribs', 'text': f'האדריכל מצייר {len(S["PG"]["ribs"])} צלעות ליד הבריכה ו-{len(S["PL"]["ribs"])} מעל המרפסת. בעיצוב השלבים צפופים יותר, כל 10 ס"מ. הצלעות של האדריכל חוזרות כשמכבים את השכבה הזאת. לאישור אדריכל.', 'not': 'PP-FANS'},
         {'id': 'balcony', 'text': f'הצלעות של האדריכל מתחילות {round((va - rib) * 100)} ס"מ בתוך הקיר הצדדי. הפרגולה כאן לפי הפתח בבטון. לאישור אדריכל.', 'only': 'PP-BALCONY'},
         {'id': 'anchors', 'text': 'לא מופיע בתוכניות הקונסטרוקטור. העיגון לקורות הבטון ומשקל המאווררים: לאישור קונסטרוקטור.'}]
    lights = [p['id'] for p in PT['points'] if v0 < loc(p['ITM'])[0] < v0 + 6.2 and u0 < loc(p['ITM'])[1] < u1 and 3 < p['H'] - H0 < 4.1]
    if lights: F.append({'id': 'electric', 'text': f'נקודות החשמל של הפרגולה במודל ({", ".join(lights)}) הוצעו לפני העיצוב. לתאם את המקום עם המאווררים והספוטים.', 'only': 'PP-FANS'})
    at = lambda v, u, z: {'originITM': itm(v, u), 'z0Rel': round(z, 3), 'xDir': V, 'yDir': U}
    return {'pool': at(v0, u0, z0), 'balcony': at((va + vb) / 2 - 3.030, (a + b) / 2 + 1.587, S['PL']['bottomRel'] - .340)}, F

def tvwall():
    ring = [loc(p) for p in next(r for r in load('data/architecture/rooms.json')['rooms'] if r['key'] == 'ground@179599.75,576240.00')['ringITM']]
    vw, un = max(p[0] for p in ring), max(p[1] for p in ring if p[0] > max(q[0] for q in ring) - .01); us = min(p[1] for p in ring if p[0] > vw - .01); near(7.750, un - us, 'the length of the wall')
    W = {o['id']: o for o in load('data/architecture/openings.json')['openings']}
    for i in ('G20', 'F09'):
        u = un - loc(W[i]['centerITM'])[1]; near(6.092, u - W[i]['width_m'] / 2, i); near(7.342, u + W[i]['width_m'] / 2, i)
    out = [p['id'] for p in PT['points'] if abs(loc(p['ITM'])[0] - vw) < .12 and .1 < un - loc(p['ITM'])[1] < 6 and p['H'] - H0 < 2.5]
    F = [{'id': 'final', 'text': 'הגימור הסופי והדגם של הטלוויזיה לא נבחרו. מודדים אחרי טיח וריצוף, לפני הזמנה (#365, #368).'},
         {'id': 'anchors', 'text': 'לוחות עד 28 ק"ג בגובה 6.5 מ\' וטלוויזיה של כ-63 ק"ג. העוגנים לבטון ולאיטונג: לאישור קונסטרוקטור (#367).', 'not': 'TV-CONSOLE'},
         {'id': 'pipes', 'text': 'צינורות אנכיים בקיר, 3.55, 3.74 ו-4.68 מ\' מהפינה. לא קודחים שם (#366).', 'only': 'TV-PANELS'}]
    if out: F.append({'id': 'electric', 'text': f'{len(out)} נקודות חשמל על הקיר מתחת לחיפוי ({", ".join(out)}). צריך להוציא אותן קדימה או להזיז אותן.', 'only': 'TV-PANELS'})
    return {'wall': {'originITM': itm(vw, un), 'z0Rel': 0.0, 'xDir': [-U[0], -U[1]], 'yDir': V}}, F
PLACE = {'pergola': pergola, 'tvwall': tvwall}

def build(name, src):
    K, places, shapes, used, groups = IN[name], PLACE[name]()[0], [], {}, {}; b64 = lambda f, a: base64.b64encode(struct.pack(f'<{len(a)}{f}', *a)).decode()
    for b in src['bodies']:
        pid = re.sub(r'\[\d+\]', '', b['id'].split('#')[1])
        if any(re.search(x, pid) for x in K['skip']): continue
        g = next((q for q in K['groups'] if any(re.search(x, pid) for x in q['parts'])), None) or sys.exit(f'no group for {pid}')
        s, m = src['shapes'][b['shape']], b['matrix']; un = lambda k, f: struct.unpack(f'<{len(base64.b64decode(s[k])) // 4}{f}', base64.b64decode(s[k]))
        if b['shape'] not in used:
            P, N, I = [round(v * 10) for v in un('positions', 'f')], [round(max(-1, min(1, v)) * 127) for v in un('normals', 'f')], un('indices', 'I')
            off = [min(P[i::3]) for i in range(3)]; P = [v - off[i % 3] for i, v in enumerate(P)]; assert max(P) < 65536 and len(P) // 3 < 65536
            used[b['shape']] = len(shapes); shapes.append({'at': off, 'size': [max(P[i::3]) for i in range(3)], 'pos': b64('H', P), 'nrm': b64('b', N), 'idx': b64('H', I)})
        k = used[b['shape']]; sh = shapes[k]; pts = [[sum(m[c * 4 + r] * (sh['at'][c] + (sh['size'][c] if i >> c & 1 else 0)) / 10 for c in range(3)) + m[12 + r] for r in range(3)] for i in range(8)]
        G = groups.setdefault(g['id'], {'id': g['id'], 'floor': g['floor'], 'name': g['name'], 'place': g['at'], 'n': 0, 'p': [], 'sets': {}}); G['p'] += pts; G['n'] += bool(g.get('count') and re.search(g['count'], pid))
        G['sets'].setdefault((k, K['look'][b['color']], b['color']), []).append([round(m[c * 4 + r], 5) for c in range(3) for r in range(3)] + [round(m[12 + r], 1) for r in range(3)])
    for g in K['groups']:
        G = groups[g['id']]; p = G.pop('p'); n = G.pop('n'); lo, hi = [min(q[i] for q in p) for i in range(3)], [max(q[i] for q in p) for i in range(3)]; z = places[g['at']]['z0Rel']
        G['size_m'] = [round((hi[i] - lo[i]) / 1000, 3) for i in range(3)]; G['bottomRel'], G['topRel'] = round(z + lo[2] / 1000, 3), round(z + hi[2] / 1000, 3); G['rows'] = [[a, t.replace('{n}', str(n))] for a, t in g['rows']]
        G['sets'] = [{'shape': k, 'look': l, 'color': c, 'places': q} for (k, l, c), q in G['sets'].items()]
    return shapes, [groups[g['id']] for g in K['groups']]

if __name__ == '__main__':
    if sys.argv[1] == '--check':
        bad = [n for n, f in PLACE.items() for d in [load(IN[n]['out'])] for p, F in [f()] if d['places'] != json.loads(json.dumps(p)) or d['findings'] != F]; print('designs', 'ok' if not bad else f'CHANGED: {bad}, run pack_design.py again'); sys.exit(bool(bad))
    name = sys.argv[1]; K = IN[name]; places, F = PLACE[name](); shapes, G = build(name, json.load(open(sys.argv[2])))
    json.dump({'_doc': K['title'] + '. נוצר ע"י tools/design/pack_design.py – לא לערוך ידנית.', 'status': 'provisional', 'source': K['source'], 'note': K['note'], 'unit_m': .0001, **{k: K[k] for k in ('layer', 'system', 'stage', 'step', 'kind', 'over') if k in K},
               'places': places, 'findings': F, 'groups': G, 'shapes': shapes}, open(os.path.join(R, K['out']), 'w'), ensure_ascii=False, separators=(',', ':'))
    tri = sum(len(p['places']) * len(base64.b64decode(shapes[p['shape']]['idx'])) // 6 for g in G for p in g['sets'])
    print(name, len(shapes), 'shapes', tri, 'triangles', os.path.getsize(os.path.join(R, K['out'])) // 1024, 'KB', places); [print(g['id'], g['size_m'], g['bottomRel'], g['topRel'], g['rows']) for g in G]; [print('-', f['text']) for f in F]
