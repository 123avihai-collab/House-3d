#!/usr/bin/env python3
"""The kitchen from its 3D Builds design into the house model: data/architecture/kitchen.json.
  python3 tools/kitchen/pack_kitchen.py <built.json>   (export of the design; its text sources: tools/kitchen/3d/)
  python3 tools/kitchen/pack_kitchen.py --check        the place and the findings again, against the model of today
Design axes in mm: x from the cabinet wall into the room, y along it (0 = the window wall, negative away from it), z up from the finished floor.
The place comes from the room ring of the model, not from the design. What comes in and how it is grouped: kitchen-inputs.json."""
import base64, json, os, struct, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); load = lambda p: json.load(open(os.path.join(R, p)))
K = load('tools/kitchen/kitchen-inputs.json'); OUT = 'data/architecture/kitchen.json'
PT = load('data/electrical/points.json'); F = PT['frame']; O, U, V = F['origin'], F['u'], F['v']
loc = lambda p: ((p[0] - O[0]) * V[0] + (p[1] - O[1]) * V[1], (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1])
itm = lambda v, u: [round(O[0] + v * V[0] + u * U[0], 4), round(O[1] + v * V[1] + u * U[1], 4)]
cm = lambda m: f'{round(m * 100, 1):g} ס"מ'

def place():
    ring = [loc(p) for p in next(r for r in load('data/architecture/rooms.json')['rooms'] if r['key'] == K['room'])['ringITM']]
    top = max(u for _, u in ring); v0 = min(v for v, u in ring if top - u < .003)                       # the corner of the cabinet wall and the window wall
    end = max(u for v, u in ring if abs(v - v0) < .003 and u < top - 2 and u > top - 7 and any(abs(u2 - u) < .003 and v2 > v0 + .5 for v2, u2 in ring))   # the short wall beside the fridge
    return v0, top, end

def findings(v0, u0, end, boxes):
    D = K['design']; out = []; L = u0 - end; add = lambda i, t: out.append({'id': i, 'text': t})
    w = next(o for o in load('data/architecture/openings.json')['openings'] if o['floor'] == 'ground' and abs(loc(o['centerITM'])[1] - u0) < .35 and v0 < loc(o['centerITM'])[0] < v0 + 3)
    c = loc(w['centerITM'])[0] - v0; model = (c - w['width_m'] / 2, c + w['width_m'] / 2)
    assert abs(L - D['length_mm'] / 1000) < .005 and all(abs(a - b / 1000) < .005 for a, b in zip(model, D['window_mm'])), ('the room of the design is not the room of the model', L, model)
    if abs(w['sillRel'] - D['windowZ_mm'][0] / 1000) > .01 or abs(w['headRel'] - D['windowZ_mm'][1] / 1000) > .01:
        add('window', f'החלון: בעיצוב מהרצפה עד {D["windowZ_mm"][1] / 1000:.2f}, במודל (לפי ההיתר) מגובה {w["sillRel"]:.2f} עד {w["headRel"]:.2f}. במודל נשאר ההיתר.')
    drop = PT['dropRel']
    if abs(drop - D['ceiling_mm'] / 1000) > .01: add('ceiling', f'הנמכת התקרה: בעיצוב {D["ceiling_mm"] / 1000:.2f}, במודל {drop:.2f}. הארונות (2.40) נמוכים משתיהן.')
    add('plaster', f'הארונות ממלאים בדיוק את כל האורך בין הקירות לפני טיח, {L:.2f} מ\'. הטיח בשני הקצוות יקצר את המקום, ולכן מודדים ומזמינים רק אחרי טיח.')
    s = next(n for n in load('data/plumbing/network.json')['nodes'] if n['id'] == 'SK1@ground'); sv, su = loc((s['E'], s['N'])); b = boxes['sink']; mv, mu = v0 + (b[0][0] + b[1][0]) / 2, u0 + (b[0][1] + b[1][1]) / 2
    if max(abs(mv - sv), abs(mu - su)) > .02: add('sink', f'הכיור: בעיצוב {cm(abs(mv - sv))} קרוב יותר לארונות מאשר בתוכנית האדריכל. לאורך האי הוא באותו מקום ({cm(abs(mu - su))} הפרש).')
    P = {p['id']: p for p in PT['points']}; at = lambda i: loc(P[i]['ITM']); far = []
    for name, pid, part in (('מקרר', 'G-KIT-01', 'fridge'), ('תנור', 'G-KIT-02', 'oven'), ('מיקרוגל', 'G-KIT-03', 'microwave'), ('מדיח', 'G-KIT-04', 'dishwasher')):
        b, u = boxes[part], at(pid)[1] - u0
        if not b[0][1] - .02 <= u <= b[1][1] + .02: far.append(f'{name} ({cm(max(b[0][1] - u, u - b[1][1]))} מחוץ למקום שלו)')
    if far: add('electric', 'נקודות החשמל במודל לפי הריהוט של האדריכל, ולא מתחת למכשירים של העיצוב: ' + ', '.join(far) + '.')
    hid = [p for p in PT['points'] if p['role'] == 'counterSocket' and p['zone'] == 'G-KIT' and any(boxes[q][0][1] <= at(p['id'])[1] - u0 <= boxes[q][1][1] for q in ('pantry', 'oven_case', 'fridge'))]
    if hid: add('sockets', f'{len(hid)} מתוך 4 שקעי משטח העבודה יוצאים מאחורי ארון גבוה או המקרר.')
    if not any(p['zone'] == 'G-KIT' and 'כיריים' in p['label'] for p in PT['points']): add('hob', 'בעיצוב יש כיריים באי. במודל אין להן נקודת חשמל.')
    return out

def build(src):
    parts, boxes, total = [], {}, 0; S = K['skip']
    for b in src['bodies']:
        pid = b['id'].split('#')[1]
        if any(pid == x for x in S['room'] + S['lines']) or any(x in pid for x in S['hidden']): continue
        g = next(q for q in K['groups'] if (pid in q['parts'] if q.get('exact') else any(pid.startswith(x) for x in q['parts'])) and not any(pid in e['parts'] for e in K['groups'] if e.get('exact') and e is not q))
        s, m = src['shapes'][b['shape']], b['matrix']; un = lambda k, f: struct.unpack(f'<{len(base64.b64decode(s[k])) // 4}{f}', base64.b64decode(s[k])); P, N, I = un('positions', 'f'), un('normals', 'f'), un('indices', 'I')
        rot = lambda a, i, t: [sum(m[c * 4 + r] * a[i + c] for c in range(3)) + (m[12 + r] if t else 0) for r in range(3)]
        pos = [round(v * 10) for i in range(0, len(P), 3) for v in rot(P, i, 1)]; nrm = [round(max(-1, min(1, v)) * 127) for i in range(0, len(N), 3) for v in rot(N, i, 0)]; assert max(map(abs, pos)) < 65536 and len(P) // 3 < 65536
        off = [min(pos[i::3]) for i in range(3)]; drop = g.get('lower_mm', 0) * 10; pos = [v - drop if i % 3 == 2 else v for i, v in enumerate(pos)]; off[2] -= drop; pos = [v - off[i % 3] for i, v in enumerate(pos)]; assert max(pos) < 65536   # from the corner of the part, so that 0.1 mm fits in 16 bits
        boxes[pid] = ([v / 10000 for v in off], [(off[i] + max(pos[i::3])) / 10000 for i in range(3)]); total += len(I) // 3
        b64 = lambda f, a: base64.b64encode(struct.pack(f'<{len(a)}{f}', *a)).decode()
        parts.append({'id': pid, 'group': g['id'], 'color': b['color'], 'look': K['partLook'].get(pid) or K['look'].get(b.get('material'), 'paint'), 'at': off, 'pos': b64('H', pos), 'nrm': b64('b', nrm), 'idx': b64('H', I)})
    return parts, boxes, total

if __name__ == '__main__':
    v0, u0, end = place()
    if sys.argv[1] == '--check':
        d = load(OUT); boxes = d['boxes']; f = findings(v0, u0, end, boxes); ok = d['originITM'] == itm(v0, u0) and f == d['findings']; print('kitchen', 'ok' if ok else 'CHANGED: run pack_kitchen.py again'); sys.exit(not ok)
    parts, boxes, n = build(json.load(open(sys.argv[1]))); G = []
    for g in K['groups']:
        L = [boxes[p['id']] for p in parts if p['group'] == g['id']]; lo, hi = [min(b[0][i] for b in L) for i in range(3)], [max(b[1][i] for b in L) for i in range(3)]
        G.append({'id': g['id'], 'name': g['name'], 'size_m': [round(hi[i] - lo[i], 3) for i in (1, 0, 2)], 'bottomRel': round(lo[2], 3), 'topRel': round(hi[2], 3), 'rows': g.get('rows', []), **({'layer': g['layer']} if 'layer' in g else {})})
    json.dump({'_doc': 'המטבח של קומת הקרקע, מהעיצוב ב-3D Builds. נוצר ע"י tools/kitchen/pack_kitchen.py – לא לערוך ידנית.', 'status': 'provisional', 'source': K['source'], 'floor': 'ground', 'unit_m': .0001, 'originITM': itm(v0, u0), 'xDir': V, 'yDir': U,
               'groups': G, 'findings': findings(v0, u0, end, boxes), 'boxes': boxes, 'parts': parts}, open(os.path.join(R, OUT), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(parts), 'parts', n, 'triangles', os.path.getsize(os.path.join(R, OUT)) // 1024, 'KB'); [print(g['id'], g['size_m'], g['bottomRel'], g['topRel']) for g in G]; [print('-', f['text']) for f in findings(v0, u0, end, boxes)]
