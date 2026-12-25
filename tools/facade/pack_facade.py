#!/usr/bin/env python3
"""The wood-look aluminium slats of the front from their 3D Builds design into the house model: data/architecture/facade.json.
  python3 tools/facade/pack_facade.py <built.json>   (export of the design; its text sources: tools/facade/3d/)
  python3 tools/facade/pack_facade.py --check        the place and the findings again, against the model of today
Design axes in mm: x along the front, y into the house, z up from the 0.00 of the house. The place comes from column C9 of the model, not from the design.
One shape is kept once, with a list of places (repeated slats). What comes in and how it is grouped: facade-inputs.json."""
import base64, json, os, re, struct, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); load = lambda p: json.load(open(os.path.join(R, p)))
K = load('tools/facade/facade-inputs.json'); D = K['design']; OUT = 'data/architecture/facade.json'
H0 = load('data/site/origin.json')['H0']; PT = load('data/electrical/points.json'); O, U, V = (PT['frame'][k] for k in ('origin', 'u', 'v'))
loc = lambda p: ((p[0] - O[0]) * V[0] + (p[1] - O[1]) * V[1], (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1])
itm = lambda x, y: [round(O[0] + x * V[0] + y * U[0], 4), round(O[1] + x * V[1] + y * U[1], 4)]
cm = lambda m: f'{round(m * 100, 1):g} ס"מ'

def place():
    c = next(e for e in load('data/structure/floor-ground.json')['columns'] if e['id'] == D['column']); r = [loc(p) for p in c['footprintITM']]
    x0, x1, y0 = min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r); assert abs(x1 - x0 - D['columnWidth_mm'] / 1000) < .01, ('the column is not the column of the design', x1 - x0)
    return x0 - D['columnCorner_mm'][0] / 1000, y0 - D['columnCorner_mm'][1] / 1000

def deviations(x0):
    out = []
    for o in load('data/architecture/openings.json')['openings']:
        q = D['openings'].get(o['id'])
        if q: c, a, b = loc(o['centerITM'])[0] - x0, *(v / 1000 for v in q['x_mm']); out.append({'id': o['id'], 'design': [a, b], 'model': [round(c - o['width_m'] / 2, 3), round(c + o['width_m'] / 2, 3)], 'dev': round((a + b) / 2 - c, 3), 'head': o['headRel']})
    assert len(out) == len(D['openings']) and all(abs(o['dev']) < .03 for o in out), out
    return out

def findings(x0, y0, boxes):
    out = []; add = lambda i, t, only=None: out.append({'id': i, 'text': t, **({'only': only} if only else {})}); door = next(o for o in deviations(x0) if o['id'] == 'G01')
    if abs(door['head'] - D['openings']['G01']['head_mm'] / 1000) > .01: add('door', f'דלת הכניסה: בעיצוב גובה {D["openings"]["G01"]["head_mm"] / 1000:.2f}, במודל {door["head"]:.2f} (זמני, אין גובה בתוכניות, #68). הסרגלים ממשיכים מעל הדלת של המודל.', 'FC-DOOR')
    hit = []
    for p in PT['points']:
        x, y = loc(p['ITM']); x -= x0; y -= y0; z = p['H'] - H0
        if p['id'].startswith('X-') and p['role'] == 'wallLight' and any(lo[0] - .05 < x < hi[0] + .05 and lo[1] - .02 < y < hi[1] + 1.7 and lo[2] < z < hi[2] for lo, hi in boxes.values()): hit.append(p['id'])
    if hit: add('lights', f'{len(hit)} גופי תאורה על הקיר נמצאים מאחורי הסרגלים ({", ".join(hit)}). צריך להזיז אותם או להוציא אותם קדימה.')
    add('screen', 'המסך מעל החניה תלוי על זרועות של 1.44 מ\' מהקיר, בערך 720 ק"ג, בלי עמוד עד הבטון. לא לבנות ככה: קונסטרוקטור צריך לתכנן עיגון לקורות הבטון.', 'FC-SCREEN')
    add('anchors', 'העוגנים בקיר הכניסה קצרים מדי לבלוק איטונג. סוג העוגן ואורכו: קונסטרוקטור וספק העוגנים.', 'FC-ENTRY')
    add('fire', 'צריך שכבה לא דליקה מאחורי הסרגלים והארקה למסגרת המתכת. לבדיקת יועץ בטיחות אש וחשמלאי.')
    add('size', 'לא נמצא ספק בארץ לסרגל 40/10. הקרוב ביותר שנמכר: 40/20.')
    return out

def build(src):
    S, shapes, used, groups, boxes = K['skip'], [], {}, {}, {}; b64 = lambda f, a: base64.b64encode(struct.pack(f'<{len(a)}{f}', *a)).decode()
    for b in src['bodies']:
        pid = re.sub(r'\[\d+\]', '', b['id'].split('#')[1])
        if pid in S['parts'] or (pid not in S['keep'] and any(pid.endswith(e) for e in S['endings'])): continue
        g = next(q for q in K['groups'] if any(pid.startswith(x) for x in q['parts']) and not any(pid.startswith(x) for x in q.get('but', [])))
        s, m = src['shapes'][b['shape']], b['matrix']
        if b['shape'] not in used:
            un = lambda k, f: struct.unpack(f'<{len(base64.b64decode(s[k])) // 4}{f}', base64.b64decode(s[k])); P, N, I = [round(v * 10) for v in un('positions', 'f')], [round(max(-1, min(1, v)) * 127) for v in un('normals', 'f')], un('indices', 'I')
            off = [min(P[i::3]) for i in range(3)]; P = [v - off[i % 3] for i, v in enumerate(P)]; assert max(P) < 65536 and len(P) // 3 < 65536
            used[b['shape']] = len(shapes); shapes.append({'at': off, 'size': [max(P[i::3]) for i in range(3)], 'pos': b64('H', P), 'nrm': b64('b', N), 'idx': b64('H', I)})
        k = used[b['shape']]; sh = shapes[k]; pts = [[sum(m[c * 4 + r] * (sh['at'][c] + (sh['size'][c] if i >> c & 1 else 0)) / 10 for c in range(3)) + m[12 + r] for r in range(3)] for i in range(8)]
        lo, hi = [min(p[r] for p in pts) for r in range(3)], [max(p[r] for p in pts) for r in range(3)]
        fl = g.get('floor') or ('ground' if (lo[2] + hi[2]) / 2 < D['split_mm'] else 'first'); gid = g['id'] + ('' if g.get('floor') or g['id'] == 'FC-DOOR' else '-G' if fl == 'ground' else '-F')
        G = groups.setdefault(gid, {'id': gid, 'floor': fl, 'name': g['name'] + ('' if gid == g['id'] else ', קומת קרקע' if fl == 'ground' else ", קומה א'"), 'slats': 0, 'lo': [1e9] * 3, 'hi': [-1e9] * 3, 'sets': {}})
        G['slats'] += pid in g['slats']; G['lo'] = [min(a, c) for a, c in zip(G['lo'], lo)]; G['hi'] = [max(a, c) for a, c in zip(G['hi'], hi)]
        look = next((n for n, c in K['look'].items() if b['color'] in c), 'carrier')
        G['sets'].setdefault((k, look, b['color']), []).append([round(m[c * 4 + r], 5) for c in range(3) for r in range(3)] + [round(m[12 + r], 1) for r in range(3)])
    for G in groups.values():
        lo, hi = G.pop('lo'), G.pop('hi'); boxes[G['id']] = ([round(v / 1000, 3) for v in lo], [round(v / 1000, 3) for v in hi]); G['size_m'] = [round((hi[i] - lo[i]) / 1000, 3) for i in range(3)]; G['bottomRel'], G['topRel'] = round(lo[2] / 1000, 3), round(hi[2] / 1000, 3)
        G['sets'] = [{'shape': k, 'look': l, 'color': c, 'places': p} for (k, l, c), p in G['sets'].items()]
    return shapes, list(groups.values()), boxes

if __name__ == '__main__':
    x0, y0 = place()
    if sys.argv[1] == '--check':
        d = load(OUT); ok = d['originITM'] == itm(x0, y0) and d['findings'] == findings(x0, y0, d['boxes']) and d['openings'] == deviations(x0); print('facade', 'ok' if ok else 'CHANGED: run pack_facade.py again'); sys.exit(not ok)
    shapes, G, boxes = build(json.load(open(sys.argv[1]))); F = findings(x0, y0, boxes)
    json.dump({'_doc': 'חיפוי סרגלי אלומיניום דמוי עץ בחזית, מהעיצוב ב-3D Builds. נוצר ע"י tools/facade/pack_facade.py – לא לערוך ידנית.', 'status': 'provisional', 'source': K['source'], 'unit_m': .0001, 'originITM': itm(x0, y0), 'xDir': V, 'yDir': U,
               'openings': deviations(x0), 'findings': F, 'boxes': boxes, 'groups': G, 'shapes': shapes}, open(os.path.join(R, OUT), 'w'), ensure_ascii=False, separators=(',', ':'))
    tri = sum(len(p['places']) * len(base64.b64decode(shapes[p['shape']]['idx'])) // 6 for g in G for p in g['sets'])
    print(len(shapes), 'shapes', tri, 'triangles', os.path.getsize(os.path.join(R, OUT)) // 1024, 'KB'); [print(g['id'], g['floor'], g['slats'], g['size_m'], g['bottomRel'], g['topRel'], len(g['sets'])) for g in G]; [print('-', f['text']) for f in F]; [print(o) for o in deviations(x0)]
