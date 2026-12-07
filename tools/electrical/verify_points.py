#!/usr/bin/env python3
"""ח4 – verification table for the electrical points: Excel counts vs the model, per zone; heights; checks.
Writes docs/verification/electrical-points.md.  Run after propose_points.py:  python3 tools/electrical/verify_points.py
"""
import json, os
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = json.load(open(os.path.join(ROOT, 'data', 'electrical', 'points.json'), encoding='utf-8'))
T = ['מ', 'ש', 'כ', 'ת', 'ר', 'נ']
L = []
w = L.append
w('# אימות – ח4 נקודות חשמל לכל חדר (הצעה)\n')
w('נוצר ע"י `python3 tools/electrical/verify_points.py` מתוך `data/electrical/points.json` (נוצר ע"י `tools/electrical/propose_points.py`).\n')
w(f"**מקור הספירה:** {P['source'].split(' · ')[0]}\n")
w('## 1. ספירה – אקסל מול המודל\n')
w('| # | אזור | קומה | ' + ' | '.join(f'{t} אקסל / מודל' for t in T) + ' | מפסקים | סטייה |')
w('|' + '---|' * (len(T) + 5))
for z in P['zones']:
    dev = sum(abs(z['placed'][t] - z['counts'][t]) for t in T)
    w(f"| {z['excelRow']} | {z['name']} | {z['floor']} | " + ' | '.join(f"{z['counts'][t]} / {z['placed'][t]}" for t in T) + f" | {z['switches']} | {'✔ 0' if dev == 0 else '✘ ' + str(dev)} |")
s = P['summary']
w(f"| | **סה\"כ** | | " + ' | '.join(f"**{s['excel'][t]} / {s['placed'][t]}**" for t in T) + f" | {s['switchStations']} | |")
w('')
w('לא הוצבו (אין תוכנית פיתוח / חזיתות – ח6):\n')
for n in P['notPlaced']:
    w(f"- שורה {n['excel']} – {n['name']}: " + ', '.join(f'{k} {v}' for k, v in n['counts'].items() if v) + f" – {n['why']}")
w('\n## 2. גבהי התקנה (מעל הריצוף הגמור) – טבלה מקובלת, זמני (E6)\n')
used = Counter(p['heightKey'] for p in P['points'] if p.get('heightKey'))
w('| מפתח | גובה (מ\') | נקודות במודל |')
w('|---|---|---|')
for k, v in P['heights'].items():
    if k.startswith('_'): continue
    w(f'| {k} | {v:.2f} | {used.get(k, 0)} |')
w('\n## 3. תקרה וצנרת\n')
w(f"- הנמכת גבס בקומת הקרקע: ‎+{P['dropRel']:.2f} ({P['dropStatus']}) – נקודות התקרה וצנרת התקרה בתוך ההנמכה. בממ\"ד, בקומה א', ביחידת הדיור ומעל החלל הכפול – צנרת ביציקת התקרה.")
w(f"- קרניז LED היקפי: {s['coves_m']:.1f} מ' – " + ', '.join(f"{z['name']} {z['cove']['length_m']:.1f} מ'" for z in P['zones'] if z['cove']))
w('- צנרת (סכמטי, במקביל לצירי הבית): ' + ', '.join(f'{k} {v:.0f} מ\'' for k, v in s['conduit_m'].items()) + f" · סה\"כ {s['conduitTotal_m']:.0f} מ'")
ceil = Counter((p['floor'], p.get('ceiling', '').split(' ‎')[0]) for p in P['points'] if p['mount'] == 'ceiling')
w('- נקודות תקרה לפי סוג תקרה: ' + ', '.join(f'{fl} – {c}: {n}' for (fl, c), n in sorted(ceil.items())))
w('\n## 4. בדיקות\n')
bad = [c for c in P['checks'] if not c['ok']]
kinds = Counter(c['ref'].split('/')[-1] for c in P['checks'])
w(f"{len(P['checks'])} בדיקות ({', '.join(f'{k}: {v}' for k, v in kinds.items())}), **נכשלו {len(bad)}**.\n")
for c in bad: w(f"- ✘ {c['ref']}: {c['text']}")
if P['warnings']:
    w('\nאזהרות:\n'); [w(f'- {x}') for x in P['warnings']]
w('\nסוגי בדיקות: ספירה לכל סוג נקודה בכל אזור מול האקסל · גובה כל נקודת קיר לפי הטבלה · שקעים ונקודות כוח בחדרים רטובים ≥ 0.60 מ\' ממרכז המקלחת · אין נקודת תקרה ביחידת הדיור מתחת לרצפת הממ"ד (GS7) · חלל ההנמכה למיני מרכזי ≥ 30 ס"מ.')
out = os.path.join(ROOT, 'docs', 'verification', 'electrical-points.md')
open(out, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('wrote', os.path.relpath(out, ROOT), f'– {len(bad)} failed')
