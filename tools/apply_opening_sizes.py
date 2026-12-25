#!/usr/bin/env python3
"""openings.json (sizes) -> the openings / lintels / shutter boxes of data/architecture/blocks.json, in place.

tools/extract_blocks.py cannot be re-run on its own any more (later corrections of the runs live in blocks.json), so a change of
an opening size is applied here: every opening is narrowed about its own centre, its lintel follows (same bearing, or up to
the concrete it already touched), and the block counts / quantities are recounted. Only narrowing is supported.
Run after tools/extract_openings.py + tools/extract_mamad.py:   python3 tools/apply_opening_sizes.py [--check]"""
import json, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_blocks as XB
ROOT = XB.ROOT; r3 = XB.r3; J = XB.J
P = 'data/architecture/blocks.json'


def main(check=False):
    B, CFG = J(P), J('data/config/blocks.json'); before = json.dumps(B, sort_keys=True)
    OP = {o['id']: o for o in J('data/architecture/openings.json')['openings']}
    BL, BH, bear = CFG['block']['length_m'], CFG['block']['height_m'], CFG['lintel']['bearing_m']['value']
    log = []
    for w in B['walls']:
        a, b = w['axisITM']; L = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5; u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        touched = False
        for o in w['openings']:         # a window over the joint of two merged parts was cut only in the part of its centre (F02, a toilet window half swallowed, Avihai 25.12.2026)
            q = OP.get(o['id'])
            if not q or not o.get('clip') or not w.get('mergedFrom') or sum(x['id'] == o['id'] for x in w['openings']) > 1: continue
            c = (q['centerITM'][0] - a[0]) * u[0] + (q['centerITM'][1] - a[1]) * u[1]; lo, hi = r3(max(0, c - q['width_m'] / 2)), r3(min(w['length_m'], c + q['width_m'] / 2))
            if o['s0'] - lo < 0.004 and hi - o['s1'] < 0.004: continue
            log.append((w['id'], o['id'], 'over the joint', (o['s0'], o['s1']), (lo, hi))); touched = True; o['s0'], o['s1'] = lo, hi
            o['clip'] = [k for k, v in (('L', c - q['width_m'] / 2 < -0.004), ('R', c + q['width_m'] / 2 > w['length_m'] + 0.004)) if v]
            mine = [lt for lt in w['lintels'] if lt['opening'] == o['id']]; m = next(lt for lt in mine if not lt.get('stubOf')); w['lintels'] = [lt for lt in w['lintels'] if lt is m or lt not in mine]
            m['s0'], m['s1'] = min(lt['s0'] for lt in mine), max(lt['s1'] for lt in mine); m['length_m'] = r3(m['s1'] - m['s0']); m['bearL_m'], m['bearR_m'] = r3(max(0, lo - m['s0'])), r3(max(0, m['s1'] - hi))
            m['continues'] = []; m.pop('continuedIn', None)
            if m['s1'] > w['length_m'] - 0.005: m['onConcrete'] = sorted(set(m['onConcrete']) | {'R'})     # the run ends on concrete (FW6)
        for o in w['openings']:
            q = OP.get(o['id'])
            if not q or q.get('castFrame'): continue
            c = (q['centerITM'][0] - a[0]) * u[0] + (q['centerITM'][1] - a[1]) * u[1]; lo, hi = c - q['width_m'] / 2, c + q['width_m'] / 2
            old = (o['s0'], o['s1'], o['z1'])
            o['s0'], o['s1'] = r3(max(o['s0'], lo)), r3(min(o['s1'], hi))
            if (w.get('variant') or {}).get('show') != 'changed' and abs(o['z1'] - q['headRel']) > 0.001: o['z1'] = q['headRel']
            if max(abs(x - y) for x, y in zip(old, (o['s0'], o['s1'], o['z1']))) < 0.002: o['s0'], o['s1'], o['z1'] = old; continue
            touched = True; log.append((w['id'], o['id'], old, (o['s0'], o['s1'], o['z1'])))
            for lt in w.get('lintels') or []:
                if lt['opening'] != o['id']: continue
                if abs(lt['z0'] - old[2]) < 0.002: lt['z0'] = o['z1']
                if lt['s1'] <= old[0] + 0.002 or lt['s0'] >= old[1] - 0.002: continue      # a piece beside the opening
                if lt['bearL_m'] >= bear - 0.001: lt['s0'] = r3(o['s0'] - bear)
                if lt['bearR_m'] >= bear - 0.001: lt['s1'] = r3(o['s1'] + bear)
                lt['bearL_m'], lt['bearR_m'] = r3(max(0, o['s0'] - lt['s0'])), r3(max(0, lt['s1'] - o['s1'])); lt['length_m'] = r3(lt['s1'] - lt['s0'])
        for lt in w.get('lintels') or []:     # less than one course up to the concrete: a lintel block does not fit and is not needed –
            o = next((o for o in w['openings'] if o['id'] == lt['opening']), None)      # only a strip between the opening and the beam (Avihai 24.12.2026, LT-G16)
            if not o or lt.get('closure') or lt['z1'] - lt['z0'] >= BH - 0.005 or abs(lt['z1'] - w['topRel']) > 0.005: continue
            lt.update(closure=True, s0=o['s0'], s1=o['s1'], bearL_m=0.0, bearR_m=0.0, length_m=r3(o['s1'] - o['s0']), onConcrete=[], shortBearing=[]); touched = True; log.append((w['id'], lt['id'], 'closure'))
        if touched:
            w['blocksFull'], w['blocksCut'], w['courses'], ar = XB.count_blocks(w['length_m'], w['bottomRel'], w['topRel'], w['openings'] + (w.get('lintels') or []) + (w.get('voids') or []), BL, BH, w.get('bond'), w.get('courseDatum'))
            w['area_m2'] = r3(ar); w['bonding'] = XB.bonding_q(w, BL, BH, CFG['bonding'])
    for b in B['shutterBoxes']:
        q = OP[b['opening']]; b['width_m'] = q['width_m']
        if (b.get('variant') or {}).get('show') != 'changed': b['headRel'] = q['headRel']
        if b.get('frameTop_m') and b['opening'] == 'G17': b['frameTop_m'] = 0.0     # the 4 cm was the interior casing
    Q = defaultdict(lambda: defaultdict(float))
    for w in B['walls']:
        if (w.get('variant') or {}).get('show') == 'changed': continue
        t = round(w['thickness_m'] * 100)
        for k, v in (('full', w['blocksFull']), ('cut', w['blocksCut']), ('m2', w['area_m2'])): Q[w['floor']][f't{t}_{k}'] += v
    if log: B['quantities'] = {fl: {k: (round(v, 2) if k.endswith('m2') else int(v)) for k, v in sorted(q.items())} for fl, q in Q.items()}
    same = before == json.dumps(B, sort_keys=True)
    if check:
        print('blocks.json openings', 'match openings.json' if same else 'DIFFER – run tools/apply_opening_sizes.py'); sys.exit(0 if same else 1)
    json.dump(B, open(os.path.join(ROOT, P), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for l in log: print(*l)


if __name__ == '__main__': main('--check' in sys.argv)
