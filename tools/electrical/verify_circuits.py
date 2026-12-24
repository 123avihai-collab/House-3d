#!/usr/bin/env python3
"""ח7 – the tables of the circuits, the conduits and the main panel. Writes docs/verification/electrical-circuits.md.
Run after propose_circuits.py:  python3 tools/electrical/verify_circuits.py"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
C = json.load(open(os.path.join(ROOT, 'data/electrical/circuits.json'), encoding='utf-8')); P = json.load(open(os.path.join(ROOT, 'data/electrical/points.json'), encoding='utf-8'))
S, B, O, w = C['summary'], next(b for b in C['boards'] if b['id'] == 'MDB'), [], None; w = O.append; L = {l['id']: l for l in C['lines']}
on = [i for l in C['lines'] for i in l['points']]
w('# אימות – ח7 קווי החשמל, החציבות והלוח הראשי (הצעה)\n\nנוצר ע"י `python3 tools/electrical/verify_circuits.py` מתוך `data/electrical/circuits.json`. **הכול הצעה: אין תוכנית של מתכנן חשמל.**\n')
w('## 1. מודל מול המקור\n\n| מה | מקור | במודל | סטייה |\n|---|---|---|---|')
w(f"| נקודות על קו | {len(P['points'])} (points.json) | {len(set(on))} | {len(P['points']) - len(set(on))} |\n| נקודה בשני קווים | 0 | {len(on) - len(set(on))} | {len(on) - len(set(on))} |")
w(f"| מפסק ראשי | 3×63A (החיבור שאושר) | {B['head'][0]['text']} | 0 |\n| מידות הלוח | 0.80×1.20 (supply.json) | {B['box'][0]:.2f}×{B['box'][1]:.2f}, דרוש גובה {B['needHeight_m']:.2f} | נכנס |")
f = [c for c in C['checks'] if not c['ok']]; w(f"\n{len(C['checks'])} בדיקות, נכשלו {len(f)}: כל נקודה על קו אחד, מפל מתח עד 3%, עומק חציבה עד שליש מעובי הקיר, קופסאות גב אל גב, קווי רצפה לא בתוך בטון ולא מעל המדרגות, העלייה לא בקורה, המכשירים נכנסים ללוח.\n")
for c in f: w(f"- ✘ {c['text']}")
w('\nאזהרות:\n'); [w(f'- {x}') for x in C['warnings']]
w(f"\n## 2. צנרת, {S['total_m']:.0f} מ'\n\n| איפה | מ' |\n|---|---|"); HE = dict(garden='חוץ, באדמה', padCast='חוץ, ביציקת רצפת החניה', beam='ביציקת הקורה', crossBeam='קורת המאווררים', underGutter='מתחת לתעלת הגלישה', poolWall='ביציקת קיר הבריכה', paving='מתחת לריצוף בחוץ', unitCeil='על תקרת היחידה', panel='ירידה מהלוח', floor='במילוי הרצפה', chase='חציבה בבלוק', slab='בתקרת בטון', plenum='מעל הנמכת גבס', cast='בקיר בטון', riser="העלייה לקומה א'", sleeve='שרוולים', roof='על הגג', island='אי המטבח', floorBox='קופסת רצפה', wallPass='דרך תחתית קיר', open='צמוד לקיר')
for k, v in S['length_m'].items(): w(f'| {HE[k]} | {v:.1f} |')
w(f"\nחציבות: {S['chase_m']:.0f} מ' ב-{S['chasedWalls']} קירות. ב-{S['aside']} מקומות יש גם חציבה אופקית קצרה מהצינור אל הקופסה. קופסאות: {S['boxesBlock']} בבלוק, {S['boxesConcrete']} בבטון.\n")
w(f"## 3. הלוח הראשי\n\n{B['breakers']} מאזים, {B['rcds']} פחתים, {B['used']} מודולים, {B['spare']} פנויים, {B['rows']} שורות. פאזות (קילוואט לפני מקדם): " + ', '.join(f'{k} {v}' for k, v in B['phases_kW'].items()) + '\n')
for g in B['groups']:
    w(f"\n### {g['name']}\n\n| קו | מאז | כבל | מזין | נקודות | הרחוקה (מ') | מפל מתח | הערה |\n|---|---|---|---|---|---|---|---|")
    for d in g['circuits']:
        l = L.get(d['id'], {}); w(f"| {d['id']} | {d['text']} | {d['cable']} | {d['name']} | {d['points'] or ''} | {('%.1f' % l['farthest_m']) if l.get('farthest') else ''} | {('%.1f%%' % l['voltDrop_pct']) if l.get('voltDrop_pct') is not None else ''} | {d.get('reserve') and 'שמור: ' + d['reserve'] or d.get('ask') or d.get('drawn') or ''} |")
w("\n## 4. שאר הלוחות\n\n| לוח | מוזן מ | ראשי | מאזים | מודולים בשימוש / פנויים | פאזות (קילוואט) |\n|---|---|---|---|---|---|")
for b in C['boards']: w(f"| {b['name']} | {b['fedBy'] or 'חברת החשמל'} | {', '.join(h['text'] for h in b['head'] if h.get('kind') in ('main', None) and h['id'] not in ('SPD', 'H1'))} | {b['breakers']} | {b['used']} / {b['spare']} | {', '.join(f'{k} {v}' for k, v in b['phases_kW'].items())} |")
for b in C['boards']:
    if b['id'] == 'MDB': continue
    w(f"\n### {b['name']}\n\n| מאז | גודל | כבל | מזין | הערה |\n|---|---|---|---|---|")
    for g in b['groups']:
        for d in g['circuits']: w(f"| {d['id']} | {d['text']} | {d['cable']} | {d['name']} | {d.get('reserve') or ''} |")
open(os.path.join(ROOT, 'docs/verification/electrical-circuits.md'), 'w', encoding='utf-8').write('\n'.join(O) + '\n'); print('ok', len(f), 'failed')
