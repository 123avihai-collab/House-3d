#!/usr/bin/env python3
"""Every m³ of concrete is counted once (rule in floors.json concreteRule): slab, then column, then wall, then beam; what an element shares
with one counted before it is taken off. Writes overlap_m3 / netVolume_m3 / overlapWith per element and overlapPairs per sheet, and the same
for the pile caps and the piles of K-400. Run after sync_floors.py and build_k400.py."""
import json, math, os, sys
from collections import defaultdict
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ORDER, HE = ['slab', 'column', 'wall', 'beam', 'cap', 'pile'], dict(slab='רצפה', column='עמוד', wall='קיר', beam='קורה', cap='ראש כלונס', pile='כלונס')

def shape(e):
    k = e['kind']
    if k == 'beam':
        (a, b), (c, d) = e['axis']; L = math.hypot(c - a, d - b); nx, ny = -(d - b) / L * e['width_m'] / 2, (c - a) / L * e['width_m'] / 2
        return Polygon([(a + nx, b + ny), (c + nx, d + ny), (c - nx, d - ny), (a - nx, b - ny)])
    if k == 'wall': return unary_union([Polygon(r, (e.get('holesBy') or [[]] * len(e['rings']))[i] or None).buffer(0) for i, r in enumerate(e['rings'])])
    return Polygon(e['ring'], e.get('holes') or None).buffer(0)

def run(solids):   # [(record, kind, polygon, z0, z1, sheet)] -> per element shared volume, pairs per sheet
    solids = sorted(solids, key=lambda s: ORDER.index(s[1])); pairs = defaultdict(lambda: defaultdict(float))
    for i, (e, k, g, z0, z1, sh) in enumerate(solids):
        near = [s for s in solids[:i] if s[3] < z1 - 1e-6 and s[4] > z0 + 1e-6 and s[2].intersects(g)]
        zs = sorted({z0, z1, *[z for s in near for z in s[3:5] if z0 < z < z1]}); by = defaultdict(float)
        for a, b in zip(zs, zs[1:]):
            left = g
            for kind in ORDER:
                cut = [s[2] for s in near if s[1] == kind and s[3] < (a + b) / 2 < s[4]]
                if cut: u = left.intersection(unary_union(cut)); by[kind] += u.area * (b - a); left = left.difference(u)
        tot = round(sum(by.values()), 3); vol = e.get('volume_m3', g.area * (z1 - z0))
        for f in ('overlap_m3', 'netVolume_m3', 'overlapWith'): e.pop(f, None)
        if tot > .005: e['overlap_m3'], e['netVolume_m3'], e['overlapWith'] = tot, round(max(0, vol - tot), 3), [HE[q] for q, v in by.items() if v > .001]
        for q, v in by.items(): pairs[sh][f'{HE[q]}/{HE[k]}'] += v
    return {s: sorted([[n, round(v, 2)] for n, v in p.items() if v >= .005], key=lambda x: -x[1]) for s, p in pairs.items()}

def main():
    fp, kp = (os.path.join(ROOT, 'data/plans', f) for f in ('floors.json', 'k400.json')); P, K = json.load(open(fp)), json.load(open(kp))
    S = [(e, e['kind'], shape(e), e['bottomRel'], e['topRel'], F['id']) for F in P['floors'] for e in F['elements']]
    for c in K['pileCaps']: S.append((c, 'cap', Polygon(c['ringITM']).buffer(0), c['bottomRel'], c['topRel'], 'K-400'))
    for p in K['piles']: S.append((p, 'pile', Point(p['E'], p['N']).buffer(p['diameter_m'] / 2, 32), p.get('tipRel', p['headRel'] - p['length_m']), p['headRel'], 'K-400'))
    R = run(S); tot = defaultdict(float)
    for F in P['floors']:
        F['overlapPairs'] = R.get(F['id'], [])
        for n, v in F['overlapPairs']: tot[n] += v
    P['concreteRule']['pairs'] = sorted([[n, round(v, 2)] for n, v in tot.items()], key=lambda x: -x[1])
    s = lambda L: round(sum(x.get('overlap_m3', 0) for x in L), 3); c, p, f = s(K['pileCaps']), s(K['piles']), round(sum(tot.values()), 2); n = sum(1 for x in K['piles'] if x.get('overlap_m3'))
    K['overlaps'] = dict(pileCaps_m3=c, piles_m3=p, floors_m3=f, total_m3=round(c + p + f, 2), text=f"ראש הכלונס הכפול PC6-6A נכנס לרצפת הקרקע ולקורות ({c:.2f} מ\"ק), ו-{n} ראשי כלונסאות נכנסים לבטון שמעליהם ({p:.2f} מ\"ק). הנפח הזה נספר פעם אחת, ברצפה ובקורות. יחד עם החפיפות בקומות ({f:.2f} מ\"ק) סך הכל {c + p + f:.2f} מ\"ק שנספרים פעם אחת בלבד.")
    if '--check' in sys.argv: print(P['concreteRule']['pairs'], K['overlaps']['text']); return
    open(fp, 'w', encoding='utf-8').write(json.dumps(P, ensure_ascii=False, separators=(',', ':')))
    json.dump(K, open(kp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); print(K['overlaps']['text'])
if __name__ == '__main__': main()
