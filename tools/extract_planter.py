#!/usr/bin/env python3
"""האדנית הבנויה ליד פרגולת החניה (אביחי 25.12.2026: "גם במודל אין לי את העדנית הזאת של הפרגולה").
מתאר: קווי תוכנית קומת הקרקע של האדריכל (data/plumbing/plan-background.json, קבוצת details) עד פני החומה PW5
(data/structure/perimeter.json). ראש: "אדנית בנויה" 280.38. תחתית: פני הבטון של GS3 (K-21). גובה האדמה אין במקור: זמני.
פלט: data/site/planters.json.  הרצה: python3 tools/extract_planter.py [--check]"""
import json, os, sys
from shapely.geometry import Polygon, box
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); J = lambda p: json.load(open(os.path.join(R, p), encoding='utf-8'))
H = J('data/structure/slab-fixes.json')['house']; (ox, oy), u, v = H['origin'], H['u'], H['v']
hs = lambda p: ((p[0] - ox) * u[0] + (p[1] - oy) * u[1], (p[0] - ox) * v[0] + (p[1] - oy) * v[1])
itm = lambda p: [round(ox + p[0] * u[0] + p[1] * v[0], 3), round(oy + p[0] * u[1] + p[1] * v[1], 3)]
SEARCH = box(13.9, -6.9, 15.0, 0.1)   # where the label's arrow points (house axes), only to pick the drawn lines
TOP_ABS, SOIL_BELOW = 280.38, 0.05    # written on the plan / provisional
seg = []
for l in J('data/plumbing/plan-background.json')['floors']['ground']['groups']['details']:
    q = l if isinstance(l[0], list) else [[l[i], l[i + 1]] for i in range(0, len(l), 2)]
    q = [hs(p) for p in q]
    if len(q) == 2 and all(SEARCH.buffer(1.2).contains(box(*p, *p).centroid) for p in q): seg.append(q)
vert = sorted({round((a[0] + b[0]) / 2, 2) for a, b in seg if abs(a[0] - b[0]) < .02 and abs(a[1] - b[1]) > 4})
vert = [x for x in vert if SEARCH.bounds[0] < x < SEARCH.bounds[2]]; assert len(vert) == 2, vert
xo, xi = vert; hor = sorted({round((a[1] + b[1]) / 2, 2) for a, b in seg if abs(a[1] - b[1]) < .02 and max(a[0], b[0]) > xi + .2 and min(a[0], b[0]) >= xo - .02 and min(a[0], b[0]) < xi + .3 and b[1] > -6.7})
so, si, ni, no = hor[0], hor[1], hor[-2], hor[-1]
wall = Polygon([hs(p) for p in next(w for w in J('data/structure/perimeter.json')['walls'] if w['id'] == 'PW5')['ringITM']]); far = 16
west = lambda P: max(getattr(P, 'geoms', [P]), key=lambda g: -g.bounds[0])
outer = west(box(xo, so, far, no).difference(wall)); bed = west(box(xi, si, far, ni).difference(wall)); kerb = max(getattr(outer.difference(bed), 'geoms', [outer.difference(bed)]), key=lambda g: g.area)
assert not kerb.interiors
ring = lambda P: [itm(p) for p in list(P.exterior.coords)[:-1]]
H0 = J('data/site/origin.json')['H0']; bot = next(s for s in J('data/structure/floor-ground.json')['slab'] if s['id'] == 'GS3')['topRel']; top = round(TOP_ABS - H0, 3)
SRC = 'sources/architecture/קומה קרקע- פיתוח היקפי - מבט על קנמ 1-10.pdf: "אדנית בנויה 280.38"; חומה מזרחית + מערבית: "אדנית בנויה 280.38"'
out = {'_doc': 'אדניות בנויות. נוצר ע"י tools/extract_planter.py, לא לערוך ידנית.', 'planters': [{
  'id': 'PLT-E', 'name': 'אדנית בנויה ליד פרגולת החניה', 'status': 'provisional', 'kerbITM': ring(kerb), 'bedITM': ring(bed), 'topRel': top, 'bottomRel': bot, 'soilTopRel': round(top - SOIL_BELOW, 3),
  'kerbWidth_m': [round(xi - xo, 2), round(no - ni, 2)], 'length_m': round(no - so, 2), 'bedArea_m2': round(bed.area, 2), 'writtenArea_m2': 4, 'kerbMat': 'concreteWall', 'soilMat': 'soilFillLocal',
  'open': 'חומר הדופן, גובה האדמה (הנחה: 5 ס"מ מתחת לראש), ניקוז ואיטום', 'whom': 'אדריכל', 'issue': '#376',
  'source': SRC + '; מתאר: קווי התוכנית (data/plumbing/plan-background.json) עד פני PW5; תחתית: פני הבטון של GS3 (sources/structure/k-21.dxf)'}]}
p = os.path.join(R, 'data/site/planters.json'); txt = json.dumps(out, ensure_ascii=False, indent=1) + '\n'
if '--check' in sys.argv:
    ok = open(p, encoding='utf-8').read() == txt; print('planters', 'ok' if ok else 'STALE'); sys.exit(not ok)
open(p, 'w', encoding='utf-8').write(txt); print(xo, xi, hor, 'kerb', round(kerb.area, 2), 'bed', round(bed.area, 2), 'top', top, 'bottom', bot)
