#!/usr/bin/env python3
"""Where every beam bar lies along its beam, read from the bar stroke itself on the rebar sheets (K-12, K-22, K-32, K-42), not from
the place of its text. For each bar callout (`pt` in floors.json / k400.json): the thick parallel stroke next to it, its two end hooks,
the check drawn length + hooks = the written L, and the two ends projected on the beam axis -> from_m, to_m, hook_cm [start, end].
A callout with no stroke that fits its L keeps no from_m: the viewer says that its place is an estimate.
The section of the beam: which @ belongs to the stirrup (the one beside its L=) and which to the side bars.
Run after build_k400.py, before wall_cage.py: python3 tools/plans/beam_bars.py [--check]"""
import json, math, os, re, sys
import pymupdf
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import extract_rebar as X
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
R = J('data/structure/rebar.json'); r3 = lambda v: round(float(v), 3); PT = 72 / 2.54 / 50   # pt per 1 cm of the house at 1:50
TOL = 6      # cm: drawn length against the written L (a bar drawn to the cover line, not to the millimetre)


def strokes(page):
    """every black thick segment, and the bars: collinear pieces joined"""
    seg = []
    for d in page.get_drawings():
        c = d.get('color')
        if not c or max(c) > .05 or (d.get('width') or 0) < 1.3: continue
        for it in d['items']:
            if it[0] == 'l': seg.append((it[1].x, it[1].y, it[2].x, it[2].y))
    return seg, X.bar_lines(page)


def hooks(seg, horiz, lat, end):
    """length (cm) of a short stroke that leaves the end of the bar square to it"""
    best = 0
    for x1, y1, x2, y2 in seg:
        if horiz: a, b, c1, c2, sq = x1, x2, y1, y2, abs(x1 - x2) < .3
        else: a, b, c1, c2, sq = y1, y2, x1, x2, abs(y1 - y2) < .3
        L = abs(c1 - c2) / PT
        if sq and abs((a + b) / 2 - end) < 1.2 and min(abs(c1 - lat), abs(c2 - lat)) < 1.2 and 5 < L < 60: best = max(best, L)
    return round(best)


def section_pairs(page, sec):
    """(stirrup, side bars) of a section: the closed stirrup is the L= of the section with the @ written right beside it (not L=220, the
    U-bar of the slab edge); a spacing that belongs to no L= is the side bars on the two faces ("2 o8 @20")"""
    pt, texts = sec['pt'], sec['stirrups']; T = []
    for bl in page.get_text('dict')['blocks']:
        for l in bl.get('lines', []):
            t = ''.join(s['text'] for s in l['spans']).strip(); c = ((l['bbox'][0] + l['bbox'][2]) / 2, (l['bbox'][1] + l['bbox'][3]) / 2)
            if abs(c[0] - pt[0]) < 130 and pt[1] - 260 < c[1] < pt[1] + 10: T.append((c, t))
    at = [q for q in T if re.match(r'^\d*\s*ï\d+\s*@\s*\d+$', q[1])]; Ls = [q for q in T if q[1] in texts and q[1].startswith('L=') and q[1] != 'L=220']
    spec = lambda t: [int(v) for v in re.search(r'ï(\d+)\s*@\s*(\d+)', t).groups()]
    stir = None
    if Ls and at:
        L = min(Ls, key=lambda q: math.dist(q[0], pt)); q = min(at, key=lambda q: math.dist(q[0], L[0]))
        if math.dist(q[0], L[0]) < 20: d, sp = spec(q[1]); stir = {'dia': d, 'spacing_cm': sp, 'L_cm': int(L[1][2:])}
    left = [t for t in texts if '@' in t]
    for t in texts:                                   # one spacing for every bent bar with an L of its own
        if t.startswith('L='):
            k = next((x for x in left if spec(x)[1] == 15), None)
            if k: left.remove(k)
    side = None
    if left: d, sp = spec(left[0]); side = {'dia': d, 'spacing_cm': sp, 'perRow': 2}
    return stir, side


def main():
    P, K = J('data/plans/floors.json'), J('data/plans/k400.json')
    pg, st = {}, {}
    for sh, S in X.SHEETS.items(): pg[sh] = pymupdf.open(os.path.join(ROOT, S['pdf']))[0]; st[sh] = strokes(pg[sh])
    rb = {(b['sheet'], b['id']): b for b in R['beams']}
    old = json.dumps([P, K], ensure_ascii=False); n = ok = 0; miss = []
    todo = [(e, 'axis', e['rebarSheet']) for F in P['floors'] for e in F['elements'] if e['kind'] == 'beam'] + [(b, 'axisITM', b.get('rebarSheet')) for b in K['beams']]
    for e, ax, sh in todo:
        if not sh or sh not in pg: continue
        pl = R['placement'][sh]; t, tg = pl['translation_pt'], pl['geometrySheetTranslation_pt']
        itm = lambda x, y: X.F.sheet2itm(x + t[0] + tg[0], y + t[1] + tg[1])
        seg, (BH, BV) = st[sh]; A, B = e[ax][0], e[ax][-1]; L = math.dist(A, B); u = [(B[i] - A[i]) / L for i in (0, 1)]
        for b in e.get('bars', []):
            for k in ('from_m', 'to_m', 'hook_cm'): b.pop(k, None)
            if not b.get('pt') or not b.get('length_cm'): continue
            n += 1; best = None
            for horiz, LL in ((True, BH), (False, BV)):
                lat, al = (b['pt'][1], b['pt'][0]) if horiz else b['pt']
                for l in LL:
                    if abs(l[0] - lat) > 14 or not l[1] - 6 <= al <= l[2] + 6: continue
                    hk = [hooks(seg, horiz, l[0], l[1]), hooks(seg, horiz, l[0], l[2])]; d = (l[2] - l[1]) / PT + sum(hk) - b['length_cm']
                    key = (abs(d) > TOL, abs(l[0] - lat) if abs(d) <= TOL else abs(d))      # the nearest stroke of the right length
                    if best is None or key < best[4]: best = (d, horiz, l, hk, key)
            if best is None or abs(best[0]) > TOL: miss.append(f"{sh} {e['id']} {b['text'].replace('ï', 'ø')} {'' if best is None else round(best[0])}"); continue
            _, horiz, l, hk, _ = best; q = [itm(v, l[0]) if horiz else itm(l[0], v) for v in l[1:]]
            s = [sum((p[i] - A[i]) * u[i] for i in (0, 1)) for p in q]
            off = max(abs((p[0] - A[0]) * u[1] - (p[1] - A[1]) * u[0]) for p in q)
            if abs(math.dist(*q) - abs(s[1] - s[0])) > .02: miss.append(f"{sh} {e['id']} {b['text']} לא מקביל לקורה"); continue
            if s[0] > s[1]: s.reverse(); hk = hk[::-1]
            b.update(from_m=r3(s[0]), to_m=r3(s[1]), hook_cm=hk); ok += 1
        sec = e.get('section')
        if sec and sec.get('pt'):
            sec['stirrup'], sec['sideBars'] = section_pairs(pg[sh], sec)
            r = next((r for r in e['rebar'] if r['desc'].startswith('חישוקים')), None); s = sec['stirrup']
            if r and s:
                kg = lambda d: d * d / 162; Lb = e['length_m']; src = f"{sh} חתך {sec.get('title') or e['id']}"
                c = float(math.ceil(Lb / (s['spacing_cm'] / 100) - 1e-6) + 1)
                r.update(desc=f"חישוקים ø{s['dia']}@{s['spacing_cm']} L={s['L_cm']}", dia=s['dia'], count=c, length_m=s['L_cm'] / 100, total_m=r3(c * s['L_cm'] / 100), kg=round(c * s['L_cm'] / 100 * kg(s['dia']), 1), src=src, status='source')
                e['rebar'] = [x for x in e['rebar'] if not x['desc'].startswith('ברזל צד')]; g = sec['sideBars']
                if g:
                    # side rows between the top and the bottom layer, a pair (one bar on each face) in every row
                    rows = max(0, math.ceil((e['depth_m'] - .10) / (g['spacing_cm'] / 100) - 1e-6) - 1)
                    sec['sideRows'] = rows; c = float(2 * rows)
                    if rows: e['rebar'].append({'desc': f"ברזל צד 2ø{g['dia']}@{g['spacing_cm']}", 'dia': g['dia'], 'count': c, 'length_m': Lb, 'total_m': r3(c * Lb), 'kg': round(c * Lb * kg(g['dia']), 1), 'src': src, 'status': 'source'})
        elif sec: sec.setdefault('stirrup', None)
    for F in P['floors']: F['rebarKg'] = round(sum(r.get('kg') or 0 for e in F['elements'] for r in e['rebar']), 1)
    print(f'{ok} / {n} bars placed by their stroke'); [print('  הערכה:', m) for m in miss]
    if '--check' in sys.argv: sys.exit(0 if json.dumps([P, K], ensure_ascii=False) == old else 1)
    if '--dry' in sys.argv: return P
    for p, d in (('data/plans/floors.json', P), ('data/plans/k400.json', K)): open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, **({'indent': 1} if 'k400' in p else {'separators': (',', ':')})))


if __name__ == '__main__': main()
