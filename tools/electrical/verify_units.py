#!/usr/bin/env python3
"""ח1ב – מסמך אימות ללוחות יחידות הדיור: docs/electrical/03-unit-panels.md (מתוך data/electrical/units.json). הרצה: python3 tools/electrical/verify_units.py"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = json.load(open(os.path.join(ROOT, 'data/electrical/units.json'), encoding='utf-8')); H0 = 280.5
pt = lambda q: ' → '.join(f"({p[0]-179500:.2f}, {p[1]-576200:.2f}, {p[2]-H0:+.2f})" for p in q)
rows = '\n'.join(f"| {u['panel']['id']} | {u['name']} | {u['door']} | {u['panel']['fromDoor_m']:.2f} | {u['panel']['bottomAbs']-H0:+.2f} / {u['panel']['topAbs']-H0:+.2f} | {u['feeder']['protection']} | {u['feeder']['cable']} | {u['feeder']['wallLength_m']:.1f} | {u['feeder']['length_m']:.1f} |" for u in d['units'])
chk = '\n'.join(f"| {c['ref']} | {c['clear_m']} | {c['required_m']} | {'תקין' if c['ok'] else '**נכשל**'} | {c['note']} |" for c in d['checks'])
steps = '\n'.join(f"| {s['n']} | {s['title']} | `{s['step']}` | {s['text']} |" for s in d['steps'])
pts = '\n'.join(f"| {u['feeder']['id']} | {pt(u['feeder']['ground3d'])} | {pt(u['feeder']['wall3d'])} |" for u in d['units'])
warn = '\n'.join(f"- {u['name']}: {u['warning']}" for u in d['units'] if u.get('warning'))
doc = f"""# ח1ב – לוח לכל יחידת דיור, ישירות מהפילר (הצעה, 24.12.2026)

**מעמד:** הצעה. אין תוכנית חשמל. חשמלאי מוסמך צריך לאשר, וקונסטרוקטור ויועץ איטום את המעבר בקיר המרתף.
- נתונים: `data/electrical/units.json`, נוצר ע"י `python3 tools/electrical/propose_units.py` (קלט: `tools/electrical/units-inputs.json`).
- מסמך זה: `python3 tools/electrical/verify_units.py`.

**החלטה:** {d['decision']}.

![במודל](screenshots/h1b-units-3d.png)

## 1. מבנה

```
רחוב → מונה חברת החשמל → מפסק ראשי בפילר 3×63A
  ├ 3×50A → לוח הבית → לוח הבריכה
  ├ 3×25A → מונה SM-U1 → לוח יחידה 1
  └ 3×25A → מונה SM-U2 → לוח יחידה 2
```

נפילה בלוח הבית, או במאז שמזין אותו בפילר, לא נוגעת ביחידות. אם המפסק הראשי של הפילר נופל, כולם נופלים. ניתוק מלא דורש חיבור נפרד מחברת החשמל לכל יחידה (#302).

## 2. מיקום וההזנה

| לוח | יחידה | פתח כניסה | מרחק מהפתח (מ') | תחתית / ראש | הגנה | כבל | בתוך הקיר (מ') | סה"כ צינור (מ') |
|---|---|---|---|---|---|---|---|---|
{rows}

- **באדמה:** {d['trench']['note']}.
- **בקיר המרתף:** {d['sleeve']['note']}.
- לוח יחידה 1 זז: קודם עמד בפיר המדרגות הפתוח, מחוץ לדלת היחידה. עכשיו הוא בפנים.

{warn}

## 3. סדר הביצוע

| # | שלב | שלב במודל | מה עושים |
|---|---|---|---|
{steps}

## 4. טבלת אימות ({d['summary']['checks']} בדיקות, {d['summary']['failed']} נכשלו)

| בדיקה | מרווח (מ') | נדרש (מ') | תוצאה | הערה |
|---|---|---|---|---|
{chk}

המרווחים הנדרשים הם ערכי תכנון, לא דרישת תקן. "קו הבית" נבדק שוב מול הנתונים של היום, בלי לשנות את התוואי שאושר ב-10.11.2026.

## 5. תוואים (E, N יחסית ל-179500 / 576200, H יחסית ל-±0.00)

| קו | באדמה | בקיר |
|---|---|---|
{pts}

## 6. פתוח

E15 גודל ההזנה לפי העומס הסופי · E16 שינוי U07 לדלת · E18 הקירות הפנימיים של היחידות · #301 השרוול והצינורות בקיר · #302 חיבור אחד או שלושה.
"""
open(os.path.join(ROOT, 'docs/electrical/03-unit-panels.md'), 'w', encoding='utf-8').write(doc); print('docs/electrical/03-unit-panels.md')
