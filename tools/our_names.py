#!/usr/bin/env python3
"""Our names for structure elements that have no name on the constructor's sheets (Avihai 11.12.2026).

Avihai: "ללא שם, אבל אנחנו כן נמצא לו שם אם לא קיים לו שם בגיליון. ונדע להכווין אליו."
The model's internal ids (GW17, FS1, BW2, PF3 ...) are not shown to him anymore. An element with a name on its sheet
(wall W8, beam B-31, column C5) keeps that name. Every other element gets a name of ours built only from the plans:
  sheet · type + section · location     e.g. "K-21 · קיר 20 · בין סלון-מטבח לממ"ד"
and is marked "שם שלנו, לא בגיליון" wherever it is shown.

Location = the rooms (data/architecture/rooms.json) and the slab zones of K-21 that the element touches; an element that
touches one place only is named by its side of that place (צפון / דרום / מזרח / מערב, ITM axes). Same name twice ->
the side of the house is added, then a running number.

Output: data/structure/our-names.json  { "<model id>": {name, sheet, type, size, place} }  (read by js/core/names.js;
the constructor dashboard can use the same file so both show the same name).
Run: python3 tools/our_names.py
"""
import json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))

ground = J('data/structure/floor-ground.json')
first = J('data/structure/floor-first.json')
roof = J('data/structure/floor-roof.json')
framing = J('data/structure/framing.json')
perim = J('data/structure/perimeter.json')
rooms = J('data/architecture/rooms.json')['rooms']

# ---------- geometry ----------
def inside(p, ring):
    x, y = p; c = False
    for i in range(len(ring)):
        x1, y1 = ring[i - 1]; x2, y2 = ring[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c

def seg_dist(p, a, b):
    ax, ay = a; bx, by = b; px, py = p
    dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)

def ring_dist(p, ring):
    if inside(p, ring): return 0.0
    return min(seg_dist(p, ring[i - 1], ring[i]) for i in range(len(ring)))

def centroid(ring):
    return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))

def samples(ring, step=0.25):
    out = []
    for i in range(len(ring)):
        a, b = ring[i - 1], ring[i]; n = max(1, int(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    return out

def beam_ring(axis, w):
    (E1, N1), (E2, N2) = axis; L = math.hypot(E2 - E1, N2 - N1); ux, uy = (E2 - E1) / L, (N2 - N1) / L; h = w / 2
    return [[E1 - uy * h, N1 + ux * h], [E2 - uy * h, N2 + ux * h], [E2 + uy * h, N2 - ux * h], [E1 + uy * h, N1 - ux * h]]

FROM = {'צפון': 'מצפון ל', 'דרום': 'מדרום ל', 'מזרח': 'ממזרח ל', 'מערב': 'ממערב ל'}
ADJ = {'צפון': 'צפוני', 'דרום': 'דרומי', 'מזרח': 'מזרחי', 'מערב': 'מערבי'}

def side(frm, to):
    dx, dy = to[0] - frm[0], to[1] - frm[1]
    if abs(dx) >= abs(dy): return 'מזרח' if dx > 0 else 'מערב'
    return 'צפון' if dy > 0 else 'דרום'

# ---------- places (short room names, from the plans' room texts) ----------
def short(r):
    t, n = r['type'], (r.get('name') or '')
    if t == 'mamad': return 'ממ"ד'
    if t == 'kitchen': return 'סלון-מטבח'
    if t == 'basement': return 'מרתף'
    if t == 'court': return 'חצר אנגלית'
    if t == 'outdoor': return 'גג'
    n = n.split(' (')[0].split(' / ')[0].strip()
    if n == 'חלל עולה': return 'חלל ומדרגות'
    if n == 'שינה': return 'חדר שינה'
    return n or 'חלל'

places = {}   # floor -> [(name, ring)]
for r in rooms:
    ring = r['ringITM'] if isinstance(r['ringITM'], list) else json.loads(r['ringITM'])
    places.setdefault(r['floor'], []).append([short(r), ring])
for fl, ps in places.items():   # two rooms with one name (the two "חדר" upstairs): add the side of the floor
    cen = centroid([centroid(r) for _, r in ps])
    for nm in {p[0] for p in ps}:
        same = [p for p in ps if p[0] == nm]
        if len(same) > 1:
            for p in same: p[0] = f'{nm} {ADJ[side(cen, centroid(p[1]))]}'
# outdoor zones of K-21 (the slab faces): places for the walls / beams outside the rooms
for s in ground['slab']:
    if s['zone'] not in ('house', 'mamad', 'eastStep'):   # the step is a part of the east yard, not a place
        places['ground'].append([s['zoneLabel'].split(' / ')[0], s['footprintITM']])
ZONE = lambda s: 'הבית' if s['zone'] == 'house' else s['zoneLabel'].split(' / ')[0]
houseC = centroid(ground['slab'][0]['footprintITM'])

def where(ring, floor, tol=0.25):
    ps = places.get(floor, [])
    S = samples(ring); hits = {}
    for p in S:
        for nm, r in ps:
            if ring_dist(p, r) <= tol: hits[nm] = hits.get(nm, 0) + 1
    hits = sorted(hits.items(), key=lambda kv: -kv[1])
    hits = [h for h in hits if h[1] >= max(2, 0.15 * len(S))] or hits[:1]
    if not hits: return f"בצד ה{ADJ[side(houseC, centroid(ring))]} של הבית"
    if len(hits) >= 2: return f'בין {hits[0][0]} ל{hits[1][0]}'
    nm = hits[0][0]; r = next(r for n, r in ps if n == nm)
    cin = centroid(ring)
    if inside(cin, r) and ring_dist(cin, [list(x) for x in r]) == 0 and min(seg_dist(cin, r[i - 1], r[i]) for i in range(len(r))) > 0.6:
        return f'בתוך {nm}'
    return f'{FROM[side(centroid(r), cin)]}{nm}'

cm = lambda m: round(m * 100)
out = {}
def add(id_, sheet, typ, size, place, ring):
    out[id_] = {'sheet': sheet, 'type': typ, 'size': size, 'place': place, '_ring': ring}

# walls with no tag on their sheet
for F, fl, sheet, typ in ((ground, 'ground', 'K-21', 'קיר'), (first, 'first', 'K-31', 'קיר'), (roof, 'first', 'K-41', 'מעקה')):
    for w in F['walls']:
        if w.get('tag'): continue
        ring = w['footprintITM']; t = 'קיר' if (typ == 'מעקה' and 'מעקה' not in (w.get('displayName') or '')) else typ
        add(w['id'], sheet, t, str(cm(w['thickness_m'])), where(ring, fl), ring)
# read off the sheet where the outline measure differs (Avihai 11.12.2026): the pergola corner wall is dimensioned 60 on K-31 / K-41
# (outline 65 cm) and rises from K-31 ("ליציקת הקיר!", rebar in K-32)
FROM_SHEET = {'RW21': {'sheet': 'K-31', 'type': 'קיר-קורה', 'size': '60', 'place': 'פינת הפרגולה, בין B-28 ל-B-30'}}   # K-32: spans 3.10 between the two beams, bottom + top bars
for k, v in FROM_SHEET.items():
    if k in out: out[k].update(v)
for w in framing['basementWalls']:
    ring = w['footprintITM']; add(w['id'], 'K-11', 'קיר מרתף', '', where(ring, 'unit'), ring)
# slabs (no slab has a name on the sheets)
for s in ground['slab']:
    if s['zone'] == 'eastStep': add(s['id'], 'K-21', 'מדרגה', '', 'בין החניה לחצר המזרחית', s['footprintITM']); continue   # drawn as "מדרגה", no size
    add(s['id'], 'K-21', 'רצפה', str(cm(s['thickness_m'])), ZONE(s), s['footprintITM'])
for s in ground['ceiling']['slab']:
    add(s['id'], 'K-31', 'תקרה', str(cm(s['thickness_m'])), f"O.K {s['topRel']:+.2f}", s['footprintITM'])
for s in first['ceiling']['slab']:
    add(s['id'], 'K-41', 'תקרת גג', str(cm(s['thickness_m'])), f"O.K {s['topRel']:+.2f}", s['footprintITM'])
for s in framing['slabs']:
    add(s['id'], 'K-11', 'רצפת מרתף', str(cm(s['thickness_m'])), f"O.K {s['top']:+.2f}", s['outlineITM'])
# beams with no number (the sheet gives only the section)
for b in ground['ceiling']['beams']:
    if b.get('numbered') is False and b.get('axisITM'):
        ring = beam_ring(b['axisITM'], b['width_m'])
        add(b['id'], 'K-31', 'קורה', f"{cm(b['width_m'])}/{cm(b['depth_m'])}", where(ring, 'ground'), ring)
for b in framing['groundBeams']:
    if b.get('numbered') is False and b.get('axisITM'):
        ring = beam_ring(b['axisITM'], b['width_m'])
        add(b['id'], b.get('sheet', 'K-21'), 'קורה', f"{cm(b['width_m'])}/{cm(b['depth_m'])}", where(ring, 'ground'), ring)
# perimeter walls and their footings (K-400: drawn, not named)
SIDE = {'W': 'מערבית', 'NW': 'צפונית-מערבית', 'NE': 'צפונית-מזרחית', 'E': 'מזרחית', 'S': 'דרומית (רחוב)', 'SW': 'דרום-מערבית'}
for w in perim['walls']:
    add(w['id'], 'K-400', 'עמוד שער' if w.get('post') else 'חומה', str(cm(w['thickness_m'])), SIDE.get(w['side'], w['side']), w['ringITM'])
for f in perim['footings']:
    add(f['id'], 'K-400', 'יסוד חומה', f"{cm(f['width_m'])}/{cm(f['thickness_m'])}", SIDE.get(f['side'], f['side']), f['ringITM'])

def name_of(v):
    t = f"{v['type']} {v['size']}".strip()
    return f"{v['sheet']} · {t} · {v['place']}"
# same name twice: order the elements along the axis they spread on and name each by its part (צפוני / אמצעי / דרומי,
# מזרחי / מערבי), a running number only past three
groups = {}
for k, v in out.items(): groups.setdefault(name_of(v), []).append(k)
for nm, ks in groups.items():
    if len(ks) < 2: continue
    cs = {k: centroid(out[k]['_ring']) for k in ks}
    spanE = max(c[0] for c in cs.values()) - min(c[0] for c in cs.values()); spanN = max(c[1] for c in cs.values()) - min(c[1] for c in cs.values())
    if spanN >= spanE: order, ends = sorted(ks, key=lambda k: -cs[k][1]), ('צפוני', 'דרומי')
    else: order, ends = sorted(ks, key=lambda k: cs[k][0]), ('מערבי', 'מזרחי')
    if len(order) == 2: tags = [ends[0], ends[1]]
    elif len(order) == 3: tags = [ends[0], 'אמצעי', ends[1]]
    else: tags = [f'{i + 1} מ{len(order)}' for i in range(len(order))]
    for k, t in zip(order, tags): out[k]['place'] += f', חלק {t}' if len(order) <= 3 else f' ({t})'
res = {}
for k, v in out.items():
    v.pop('_ring'); v['name'] = name_of(v); res[k] = v
names = [v['name'] for v in res.values()]
assert len(names) == len(set(names)), 'duplicate names'
doc = {'_doc': 'Generated by tools/our_names.py – do not edit by hand. Our names for elements with no name on the constructor sheets '
               '(sheet · type + section · location). Shown with "שם שלנו, לא בגיליון". Avihai 11.12.2026.', 'names': res}
json.dump(doc, open(os.path.join(ROOT, 'data/structure/our-names.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for k, v in res.items(): print(f'{k:24s} {v["name"]}')
print(len(res), 'names')
