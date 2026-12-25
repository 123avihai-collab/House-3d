#!/usr/bin/env python3
"""Pergola ribs per the architect -> data/architecture/pergola.json

Source : sources/plumbing/אינסטלציה חתכים הכל.dxf (the architect's plans), blocks 'alef' (first floor) and 'gag' (roof); levels – section ב-ב of the permit.
  ground : S-BEAM inserts "RHS 60x40" (Revit 957904), first floor plan. Section ב-ב of the permit: +3.79 .. +3.85, 3.10 m long.
  laundry: S-BEAM inserts "RHS 60x40" (Revit 957492), roof plan. No level in any view.
  north  : pairs of A-FLOR lines 0.40 m apart every 1.00 m, roof plan (first floor plan: the same, dashed). No level, material written both ways.
Run: python3 -W ignore tools/extract_pergola.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_openings as XO, extract_framing as F
r3 = F.r3
SEC = (3.79, 3.85)          # RHS in section ב-ב (y 379.0 .. 385.0)
UNDER = 3.45                # underside of the ground pergola beams (B-29, B-30)
UP = (7.45, 8.0)            # B-3 / B-4 (K-41)
PLAN = 'sources/plumbing/אינסטלציה חתכים הכל.dxf'


def main():
    m = F.read_dxf(XO.SRC); ents, to_itm, fit = XO.place(m, 'alef', XO.FLOORS['first'][1])
    gag = list(next(e for e in m.query('INSERT') if e.dxf.name == 'gag').virtual_entities())
    def rhs(es):
        out = []
        for v in es:
            if v.dxftype() != 'INSERT' or v.dxf.layer != 'S-BEAM' or '60x40RHS' not in v.dxf.name: continue
            P = [(q.x, q.y) for l in v.virtual_entities() if l.dxftype() == 'LINE' for q in (l.dxf.start, l.dxf.end)]
            if P: out.append((v.dxf.name, min(p[0] for p in P), max(p[0] for p in P), min(p[1] for p in P), max(p[1] for p in P)))
        return sorted(out, key=lambda a: a[1])
    A, G = rhs(ents), rhs(gag)
    g904 = [g for g in G if '957904' in g[0]]
    dx = min((a[1] - g904[0][1] for a in A), key=lambda d: sum(min(abs(g[1] + d - a[1]) for a in A) for g in g904))   # roof plan -> first floor plan: the same Revit slats
    dy = A[0][3] - g904[0][3]; err = max(min(abs(g[1] + dx - a[1]) for a in A) for g in g904)
    assert err < 0.2, err
    ring = lambda x0, x1, y0, y1: [[r3(q) for q in to_itm(*p)] for p in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    lines = sorted({round(v.dxf.start.x, 1) for v in gag if v.dxftype() == 'LINE' and v.dxf.layer == 'A-FLOR' and abs(v.dxf.start.x - v.dxf.end.x) < .5
                    and abs(min(v.dxf.start.y, v.dxf.end.y) + 482) < 2 and abs(max(v.dxf.start.y, v.dxf.end.y) + 172) < 2})
    big = [(a, b) for a, b in zip(lines, lines[1:]) if 38 < b - a < 42]
    pitch = big[1][0] - big[0][0]; big += [(a, b) for a, b in zip(lines, lines[1:]) if 42 < b - a < 65 and abs(a - big[-1][0] - pitch) < 1]     # the last one is drawn on the pitch but 59 cm wide (it was dropped, Avihai 25.12.2026)
    lau = [g for g in G if '957492' in g[0]]
    sets = [
        {'id': 'PG', 'name': 'צלעות הפרגולה ליד הבריכה', 'floor': 'ground', 'step': 'cladding', 'mat': 'pergolaAlu', 'bottomRel': SEC[0], 'topRel': SEC[1], 'section_mm': [40, 60], 'material': 'אלומיניום', 'status': 'architect',
         'source': f'{PLAN} בלוק alef, שכבה S-BEAM, פרופיל 60×40 (957904); מפלס – חתך ב-ב בהיתר',
         'ask': 'הצלעות לא מופיעות בתוכניות הקונסטרוקטור. בתוכנית הקרקע של ההיתר הן כל 20 ס"מ ובתוכנית קומה א\' כל 29.5 ס"מ, וכתוב 40% הצללה. שתי הפריסות נותנות פחות.', 'whom': 'קונסטרוקטור, אדריכל',
         'ribs': [ring(*a[1:]) for a in A]},
        {'id': 'PL', 'name': 'צלעות מעל מסתור הכביסה', 'floor': 'roof', 'step': 'cladding', 'mat': 'pergolaAlu', 'bottomRel': r3(UP[0] + SEC[0] - UNDER), 'topRel': r3(UP[0] + SEC[1] - UNDER), 'section_mm': [40, 60], 'material': 'אלומיניום', 'status': 'provisional',
         'source': f'{PLAN} בלוק gag, שכבה S-BEAM, פרופיל 60×40 (957492); המפלס זמני, כמו בפרגולה שמתחת',
         'ask': 'אין מפלס בשום תוכנית, והצלעות לא מופיעות אצל הקונסטרוקטור.', 'whom': 'קונסטרוקטור, אדריכל',
         'ribs': [ring(g[1] + dx, g[2] + dx, g[3] + dy, g[4] + dy) for g in lau]},
        {'id': 'PN', 'name': 'צלעות הפרגולה העליונה', 'floor': 'roof', 'step': 'roofBeams', 'mat': 'concreteBeam', 'bottomRel': UP[0], 'topRel': UP[1], 'section_mm': [400, 550], 'material': 'לא ברור: בטון או אלומיניום', 'status': 'provisional',
         'source': f'{PLAN} בלוק gag, שכבה A-FLOR, זוגות קווים 40 ס"מ כל מטר; הגובה זמני, כמו קורות המסגרת ב-K-41',
         'ask': 'בתוכנית הגג 15 צלעות כל מטר: 14 ברוחב 40 ס"מ והאחרונה, ליד קיר הפינה, מצוירת 59 ס"מ. בתוכנית כתוב "פרגולת בטון, 40% הצללה", ובחזיתות "פרגולת בטון בנויה, הצללת אלומיניום 40%". אין גובה, והן לא מופיעות ב-K-41.', 'whom': 'קונסטרוקטור, אדריכל',
         'ribs': [ring(a + dx, b + dx, -482.0 + dy, -172.0 + dy) for a, b in big]},
    ]
    out = {'_doc': 'צלעות הפרגולות לפי האדריכל. נוצר ע"י tools/extract_pergola.py, לא לערוך ידנית. ribs = מתאר ITM של כל צלע; מפלסים מ-±0.00.',
           'source': PLAN, 'fit': {**fit, 'roofToFirst_cm': [r3(dx), r3(dy)], 'roofFitMax_cm': r3(err)}, 'sets': sets}
    json.dump(out, open(os.path.join(F.ROOT, 'data/architecture/pergola.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(out['fit']); [print(s['id'], len(s['ribs']), s['ribs'][0], s['ribs'][-1]) for s in sets]


if __name__ == '__main__': main()
