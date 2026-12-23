#!/usr/bin/env python3
"""One table per structural sheet: element | size on the sheet | size in the model | deviation -> docs/verification/sheet-tables.md

Sources: docs/verification/sheet-check.json (run tools/sheet_check.py first: dimension strings and tags of the DXF),
data/structure/rebar.json (sections K-12 / K-22 / K-32 / K-42), data/plans/k400.json (pile table) and the circles drawn on K-400.
Run: python3 tools/sheet_tables.py
"""
import glob, json, math, os, re
import numpy as np, pymupdf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
C = J('docs/verification/sheet-check.json'); R = J('data/structure/rebar.json'); K = J('data/plans/k400.json')
SECT = {'K-11': 'K-12', 'K-21': 'K-22', 'K-31': 'K-32', 'K-41': 'K-42'}
lv = lambda v: '‎' + (f'{v:+.2f}' if v else '±0.00')
ok = lambda d, t: 'תואם' if d <= t else None


def why(sh, d):
    """the reason of a dimension that is not matched (checked one by one, 23.12.2026)"""
    t = d['text']
    if sh == 'K-11' or (sh == 'K-21' and t in ('14', '37', '60', '89')): return 'חלון מרתף, רוחב לפי האדריכל (#254)'
    if sh == 'K-31': return 'קו 1456 אינו פן של אלמנט' if t in ('18', '12') else 'קיר 60 בפינת הפרגולה. במודל הוא רשום בגג, ולכן המדידה תפסה פן שכן'
    if t in ('18', '2'): return 'קיר GW19 (#262)'
    return 'פינה של החומה או של הבריכה, עד 3.7 ס"מ'


def circles():
    """centre and diameter of every pile circle as drawn on K-400 (least-squares circle through the drawn points near the model's circle)"""
    page = pymupdf.open(glob.glob(os.path.join(ROOT, 'sources/structure/K-400*.pdf'))[0])[0]
    P = np.array([(q.x, q.y) for d in page.get_drawings() for i in d['items'] for q in i[1:] if isinstance(q, pymupdf.Point)])
    T = J('data/structure/piles.json')['georeference']['sheetToItm']; th, s = T['theta_rad'], T['ptPerM']; out = {}
    for p in K['piles']:
        dE, dN = p['E'] - T['tx'], p['N'] - T['ty']
        c = np.array([(dE * math.cos(th) + dN * math.sin(th)) * s, -(-dE * math.sin(th) + dN * math.cos(th)) * s]); r = p['diameter_m'] / 2 * s
        q = P[np.abs(np.hypot(*(P - c).T) - r) < 1.7]
        for _ in range(6):   # refit on the points that stay on the circle
            A = np.c_[2 * q, np.ones(len(q))]; x = np.linalg.lstsq(A, (q ** 2).sum(1), rcond=None)[0]; rr = math.sqrt(x[2] + x[0] ** 2 + x[1] ** 2)
            e = np.abs(np.hypot(*(q - x[:2]).T) - rr); q = q[e <= max(.12, np.median(e) * 2)]
        ang = np.degrees(np.arctan2(*(q - x[:2]).T)); out[p['id']] = {'off_cm': float(np.hypot(*(x[:2] - c)) / s * 100), 'dia_cm': rr * 2 / s * 100, 'n': len(q), 'arc': len({int(a // 30) for a in ang})}
    return out


def main():
    o = ['# טבלה לכל גיליון: תוכנית מול מודל', '', 'נוצר אוטומטית: `python3 tools/sheet_check.py && python3 tools/sheet_tables.py`. מידות בס"מ, מפלסים במטרים יחסית ל-±0.00 (280.50).', '']
    # ---- K-400
    ci = circles(); bad = []
    rows = ['| כלונס | קוטר: תוכנית / מודל | ראש: תוכנית / מודל | אורך: תוכנית / מודל | מרחק מרכז מהעיגול המשורטט | סטייה |', '|---|---|---|---|---|---|']
    for p in K['piles']:
        t = p['table']; top = float(re.search(r'-?[\d.]+', t['top']).group()); D, L = float(t['dia']), float(t['minEmbed']) / 100; c = ci[p['id']]
        full = c['arc'] >= 8 and c['n'] >= 12; off = f"{c['off_cm']:.1f}" if full else 'העיגול מוסתר'
        dev = [x for x in (abs(D - p['diameter_m'] * 100) > .1 and 'קוטר', abs(top - p['headRel']) > .005 and 'ראש', abs(L - p['length_m']) > .01 and 'אורך', full and c['off_cm'] > 1 and 'מיקום') if x]
        bad += [f"{p['id']}: {', '.join(dev)}"] if dev else []
        rows.append(f"| {p['id']} | {D:.0f} / {p['diameter_m'] * 100:.0f} | {lv(top)} / {lv(p['headRel'])} | {L:.1f} / {p['length_m']:.1f} | {off} | {', '.join(dev) or 'תואם'} |")
    o += ['## K-400 – כלונסאות', '', f"{len(K['piles'])} כלונסאות מול טבלת הכלונסאות ומול העיגולים בתוכנית. חריגות: {'; '.join(bad) or 'אין'}.", ''] + rows + ['']
    print('K-400', len(K['piles']), 'bad', bad, 'hidden', sum('מוסתר' in r for r in rows))
    # ---- geometry sheets
    B = {(b['geomSheet'], b['id']): b for b in R['beams']}
    for sh, sec in SECT.items():
        tg = [t for t in C['tags'] if t['sheet'] == sh and t['model'] != 'במודל' and t['tag']]
        o += [f'## {sh}', '', '| אלמנט | תווית בגיליון | מודל | חתך ' + sec + ' | סטייה |', '|---|---|---|---|---|']; nb = 0
        fm = lambda v: ' / '.join(f'{x:g}' for x in v[:-1]) + f' , {lv(v[-1])}' if isinstance(v, list) and len(v) > 1 else str(v)
        for t in tg:
            b = B.get((sh, t['id'])); s = b and b.get('section'); note = '–'; dev = [] if t['ok'] else ['תווית']
            if s and b['width_m']:
                w, h = round(b['width_m'] * 100), round(b['depth_m'] * 100); dims = s['dims']
                ow, oh = w in dims, h in dims
                near = lambda v: min((x for x in dims if 0 < abs(x - v) <= 3 and x != w), key=lambda x: abs(x - v), default=None)
                note = f"{w if ow else 'לא כתוב'} / {h if oh else (near(h) or 'לא כתוב')}"
                if s.get('typical'): note += ' (חתך טיפוסי)'
                if not oh and near(h): dev.append(f'גובה בחתך {near(h)}')
                if sh == 'K-21' and t['id'] == 'B-51': dev.append('רוחב בחתך 25 (#259)')
            nb += bool(dev); o.append(f"| {t['id']} | {' ; '.join(fm(v) for v in t['tag'])} | {fm(t['model'])} | {note} | {', '.join(dev) or 'תואם'} |".replace(' ; ', ', '))
        dm = C['sheets'][sh]['dims']; far = [d for d in dm if d['dev_cm'] is None or abs(d['dev_cm']) > 1 or max(abs(m) for m in d['miss_cm'] if m is not None) > 1] if dm else []
        o += ['', f"**מידות כתובות (קווי מידה):** {len(dm) - len(far)} מתוך {len(dm)} תואמות עד 1 ס\"מ." + ('' if not far else ' היתר:'), '']
        if far:
            o += ['| מידה בגיליון | מודל | סטייה | סיבה |', '|---|---|---|---|'] + [f"| {d['text']} | {'–' if d['model_cm'] is None else d['model_cm']} | {'אין פאה במודל בנקודה הזאת' if d['dev_cm'] is None else d['dev_cm']} | {why(sh, d)} |" for d in far] + ['']
        print(sh, 'tags', len(tg), 'with a note', nb, 'dims', len(dm) - len(far), '/', len(dm))
    open(os.path.join(ROOT, 'docs/verification/sheet-tables.md'), 'w', encoding='utf-8').write('\n'.join(o) + '\n')


if __name__ == '__main__':
    main()
