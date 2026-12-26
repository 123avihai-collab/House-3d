#!/usr/bin/env python3
"""A 3D Builds design into the house model, on the walls and beams of the model of today (tools/design/inputs.json: what comes in and how it is grouped).
  python3 tools/design/pack_design.py <pergola | tvwall | poolcover | gratings | furniture | closets | carport> <built.json>   (export of the design; its text sources: tools/design/<name>-3d/)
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
    F = [{'id': 'final', 'text': 'המידות הן הצעה. האבן והדגם של הטלוויזיה לא הוזמנו. מודדים אחרי טיח וריצוף, לפני הזמנה (#365, #368).'},
         {'id': 'anchors', 'text': 'לוחות אבן שלמים של כ-52 ק"ג עד גובה 6.5 מ\' וטלוויזיה של כ-63 ק"ג. שלד הפלדה, הרגליים, העוגנים והקליפסים של האבן: לאישור קונסטרוקטור (#367).', 'only': ['TV-PANELS', 'TV-SCREEN']},
         {'id': 'pipes', 'text': 'צינורות אנכיים בקיר, 3.55, 3.74 ו-4.68 מ\' מהפינה. לא קודחים שם (#366).', 'only': 'TV-PANELS'},
         {'id': 'curtain', 'text': 'הכיס עמוק 30 ס"מ. וילון אחד לכל הזכוכית תופס מקופל כ-60 עד 90 ס"מ, שניים שנפתחים מהאמצע כ-30 עד 45 כל אחד. הערכה, לפי ספק הווילון (#398).', 'only': 'TV-CURTAIN'}]
    if out: F.append({'id': 'electric', 'text': f'{len(out)} נקודות חשמל על הקיר, מאחורי הקיר הבולט או המזנון ({", ".join(out)}). צריך להוציא אותן קדימה או להזיז אותן.', 'only': 'TV-PANELS'})
    return {'wall': {'originITM': itm(vw, un), 'z0Rel': 0.0, 'xDir': [-U[0], -U[1]], 'yDir': V}}, F

def box(ring): c = [loc(p) for p in ring]; return min(p[0] for p in c), max(p[0] for p in c), min(p[1] for p in c), max(p[1] for p in c)
room = lambda k: next(r for r in load('data/architecture/rooms.json')['rooms'] if r['key'] == k)['ringITM']
at = lambda v, u, z, turn=1: {'originITM': itm(v, u), 'z0Rel': round(z, 3), 'xDir': [turn * i for i in V], 'yDir': [turn * i for i in U]}
opening = lambda i: next((loc(o['centerITM']) + (o['width_m'], o['sillRel'])) for o in load('data/architecture/openings.json')['openings'] if o['id'] == i)

def poolcover():
    P = load('data/structure/pool.json'); a, b, c, d = box(P['pool']['outerITM']); p, q, r, s = box(P['channel']['innerITM']); v, u, C = (a + b) / 2, (c + d) / 2, P['channel']
    near(4.650, p - v, 'near side of the pit'); near(5.098, q - v, 'far side of the pit'); near(-2.769, r - u, 'south end of the pit'); near(2.094, s - u, 'north end of the pit'); near(8.4, b - a, 'the pool'); near(3.692, d - c, 'the pool')
    X = next(c for c in load('data/changes/owner-changes.json')['changes'] if c['id'] == 'OC-18')['poolChannel']; deep = X['lidThickness_m'] + X['clearUnderLid_m']; near(.460, deep, 'depth of the pit, OC-18', .001)
    return {'pool': at(v, u, C['top'] - H0)}, [{'id': 'pit', 'text': f'המנגנון מתאים רק לפיר העמוק של OC-18 ({deep * 100:.0f} ס"מ מהסיפון). בפיר שבתוכניות ({(C["top"] - C["floor"]) * 100:.0f} ס"מ) הוא נכנס {(deep - C["top"] + C["floor"]) * 100:.0f} ס"מ לתוך הרצפה. לאישור אדריכל וקונסטרוקטור.', 'only': 'PC-DRIVE'},
        {'id': 'rails', 'text': 'בצד הצפוני הפיר נגמר בקו התעלה, ולכן המסילות על קירות הבריכה והקופינג נשאר כ-16 ס"מ. לאישור הספק (#382).', 'only': 'PC-RAILS'},
        {'id': 'power', 'text': 'יחידת הכוח קרובה לבריכה, והשרוול והניקוז עוברים בבור האיזון. לאישור חשמלאי בריכות וקונסטרוקטור (#382).', 'only': 'PC-POWER'},
        {'id': 'supplier', 'text': 'עיצוב, לא דגם של ספק. התקן, המידות ומי נושא את המשקל: לפי הספק.'}]

def gratings():
    y = room('unit@179591.00,576245.00'); a, _, c, d = box(y); b = max(p[0] for p in map(loc, y) if p[1] < c + .5); e, f, g, h = box(room('unit@179591.50,576247.50')); near(1.499, b - a, 'yard B'); near(3.359, d - c, 'yard B'); near(.632, f - e, 'yard A'); near(3.579, g - c, 'yard A'); near(6.115, h - c, 'yard A')
    p, q, r, s = box(room('unit@179594.75,576235.50')); near(1.776, q - p, 'yard C'); near(.836, s - r, 'yard C'); w = opening('U02')[0]; near(4.2955, w - (q - 4.776), 'window U02')
    return {'ab': at(a, c, -.15), 'c': at(q - 4.776, s - 1.935, -.15)}, [{'id': 'load', 'text': 'עיצוב, לא תוכנית קונסטרוקטור. העומס, הזוויתנים והעיגון לבטון: לאישור קונסטרוקטור.'},
        {'id': 'escape', 'text': 'פתח המילוט והסולם: לאישור אדריכל ויועץ בטיחות.', 'not': 'GR-A'},
        {'id': 'sill', 'text': 'בחזית קיר המרתף נגמר נמוך, ולכן נוסף סף בטון מזוין. הסף לא מופיע בתוכניות.', 'only': 'GR-SILL'}]

def furniture():
    a, b, c, d = box(room('ground@179596.50,576247.50')); v, u = b - 1.100, c - 4.820; e = box(room('ground@179593.50,576237.50')); m = box(room('ground@179593.25,576243.50')); f = box(room('first@179596.50,576244.25')); g = box(room('first@179595.25,576241.00'))
    for x, y, w in ((-1.220 + v, e[0], 'bedroom'), (2.320 + v, e[1], 'bedroom'), (-3.910 + u, e[2], 'bedroom'), (-.390 + v, m[1], 'mamad'), (4.619 + u, m[3], 'mamad'), (3.040 + v, f[1], 'office'), (6.740 + u, f[3], 'office'), (3.040 + v, g[1], 'front room'), (3.100 + u, g[3], 'front room')): near(x, y, w)
    z = opening('F07')[3]; near(z, opening('F08')[3], 'the first floor')
    return {'ground': at(v, u, 0), 'first': at(v - 5.5, u, z)}, [{'id': 'final', 'text': 'גרסה ראשונה, לא נבחרה סופית. מודדים אחרי טיח וריצוף, לפני הזמנה.'},
        {'id': 'desk', 'text': 'חסר שקע לשולחן ולמקרר של פינת הקפה (#379).', 'only': 'FU-OFFICE'}, {'id': 'air', 'text': 'יציאת האוויר של המזגן מעל המיטה (#380).', 'only': 'FU-PARENTS'}, {'id': 'socket', 'text': 'הארון מכסה את השקע G-MAMAD-01 (#379).', 'only': 'FU-MAMAD'}]

def closets():
    p = [loc(q) for q in room('ground@179596.50,576247.50')]; v, u = min(q[0] for q in p), min(q[1] for q in p if q[0] < -1); G5 = opening('G05'); near(.980, G5[0] - v, 'G05'); near(2.348, min(q[0] for q in p if q[1] > 14 and q[0] > -1) + .023 - v, 'the closet of the parents', .03)
    r, f = [loc(q) for q in room('first@179596.50,576244.25')], [loc(q) for q in room('first@179595.25,576241.00')]; rv, ru, fv, fu = min(q[0] for q in r), min(q[1] for q in r if q[0] < 0), .052, max(q[1] for q in f if q[0] < 0)
    near(2.073, max(q[1] for q in r) - ru, 'rear closet'); near(2.149, fu - min(q[1] for q in f), 'front closet'); near(2.000, fv - min(q[0] for q in f), 'front closet'); near(1.381, opening('F05')[0] - rv, 'F05'); z = opening('F05')[3]; near(z, opening('F06')[3], 'the first floor')
    w = next(w for w in load('data/structure/floor-ground.json')['walls'] if w['id'] == 'GW12'); over = box(w['footprintITM'])[3] - u
    k = lambda vv, uu, x, turn=1: at(vv - turn * x, uu, z, turn)
    return {'parents': at(v, u, 0), 'rear': k(rv, ru, 3.4), 'front': k(fv, fu, 6.4, -1)}, [{'id': 'wall', 'text': f'קיר הבטון GW12 בולט {over * 100:.1f} ס"מ לתוך חדר הארונות, מאחורי שני ארונות. בעיצוב הם עמוקים מדי, צריך לקצר אותם לפני הזמנה.', 'only': 'CL-PARENTS'},
        {'id': 'feed', 'text': 'אין הזנת חשמל ללדים בחדר הזה (#381).', 'not': 'CL-PARENTS'}, {'id': 'socket', 'text': 'השקע נמצא מאחורי הארון (#381).', 'only': 'CL-PARENTS'}, {'id': 'final', 'text': 'גרסה ראשונה, לא נבחרה סופית. סוג העוגן תלוי בקיר, בטון או איטונג. מודדים אחרי טיח, לפני הזמנה.'}]

def carport():
    W = {w['id']: [loc(p) for p in w['ringITM']] for w in load('data/structure/perimeter.json')['walls']}; v, u = W['PW5'][0][0] - 7.366, W['PW5'][0][1] + .604; z = next(w for w in load('data/structure/perimeter.json')['walls'] if w['id'] == 'PW7')['topRel'] - 1.190
    for i, k, x, y in (('PW7', 0, -13.220, -.412), ('PW9', 0, -1.056, -.967), ('PW9', 1, .190, -1.005), ('PW5', 2, 6.524, 6.866)): near(x, W[i][k][0] - v, i); near(y, W[i][k][1] - u, i)
    return {'gate': at(v, u, z)}, [{'id': 'roof', 'text': 'האדריכל מצייר גג סגור. לבקשת אביחי הגג משלבים עם רווחים, ולכן הוא פתוח לגשם. לאישור אדריכל (#363).', 'only': 'CP-ROOF'},
        {'id': 'frame', 'text': 'העמודים עומדים על רצפת החניה, בלי יסוד בתוכניות. הפרופילים, העיגון והחיבור לבית: לאישור קונסטרוקטור (#360, #362).', 'only': 'CP-FRAME'},
        {'id': 'roll', 'text': 'נשארים כ-4 מ"מ פנויים בארגז. היצרן צריך לאשר שהיריעה נכנסת, ושהמנוע מתאים לגשם (#396).', 'only': 'CP-BOX'},
        {'id': 'curtain', 'text': 'סוג השלב, המנוע והעמידה ברוח: לפי הספק (#396).', 'only': 'CP-CURTAIN'},
        {'id': 'air', 'text': 'הדלת סגורה. האוורור רק בחריץ של כ-3 ס"מ מעל ו-4 ס"מ מתחת. לאישור אדריכל (#397).', 'only': 'CP-REFUSE'},
        {'id': 'entry', 'text': 'לוחות סגורים תופסים יותר רוח. העמודים, הצירים והעיגון לחומה: לאישור קונסטרוקטור (#397).', 'only': 'CP-ENTRY'},
        {'id': 'fence', 'text': 'העיגון לראש החומה: לאישור קונסטרוקטור.', 'only': 'CP-FENCE'}]
PLACE = {'carport': carport, 'pergola': pergola, 'tvwall': tvwall, 'poolcover': poolcover, 'gratings': gratings, 'furniture': furniture, 'closets': closets}

def build(name, src):
    K, places, shapes, used, groups = IN[name], PLACE[name]()[0], [], {}, {}; per = K.get('perMm', 10); b64 = lambda f, a: base64.b64encode(struct.pack(f'<{len(a)}{f}', *a)).decode()
    for b in src['bodies']:
        pid = re.sub(r'\[\d+\]', '', b['id'].split('#')[1])
        if any(re.search(x, pid) for x in K['skip']): continue
        g = next((q for q in K['groups'] if any(re.search(x, pid) for x in q['parts'])), None) or sys.exit(f'no group for {pid}')
        s, m = src['shapes'][b['shape']], b['matrix']; un = lambda k, f: struct.unpack(f'<{len(base64.b64decode(s[k])) // 4}{f}', base64.b64decode(s[k]))
        if b['shape'] not in used:
            P, N, I = [round(v * per) for v in un('positions', 'f')], [round(max(-1, min(1, v)) * 127) for v in un('normals', 'f')], un('indices', 'I')
            off = [min(P[i::3]) for i in range(3)]; P = [v - off[i % 3] for i, v in enumerate(P)]; assert max(P) < 65536 and len(P) // 3 < 65536
            used[b['shape']] = len(shapes); shapes.append({'at': off, 'size': [max(P[i::3]) for i in range(3)], 'pos': b64('H', P), 'nrm': b64('b', N), 'idx': b64('H', I)})
        k = used[b['shape']]; sh = shapes[k]; pts = [[sum(m[c * 4 + r] * (sh['at'][c] + (sh['size'][c] if i >> c & 1 else 0)) / per for c in range(3)) + m[12 + r] for r in range(3)] for i in range(8)]
        G = groups.setdefault(g['id'], {'id': g['id'], 'floor': g['floor'], 'name': g['name'], 'place': g['at'], 'n': 0, 'p': [], 'sets': {}}); G['p'] += pts; G['n'] += bool(g.get('count') and re.search(g['count'], pid))
        look = next(((l, c) for x, l, c in K.get('lookOf', []) if re.search(x, pid)), None) or (K['look'].get(b['color']) or sys.exit(f'no look for {pid} {b["color"]}'), b['color'])
        role = next((r for x, r in K.get('roles', []) if re.search(x, pid)), None)
        G['sets'].setdefault((k, *look, role), []).append([round(m[c * 4 + r], 5) for c in range(3) for r in range(3)] + [round(m[12 + r], 1) for r in range(3)])
    for g in K['groups']:
        G = groups[g['id']]; p = G.pop('p'); n = G.pop('n'); lo, hi = [min(q[i] for q in p) for i in range(3)], [max(q[i] for q in p) for i in range(3)]; z = places[g['at']]['z0Rel']
        G['size_m'] = [round((hi[i] - lo[i]) / 1000, 3) for i in range(3)]; G['bottomRel'], G['topRel'] = round(z + lo[2] / 1000, 3), round(z + hi[2] / 1000, 3); G['rows'] = [[a, t.replace('{n}', str(n))] for a, t in g['rows']]
        G['sets'] = [{'shape': k, 'look': l, 'color': c, **({'role': r} if r else {}), 'places': q} for (k, l, c, r), q in G['sets'].items()]
    return shapes, [groups[g['id']] for g in K['groups']]

if __name__ == '__main__':
    if sys.argv[1] == '--check':
        bad = [n for n, f in PLACE.items() for d in [load(IN[n]['out'])] for p, F in [f()] if d['places'] != json.loads(json.dumps(p)) or d['findings'] != F]; print('designs', 'ok' if not bad else f'CHANGED: {bad}, run pack_design.py again'); sys.exit(bool(bad))
    name = sys.argv[1]; K = IN[name]; places, F = PLACE[name](); shapes, G = build(name, json.load(open(sys.argv[2])))
    json.dump({'_doc': K['title'] + '. נוצר ע"י tools/design/pack_design.py – לא לערוך ידנית.', 'status': 'provisional', 'source': K['source'], 'note': K['note'], 'unit_m': .001 / K.get('perMm', 10), **{k: K[k] for k in ('layer', 'system', 'stage', 'step', 'kind', 'over', 'motion', 'slab', 'glow', 'moves') if k in K},
               'places': places, 'findings': F, 'groups': G, 'shapes': shapes}, open(os.path.join(R, K['out']), 'w'), ensure_ascii=False, separators=(',', ':'))
    tri = sum(len(p['places']) * len(base64.b64decode(shapes[p['shape']]['idx'])) // 6 for g in G for p in g['sets'])
    print(name, len(shapes), 'shapes', tri, 'triangles', os.path.getsize(os.path.join(R, K['out'])) // 1024, 'KB', places); [print(g['id'], g['size_m'], g['bottomRel'], g['topRel'], g['rows']) for g in G]; [print('-', f['text']) for f in F]
