#!/usr/bin/env python3
"""Attention marks (Avihai 11.12.2026, end of the call: "bright solid red for anything needing attention"): the volumes where
the model, built from the sheets, shows a conflict between two sources (architect opening vs structural beam, a beam longer in
one K sheet than the other). Each mark = the conflicting volume (plan ring × levels), solid red in the model, with the question.
Nothing in the model is moved – the marks sit over the elements as drawn. Writes data/verification/attention-marks.json."""
import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry import Polygon, LineString
import numpy as np
from skeleton_check import elements
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
OP = {o['id']: o for o in J('data/architecture/openings.json')['openings']}
EL = elements()

# opening × beam clashes found by tools/skeleton_check.py that are not already an owner change (G20 = OC-4)
CLASH = [
  ('G15', 'קורה B-23 (קרקע)', 'groundCeiling', 'ground', 'אדריכל + קונסטרוקטור',
   'חלון המדרגות G15 (תוכנית ההיתר: ראש +3.65) נכנס 20 ס"מ לקורה B-23 (K-31: 30/60, תחתית +3.45). כמו G20 מול B-27 (OC-4).',
   'להנמיך את ראש G15 ל-+3.45 או פחות (כולל ארגז התריס), או לשנות את B-23?'),
  ('F10', 'קורה B-28 (קרקע)', 'groundCeiling', 'first', 'אדריכל + קונסטרוקטור',
   'הוויטרינה F10 בחלל העולה (תוכנית ההיתר: אדן +3.85) יושבת על קו B-28 (K-31: 30/60, ראש +4.05) – הקורה בולטת 20 ס"מ מעל האדן לכל רוחב הוויטרינה (5.00 מ\').',
   'סף של 20 ס"מ בוויטרינה, או להוריד את ראש B-28 לגובה הרצפה?'),
  ('U01', 'קורת יסוד B-43', 'groundSlab', 'unit', 'אדריכל + קונסטרוקטור',
   'פתח ההזזה U01 במרתף (תוכנית ההיתר: ראש -0.46) נכנס 19 ס"מ לקורת היסוד B-43 (K-21: 20/50, תחתית -0.65).',
   'להנמיך את ראש U01 עד ‎-0.65 או לשנות את B-43?'),
  ('U06', 'קורת יסוד B-43', 'groundSlab', 'unit', 'אדריכל + קונסטרוקטור',
   'הדלת U06 במרתף (96/210, ראש -0.50) נכנסת 15 ס"מ לקורת היסוד B-43 (תחתית -0.65).',
   'דלת נמוכה יותר (195) או שינוי B-43?'),
  ('U07', 'קורת יסוד BU-1', 'groundSlab', 'unit', 'אדריכל + קונסטרוקטור',
   'פתח ההזזה U07 במרתף (ראש -0.50) נכנס 30 ס"מ לקורה מתחת לקיר הממ"ד (בלי מספר בגיליון) (K-21: 30/60, תחתית -0.80).',
   'להנמיך את ראש U07 עד ‎-0.80 או לשנות את הקורה?'),
]
out = []
for oid, elname, step, floor, whom, what, ask in CLASH:
    o = OP[oid]; c = np.array(o['centerITM']); a = np.array(o['axisITM']); n = np.array([-a[1], a[0]]); hw = o['width_m'] / 2; d = 0.35
    R = Polygon([tuple(c - a * hw - n * d), tuple(c + a * hw - n * d), tuple(c + a * hw + n * d), tuple(c - a * hw + n * d)])
    hit = [(g, b, t) for name, g, b, t in EL if name.startswith(elname) and t > o['sillRel'] and b < o['headRel'] and g.intersection(R).area > 0.01]
    if not hit: print('no clash any more:', oid); continue
    g, b, t = hit[0]; X = g.intersection(R)
    if X.geom_type != 'Polygon': X = max(X.geoms, key=lambda p: p.area)
    z0, z1 = max(b, o['sillRel']), min(t, o['headRel'])
    shown = 'הקורה מתחת לקיר הממ"ד (שם שלנו)' if 'BU-' in elname else elname.split(' (')[0]   # no internal ids (Avihai 11.12)
    out.append(dict(id=f'A-{oid}', title=f'{oid} מול {shown}', floor=floor, step=step, whom=whom, what=what, ask=ask,
                    ringITM=[[round(x, 3), round(y, 3)] for x, y in X.exterior.coords[:-1]], bottomRel=round(z0, 3), topRel=round(z1, 3),
                    source=f"sources/architecture (openings.json {oid}: {o['heightSource']}); {shown}: K-21/K-31"))
# U05: the gap between BW1 and BW2 (K-11) had no concrete under the window; the sill is closed as at the other basement windows, no detail in the sheets (#369)
o = OP['U05']; bw = next(w for w in J('data/structure/framing.json')['basementWalls'] if w['id'] == o['host']); f = next(x for x in bw['infill'] if x['opening'] == 'U05' and x['kind'] == 'sill')
fl = next(s['top'] for s in J('data/structure/framing.json')['slabs'] if s['id'] == 'BS1')
out.append(dict(id='A-U05-sill', title='אדן בטון מתחת לחלון U05: השלמה שלנו', floor='unit', step='basementWalls', whom='קונסטרוקטור',
                what='ב-K-11 יש רווח של 40 ס"מ בין קיר BW1 ל-BW2, במקום של חלון U05. אין בגיליונות פרט של מה שמתחת לחלון. במודל היה שם חור עד הרצפה, אל האדמה. נסגר בבטון כמו מתחת לשאר חלונות המרתף.',
                ask='לאשר קיר בטון מתחת לחלון U05, עד ‎-1.30, וזיון שלו.', ringITM=f['ringITM'], bottomRel=fl, topRel=f['topRel'], source='sources/structure/k-11.dxf; tools/opening-overrides.json U05'))
# B-8: K-41 dimension 327 next to the beam, K-42 draws it ~6.15 m (bar L=460) – the part beyond 3.27 m from B-1 (north part)
R = J('data/structure/floor-roof.json'); b8 = next(b for b in R['ceiling']['beams'] if b['id'] == 'B-8')
(E1, N1), (E2, N2) = b8['axisITM']; L = math.hypot(E2 - E1, N2 - N1); f = (L - 3.27) / L
seg = LineString([(E1, N1), (E1 + (E2 - E1) * f, N1 + (N2 - N1) * f)]).buffer(b8['width_m'] / 2, cap_style=2)
out.append(dict(id='A-B8', title='B-8: אורך 3.27 או 6.15 מ\'', floor='roof', step='roofWalls', whom='קונסטרוקטור',
                what='ב-K-41 רשום ליד B-8 (22/135) אורך 327 ס"מ מ-B-1 עד מתחת ל-W6. ב-K-42 הקורה משורטטת באורך כ-6.15 מ\' עם מוט L=460. המודל לפי K-42; האדום = החלק שמעבר ל-3.27 מ\'.',
                ask='מה האורך של B-8 – 3.27 מ\' (K-41) או כ-6.15 מ\' (K-42)?',
                ringITM=[[round(x, 3), round(y, 3)] for x, y in seg.exterior.coords[:-1]], bottomRel=b8['bottomRel'], topRel=b8['topRel'],
                source='sources/structure/K-41-תוכנית קומה גג - גיאומטריה.pdf מידה 327; sources/structure/K-42-קומה גג - פריסת ברזל קורות.pdf B-8'))
# B-40: runs 1.22 m north past B-39 with nothing under it (K-21) – open issue #236
fr = J('data/structure/framing.json'); b40 = next(b for b in fr['groundBeams'] if b['id'] == 'B-40')
(E1, N1), (E2, N2) = b40['axisITM']; L = math.hypot(E2 - E1, N2 - N1); f = 1.22 / L
seg = LineString([(E1, N1), (E1 + (E2 - E1) * f, N1 + (N2 - N1) * f)]).buffer(b40['width_m'] / 2, cap_style=2)
out.append(dict(id='A-B40', title='B-40: זיז 1.22 מ\' בלי תמיכה', floor='ground', step='underSlab', whom='קונסטרוקטור',
                what='ב-K-21 B-40 (25/60, ראש -0.15) ממשיכה 1.22 מ\' צפונה אחרי B-39 עד שפת הרצפה. אין מתחתיה כלונס או קורה בקטע הזה.',
                ask='זה זיז של קורת יסוד שנושא את פינת הרצפה, או שחסר כלונס / קורה?',
                ringITM=[[round(x, 3), round(y, 3)] for x, y in seg.exterior.coords[:-1]], bottomRel=b40['bottomRel'], topRel=b40['topRel'],
                source='sources/structure/K-21-תוכנית קרקע- גיאומטריה.pdf B-40; open-issues #236'))
json.dump({'_doc': __doc__.strip(), 'marks': out}, open(os.path.join(ROOT, 'data/verification/attention-marks.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for m in out: print(m['id'], m['title'], m['bottomRel'], m['topRel'], len(m['ringITM']))
