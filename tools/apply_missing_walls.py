#!/usr/bin/env python3
"""Partitions of the architect's plan that tools/extract_blocks.py drops (it closes a thin wall only when its four sides are drawn).

The wall between the two bathrooms of the first floor (Avihai 25.12.2026: "וביניהם אמור להיות קיר") is drawn as two long lines, 10 cm apart;
its ends stand on other walls, so there is no line there and polygonize() found no face. The script looks the two lines up in the plan
(sources/plumbing/אינסטלציה חתכים הכל.dxf, block alef, layer I-WALL), stops if they are not there, and adds the wall with the levels of
the partition it stands on. Idempotent.  Run after extract_blocks / apply_sheet_check:  python3 tools/apply_missing_walls.py [--check]
Then: tools/finishes/derive_finishes.py, door_strips.py and the electrical / HVAC proposals."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ezdxf
import extract_blocks as BK
import extract_openings as O

ROOT, J, r3 = BK.ROOT, BK.J, BK.r3
# id, floor, block wall it stands on (levels, thickness check), point near the middle of the wall (ITM, from the plan)
MISSING = [dict(id='BK-F87', floor='first', like='BK-F55', near=(179592.357, 576243.377), t=0.10, asked='אביחי 25.12.2026')]


def lines(floor):
    blk, dxf, _, _ = O.FLOORS[floor]; ents, to, _ = O.place(ezdxf.readfile(os.path.join(ROOT, O.SRC)).modelspace(), blk, dxf)
    return [(to(v.dxf.start.x, v.dxf.start.y), to(v.dxf.end.x, v.dxf.end.y)) for v in ents if v.dxftype() == 'LINE' and v.dxf.layer in ('A-WALL', 'I-WALL')]


def build(D, m):
    like = next(w for w in D['walls'] if w['id'] == m['like']); (x0, y0), (x1, y1) = like['axisITM']; L = math.dist((x0, y0), (x1, y1)); d = ((x1 - x0) / L, (y1 - y0) / L); n = (-d[1], d[0])
    c = m['near']; found = []
    for a, b in lines(m['floor']):   # the lines at right angles to the wall it stands on, beside the point
        l = math.dist(a, b); s = lambda p: (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]
        if l > 1.5 and abs((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1]) < 0.01 and abs(s(a)) < 0.15: found.append((s(a), sorted((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] for p in (a, b))))
    found.sort()
    if len(found) != 2 or abs(found[1][0] - found[0][0] - m['t']) > 0.004: raise SystemExit(f"{m['id']}: the two lines of the wall are not in the plan ({found})")
    s = (found[0][0] + found[1][0]) / 2; t0, t1 = max(f[1][0] for f in found), min(f[1][1] for f in found)
    at = lambda t: [r3(c[0] + d[0] * s + n[0] * t), r3(c[1] + d[1] * s + n[1] * t)]
    CFG = J('data/config/blocks.json'); BL, BH = D['block']['length_m'], D['block']['height_m']
    w = dict(id=m['id'], floor=m['floor'], axisITM=[at(t0), at(t1)], length_m=r3(t1 - t0), thickness_m=m['t'], bottomRel=like['bottomRel'], topRel=like['topRel'], openings=[], courses=0, blocksFull=0, blocksCut=0, area_m2=0, status='source',
             source=like['source'].split(' (')[0] + ' (תוכנית Revit alef, שכבת I-WALL: שני קווים במרחק 10 ס"מ); מפלסים: כמו ' + m['like'], note='הקיר בין שני חדרי הרחצה. נשמט בחילוץ, כי בתוכנית אין קו שסוגר את קצותיו. הוחזר ' + m['asked'] + '.',
             lintels=[], drawnThickness_m=m['t'], bond={'p0': 0, 'sign': 1, 'g': 0}, courseDatum=like['courseDatum'], voids=[])
    cnt = lambda g: BK.count_blocks(w['length_m'], w['bottomRel'], w['topRel'], [], BL, BH, {**w['bond'], 'g': g}, w['courseDatum'])
    w['bond']['g'] = min((cnt(i / 100)[1], i / 100) for i in range(round(BL * 100)))[1]
    w['blocksFull'], w['blocksCut'], w['courses'], a = cnt(w['bond']['g']); w['area_m2'] = r3(a); w['bonding'] = BK.bonding_q(w, BL, BH, CFG['bonding'])
    return w


D = J('data/architecture/blocks.json'); ids = {m['id'] for m in MISSING}; new = [build(D, m) for m in MISSING]; old = [w for w in D['walls'] if w['id'] in ids]
if '--check' in sys.argv: print('missing walls:', 'up to date' if old == new else 'OUT OF DATE'); sys.exit(0 if old == new else 1)
D['walls'] = [w for w in D['walls'] if w['id'] not in ids]; k = next(i for i, w in enumerate(D['walls']) if '~' in w['id']); D['walls'][k:k] = new
import apply_sheet_check as SC
SC.quantities(D); SC.save('data/architecture/blocks.json', D); print([(w['id'], w['axisITM'], w['length_m'], w['blocksFull'], w['blocksCut']) for w in new])
