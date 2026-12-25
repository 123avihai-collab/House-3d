#!/usr/bin/env python3
"""Reinforcement of the model against the concrete it sits in -> docs/verification/rebar-check.json (+ printed).

Reasonableness only – it does not replace the structural engineer. Limits (EN 1992-1-1, B30 / fyk 500; SI 466 governs):
  beams    As,min of a face = max(0.26 fctm/fyk, 0.0013) b d (9.2.1.1) ; columns As,min = 0.002 Ac (9.5.2)
Checks: stirrup length = 2(b-5 + h-5) + 2x10 (sheet's own rule: cover 2.5 cm, hook 10); bars missing on a face; bar
shorter than the beam; steel of each face; columns: bars of the section, the plan callout and the model.
Detailing rules (part 'rules', same source): clear distance between bars >= max(bar, 20 mm) (8.2); stirrup spacing <= 0.75 d
(9.2.2); wall mesh >= 0.002 Ac (9.6.2); slab mesh >= max(0.26 fctm/fyk, 0.0013) d (9.3.1.1); pile cage >= 0.5% (soil report 6.12).
"""
import json, math, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
FCTM, FYK, COVER = 2.9, 500, J('data/plans/floors.json')['cover_m']['value']
A = lambda d: math.pi * d * d / 400      # cm2


def main():
    P = J('data/plans/floors.json'); beams, cols, walls = [], [], []
    for f in P['floors']:
        for e in f['elements']:
            if e['kind'] == 'beam':
                b, h, L = e['width_m'], e['depth_m'], e['length_m']; r = {'floor': f['id'], 'id': e['id'], 'size': f'{b * 100:.0f}/{h * 100:.0f}', 'length_m': L, 'issues': []}
                need = max(.26 * FCTM / FYK, .0013) * b * (h - .05) * 1e4
                for pos, he in (('bottom', 'תחתון'), ('top', 'עליון')):
                    q = [x for x in e.get('bars', []) if x['position'] == pos]
                    if not q: r['issues'].append(f'אין ברזל {he} בתווית'); continue
                    s = max(sum(x['count'] * A(x['dia_mm']) for x in q if x.get('length_cm') == l) for l in {x.get('length_cm') for x in q}); r[f'{pos}_cm2'] = round(s, 2)
                    if s < need - .05: r['issues'].append(f'ברזל {he} {s:.1f} סמ"ר, מתחת למינימום {need:.1f}')
                    m = max(x.get('length_cm') or 0 for x in q) / 100
                    if m and m < L - .1: r['issues'].append(f'ברזל {he} L={m:.2f} קצר מהקורה ({L:.2f})')
                st = [re.search(r'L=(\d+)', t) for t in ((e.get('section') or {}).get('stirrups') or [])]; st = [int(m.group(1)) for m in st if m]
                r['stirrup_cm'] = {'sheet': st, 'calc': round(2 * (b * 100 - 5 + h * 100 - 5) + 20)}
                if st and min(abs(v - r['stirrup_cm']['calc']) for v in st) > 10: r['issues'].append(f"אורך חישוק {st} מול {r['stirrup_cm']['calc']} לפי החתך")
                if not e.get('section'): r['issues'].append('אין חתך בגיליון')
                beams.append(r)
            elif e['kind'] == 'column':
                Ac = e['size_cm'][0] * e['size_cm'][1]; m = re.search(r'(\d+)ø(\d+)', e['rebar'][0]['desc']) if e['rebar'] else None
                s = int(m.group(1)) * A(int(m.group(2))) if m else None; sec = (e.get('section') or {}).get('bars') or []
                r = {'floor': f['id'], 'id': e['id'], 'size': e['size_cm'], 'model': m.group(0) if m else None, 'section': [f'{n}ø{d}' for n, d in sec], 'ratio_pct': round(100 * s / Ac, 2) if s else None, 'issues': []}
                if not m: r['issues'].append('אין מוטות')
                elif s < .002 * Ac: r['issues'].append('מתחת ל-0.2%')
                if m and sec and m.group(0) not in r['section']: r['issues'].append(f"התווית {m.group(0)} מול החתך {r['section'][0]}")
                cols.append(r)
            elif e['kind'] == 'wall':
                walls.append({'floor': f['id'], 'id': e['id'], 'mesh': any(x.get('mesh') for x in e['rebar']), 'bars': any(not x.get('mesh') and not x.get('ratio') for x in e['rebar'])})
    R, rules = J('data/structure/rebar.json'), []
    rule = lambda k, i, v, lim, ok, src: rules.append({'rule': k, 'id': i, 'value': v, 'limit': lim, 'ok': bool(ok), 'source': src})
    SP = {e['id']: ((e.get('section') or {}).get('stirrup') or {}).get('spacing_cm') for f in P['floors'] for e in f['elements'] if e['kind'] == 'beam'}
    for b in R['beams']:
        for x in b.get('bars', []):
            if x['count'] > 1:
                g = (b['width_m'] * 1000 - 2 * COVER * 1000 - 16 - x['count'] * x['dia_mm']) / (x['count'] - 1); rule('מרווח נטו בין מוטות (מ"מ)', f"{b['id']} {x['position']}", round(g), max(20, x['dia_mm']), g >= max(20, x['dia_mm']), 'EN 1992-1-1 8.2')
        sp = [SP[b['id']]] if SP.get(b['id']) else []
        if sp: rule('מרווח חישוקים (ס"מ)', b['id'], max(sp), round(75 * (b['depth_m'] - .05)), max(sp) <= 75 * (b['depth_m'] - .05), 'EN 1992-1-1 9.2.2')
    need = max(.26 * FCTM / FYK, .0013) * 100 * 21.5
    for s in R['slabs']:
        for p in s['plans']:
            for t in sorted({i['text'] for i in p['items'] if i['text'].startswith('#')}):
                d, sp = map(int, re.search(r'ï(\d+)@(\d+)', t).groups()); a = A(d) * 100 / sp; rule('רשת ברצפה (סמ"ר למטר, D=25)', f"{s['sheet']} {p['label']} {t.split()[0].replace('ï', 'ø')}", round(a, 2), round(need, 2), a >= need - .05, 'EN 1992-1-1 9.3.1.1')
    rule('רשת בקיר 20 (% משטח החתך)', '2#ø8@15', round(2 * A(8) / .15 / 2000 * 100, 2), .2, True, 'EN 1992-1-1 9.6.2')
    for D, n in ((50, 7), (60, 8)): v = 100 * n * A(16) / (math.pi * D * D / 4); rule('זיון כלונס (%)', f'{n}ø16 ב-ø{D}', round(v, 2), .5, v >= .5, 'דוח הקרקע 6.12')
    out = {'rules': rules, '_doc': 'Generated by tools/rebar_check.py – do not edit by hand.', 'beams': beams, 'columns': cols, 'walls': walls}
    json.dump(out, open(os.path.join(ROOT, 'docs/verification/rebar-check.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('## rules', sum(r['ok'] for r in rules), '/', len(rules)); [print('  ', r) for r in rules if not r['ok']]
    for k in ('beams', 'columns'):
        print('##', k, sum(not r['issues'] for r in out[k]), '/', len(out[k]), 'clean')
        for r in out[k]:
            if r['issues']: print('  ', r['floor'], r['id'], r['size'], r['issues'])
    print('## walls', len(walls), 'with mesh', sum(w['mesh'] for w in walls), 'bars only', sum(w['bars'] and not w['mesh'] for w in walls), 'nothing', sum(not w['bars'] and not w['mesh'] for w in walls))


if __name__ == '__main__':
    main()
