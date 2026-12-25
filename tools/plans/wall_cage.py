#!/usr/bin/env python3
"""The reinforcement of the 60 wall at the pergola corner (RW21) and of the 30 wall it is one casting with (FW1), read from the drawing
on K-32: the dots are the vertical bars, the thick rectangles the horizontal bars, the thin lines the clamps. Written on the sheet:
"2 meshes in every 30 wall", "an extra mesh for casting the wall", cast the 30 wall with 2 meshes along its full length and then tie the
extra mesh with clamps. Not written: bar diameter, the vertical spacing -> `est`. The long bars (3o16 L=685 top and bottom) belong to
B-27 (they lap its 3o12 there) and run under the wall to B-30; 3o16 L=710 top is on K-42.
-> data/plans/floors.json: `cage` on FW1 and on both parts of RW21, `context` on RW21. Run after beam_bars.py."""
import json, math, os, sys
import beam_bars as B
R, F = B.R, B.X.F; r3 = B.r3; PT = B.PT
SH = 'K-32'; EST = {'dia_mm': 8, 'pitchV_cm': 15, 'clampV_cm': 60,
                    'why': 'הקוטר והפסיעה האנכית לא כתובים ב-K-32. הוצג כמו רשת הקיר היחידה שכתובה בגיליונות (K-42: 2#ø8@15/15), קלמרות לפי הפרט הטיפוסי ב-K-33 (ø8@60/60).'}


def frame(sh):
    pl = R['placement'][sh]; t, tg = pl['translation_pt'], pl['geometrySheetTranslation_pt']; G = F.G; th = G['theta_rad']
    def inv(E, N):
        dx, dy = E - G['tx'], N - G['ty']; a, b = dx * math.cos(th) + dy * math.sin(th), -dx * math.sin(th) + dy * math.cos(th)
        return a * G['ptPerM'] - tg[0] - t[0], -b * G['ptPerM'] - tg[1] - t[1]
    return (lambda x, y: [r3(v) for v in F.sheet2itm(x + t[0] + tg[0], y + t[1] + tg[1])]), inv


def main():
    P = B.J('data/plans/floors.json'); el = {(f['id'], e['id']): e for f in P['floors'] for e in f['elements'] if e['kind'] in ('wall', 'beam')}
    fw, w1, w2 = el[('K-31', 'FW1')], el[('K-31', 'RW21')], el[('K-41', 'RW21')]
    itm, inv = frame(SH); page = B.pymupdf.open(os.path.join(B.ROOT, B.X.SHEETS[SH]['pdf']))[0]
    box = lambda e: (lambda q: (min(p[0] for p in q), min(p[1] for p in q), max(p[0] for p in q), max(p[1] for p in q)))([inv(*p) for p in e['rings'][0]])
    a, b = box(w1), box(fw); cut = b[1]                          # sheet y where the two walls meet
    x0, x1, y0, y1 = a[0], a[2], a[1], b[3]
    dots, thick, ties = [], [], []
    for d in page.get_drawings():
        r = d['rect']; c = d.get('color'); f = d.get('fill')
        if r.x0 < x0 - 1 or r.x1 > x1 + 1 or r.y0 < y0 - 1 or r.y1 > y1 + 1: continue
        if f is not None and max(f) < .8 and r.width < 1.6 and r.height < 1.6: dots.append(((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2))
        if c is not None and max(c) < .05:
            for it in d['items']:
                if it[0] != 'l': continue
                p, q = it[1], it[2]
                if d['width'] > 1.3 and math.dist(p, q) > 10: thick.append((p.x, p.y, q.x, q.y))
                elif d['width'] < .7 and abs(p.y - q.y) < .2 and abs(p.x - q.x) > 25: ties.append((min(p.x, q.x), max(p.x, q.x), p.y))
    cols = {}
    for x, y in dots: cols.setdefault(min(cols, key=lambda k: abs(k - x)) if cols and min(abs(k - x) for k in cols) < 3 else x, []).append((x, y))
    rows = []
    for k in sorted(cols):
        ys = []
        for _, y in sorted(cols[k], key=lambda q: q[1]):
            if not ys or y - ys[-1] > 2.5: ys.append(y)
        x = sorted(q[0] for q in cols[k])[len(cols[k]) // 2]; pit = (ys[-1] - ys[0]) / (len(ys) - 1) / PT; rows.append((x, ys)); print(f'dots x={x:.1f}: {len(ys)}, y {ys[0]:.1f}..{ys[-1]:.1f}, every {pit:.1f} cm')
    assert len(rows) == 3, 'three meshes expected'
    def longest(S):                                               # the same bar drawn twice (two rectangles share a side) is one bar
        S = sorted({tuple(round(v, 1) for v in s) for s in S}, key=lambda s: s[1] - s[2]); out = []
        for s in S:
            if not any(abs(s[0] - o[0]) < .6 and o[1] - .6 <= s[1] and s[2] <= o[2] + .6 for o in out): out.append(s)
        return sorted(out)
    V = longest((x, min(p, q), max(p, q)) for x, p, x2, q in thick if abs(x - x2) < .3 and abs(p - q) > 10)
    H = longest((p, min(x, x2), max(x, x2)) for x, p, x2, q in thick if abs(p - q) < .3)
    ties = sorted(set((round(p, 1), round(q, 1), round(y, 1)) for p, q, y in ties), key=lambda t: t[2])
    print('V', V, '\nH', H, '\nclamps', len(ties)); end = max(v[2] for v in V if v[2] < cut + 30)          # the extra mesh ends inside B-28's width
    def tier(lo, hi, extra, bottom, top):
        """the bars between two sheet lines and two levels; extra = the line where the extra mesh ends (None: not in this wall)"""
        seg, west = [], lambda x: x < rows[0][0] + 3
        for x, p, q in V:
            if west(x) and extra is None: continue
            h = min(q, extra if west(x) else hi)
            if h - max(p, lo) > 3: seg.append([itm(x, max(p, lo)), itm(x, h)])
        for y, p, q in H:
            if west(p) and extra is not None: seg.append([itm(p, min(y, extra)), itm(q, min(y, extra))])
            elif not west(p) and lo <= y < hi: seg.append([itm(p, y), itm(q, y)])
        ver = [itm(x, y) for i, (x, ys) in enumerate(rows) for y in ys if (extra is not None and y < extra if i == 0 else lo <= y < hi)]
        return {'bottomRel': bottom, 'topRel': top, 'verticals': ver, 'horizontals': seg, 'clamps': [[itm(p, y), itm(q, y)] for p, q, y in ties if y < extra] if extra is not None else []}
    meta = {'pitchDrawn_cm': round((rows[1][1][-1] - rows[1][1][0]) / (len(rows[1][1]) - 1) / PT, 1), 'est': EST, 'source': f'{SH}, ציור הזיון של הקיר והערות: "2 רשתות לכל קיר 30", "רשת נוספת ליציקת הקיר", "לקשור רשת נוספת עם קלמרות"'}
    # up to the first floor's walls the extra mesh runs on into the 30 wall beside it (FW9), as drawn; above them it ends with the 60 wall
    fw['cage'] = {'tiers': [tier(cut, 1e9, None, w1['bottomRel'], fw['topRel'])], **meta}
    for w in (w1, w2): w['cage'] = {'tiers': [tier(-1e9, cut, end, w1['bottomRel'], fw['topRel']), tier(-1e9, cut, cut - B.PT * 2.5, fw['topRel'], w2['topRel'])], **meta}
    # K-42: 3o16 L=710 top, over the wall and on along the 30 wall
    q = next(p for p in R['plan'] if p['sheet'] == 'K-42' and p.get('length_cm') == 710); pg = B.pymupdf.open(os.path.join(B.ROOT, B.X.SHEETS['K-42']['pdf']))[0]
    seg, (_, BV) = B.strokes(pg); i2, _ = frame('K-42'); l = min((l for l in BV if l[1] <= q['pt'][1] <= l[2]), key=lambda l: abs(l[0] - q['pt'][0])); hk = [B.hooks(seg, False, l[0], v) for v in l[1:]]
    assert abs((l[2] - l[1]) / PT + sum(hk) - 710) < 6
    p1, p2 = i2(l[0], l[1]), i2(l[0], l[2]); b27 = el[('K-31', 'B-27')]
    A, Z = b27['axis']; L = math.dist(A, Z); u = [(Z[i] - A[i]) / L for i in (0, 1)]; s = lambda p: r3(sum((p[i] - A[i]) * u[i] for i in (0, 1)))
    ends = [s(p1), s(p2)]; print('710', ends, hk)
    top = {'count': q['count'], 'dia_mm': q['dia_mm'], 'length_cm': 710, 'position': 'top', 'from_m': min(ends), 'to_m': max(ends), 'hook_cm': hk if ends[0] < ends[1] else hk[::-1], 'source': 'K-42 "3ø16 L=710 ב.ע"'}
    ctx = {'along': 'B-27', 'walls': ['FW1', 'FW9', 'RW6', 'RW5'], 'ends': ['B-28', 'B-30'], 'supports': ['GW2', 'GW8'], 'roofBars': top,
           'gap': {'fromRel': b27['bottomRel'], 'toRel': 4.05, 'from_m': s(w1['axis'][1]), 'to_m': 0, 'issue': '#238',
                   'text': 'מתחת לקיר, בין B-28 ל-B-30: המוטות של B-27 (3ø16) מצוירים כאן, אבל בטון במפלס הזה לא כתוב באף גיליון. הושלם במודל עד ‎+3.45, לאישור הקונסטרוקטור.'}}
    for w in (w1, w2):
        w['context'] = ctx
        w['rebar'][0]['desc'] = 'קיר 30 לכל האורך עם 2 רשתות + רשת נוספת קשורה בקלמרות (הערות K-32). קוטר הרשת לא כתוב, המשקל לפי יחס'
    for e in (fw, w1, w2): print(e['id'], [{k: len(v) for k, v in t.items() if isinstance(v, list)} for t in e['cage']['tiers']])
    print(ctx['gap'])
    open(os.path.join(B.ROOT, 'data/plans/floors.json'), 'w', encoding='utf-8').write(json.dumps(P, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__': main()
