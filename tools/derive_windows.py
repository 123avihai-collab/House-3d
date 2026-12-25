#!/usr/bin/env python3
"""Windows, stone sills (coping), door frames and roller shutters -> data/architecture/windows.json 

In : data/architecture/openings.json (sizes and family band of the permit), blocks.json (wall faces, shutter boxes, owner
     change variants), data/config/windows.json (profiles read from the permit families, slats of the shutter supplier).
Out: every opening in its own frame: u along the wall, v outward from the family centre, levels relative to ±0.00.
Shutter: roll, axle (the lightest tube that does not sag too much), weight, torque and motor for every slat type – shutter(); the
first type of autoOrder that is wide enough, carries itself and leaves minClear_m on every side of the inner box is taken.
Run after tools/apply_opening_sizes.py:  python3 tools/derive_windows.py [--check]"""
import json, math, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
r3 = lambda v: round(float(v), 3)
OUT = 'data/architecture/windows.json'


def sag(kg, W, d, wall, E, rho):
    """mid-span sag of the octagonal tube: curtain + own weight, simply supported"""
    I = math.pi / 64 * (d ** 4 - (d - 2 * wall) ** 4); q = (kg / W + math.pi * (d - wall) * wall * rho) * 9.81
    return 5 * q * W ** 4 / (384 * E * I)


def shutter(S, W, H, B, shell):
    """-> chosen slat + the whole calculation for every slat type.
    Roll: R = sqrt(r0^2 + t*L/pi) on the wound length L. The size across the finished roll is 2R + t/2 (the last layer ends on
    one side only) – checked against the maker's table and the supplier's calculator in checks()."""
    ax = [(B['v'][0] + B['v'][1]) / 2, (B['z'][0] + B['z'][1]) / 2]; D = math.hypot(ax[0] - B['slotV'], ax[1] - B['z'][0]); A, M = S['axles'], S['motor']; rows = []
    for k in S['slats']:
        t = k['roll_m']; pick = None
        for a in A['list']:
            if a['size_m'] < k['axle_m'] - 1e-9: continue
            r0 = a['size_m'] / 2; line0 = math.sqrt(max(0, D * D - r0 * r0))          # closed: from the slot straight to the axle
            T = H + max(S['strap_m'], line0 + 2 * math.pi * r0 * S['strapGrip'])      # curtain + straps, bottom edge to the end on the axle
            R = r0
            for _ in range(12):
                line = math.sqrt(max(0, D * D - R * R)); R = math.sqrt(r0 * r0 + t * max(0, T - line) / math.pi)
            env = 2 * R + t / 2; clear = min(B['height_m'], B['depth_m']) / 2 - shell - env / 2; kg = k['kg_m2'] * W * (T - S['strap_m'])
            sg = sag(kg, W, a['size_m'], a['wall_m'], A['E_Pa'], A['steel_kg_m3'])
            row = dict(slat=k['id'], axle_m=a['size_m'], axleWall_m=a['wall_m'], length_m=r3(T), roll_d_m=r3(env), clear_m=r3(clear), kg=round(kg, 1), sag_m=round(sg, 4), sagMax_m=round(A['maxSag_m_per_m'] * W, 4),
                       turns=round((R - r0) / t, 2), widthOk=W <= k['maxWidth_m'] + 1e-6, sagOk=sg <= A['maxSag_m_per_m'] * W)
            pick = row
            if row['sagOk']: break
        r0 = pick['axle_m'] / 2; q = pick['kg'] / (pick['length_m'] - S['strap_m']); Nm = 0
        for i in range(101):                                                            # the worst moment on the way up: hanging weight x lever
            up = H * (1 - i / 100); r = math.sqrt(r0 * r0 + t * max(0, pick['length_m'] - up - D) / math.pi); Nm = max(Nm, q * up * 9.81 * (r + t / 2))
        need = Nm * M['margin']; size = next((x for x in M['sizes_Nm'] if x >= need), None)
        pick.update(torque_Nm=round(need, 1), motor_Nm=size, amps=M['amps'].get(str(size)), motorD_m=M['smallBodyD_m'] if pick['axle_m'] <= M['smallAxle_m'] else M['bigBodyD_m'] if (size or 999) >= M['bigFrom_Nm'] else M['bodyD_m'],
                    ok=bool(pick['widthOk'] and pick['sagOk'] and size and pick['clear_m'] >= S['minClear_m'] - 1e-6))
        rows.append(pick)
    by = {r['slat']: r for r in rows}
    return next((by[i] for i in S['autoOrder'] if by[i]['ok']), None), rows


def opening(it, O, floors, prof, lap):
    """how the leaves move: sliding (two / three leaves) or hinged at the side (one leaf), inwards. The side is not in the plans: the leaf parks
    on the side of the nearer wall of the room. A vitrine with a floor under it stands on a track sunk in the floor build-up."""
    from shapely.geometry import LineString, Point
    o, u, v = it['originITM'], it['uITM'], it['vITM']; at = lambda a, b: (o[0] + a * u[0] + b * v[0], o[1] + a * u[1] + b * v[1])
    inside = it['wallV'][0] - O['hinge']['reach_m']; room = next((q for f, q, _ in floors if f == it['floor'] and q.contains(Point(at(0, inside)))), None)
    free = {s: round(min(LineString([at(0, inside), at(s * 20, inside)]).intersection(room.boundary).distance(Point(at(0, inside))), 20), 2) if room else None for s in (-1, 1)}
    side = 1 if room and free[1] < free[-1] else -1
    r = dict(type='slide' if it['leaves'] > 1 else 'hinge', side=side, status='provisional', source=O['source'])
    if it['leaves'] > 1: r['clear_m'] = r3((it['width_m'] - 2 * prof - lap) * (it['leaves'] - 1) / it['leaves'])   # the closed leaves overlap by one profile (js/geometry/windows.js)
    else: r['deg'] = O['hinge']['deg']
    slab = next((s for f, q, s in floors if q is room), None)
    if it['kind'] == 'vitrine' and not it.get('blockedSill') and slab is not None:
        t = O['slide']['track_m']; r['track'] = {'z': [r3(it['zRel'][0] - t), it['zRel'][0]], 'bed': [slab, r3(it['zRel'][0] - t)], 'tileGap_m': O['slide']['tileGap_m']}
    return r


def checks(S, shell):
    """the formula against published figures: [text, calculated, published, ok]"""
    out = []; m = S['makerCheck']; env = lambda r0, t, L: 2 * math.sqrt(r0 * r0 + t * L / math.pi) + t / 2
    for r in m['rows']:
        d = env(m['axle_m'] / 2, m['roll_m'], r['curtain_m']); out.append(dict(kind='maker', what=f"RS 55 SL, גובה {round(r['curtain_m'] * 100)}", calc_m=r3(d), published_m=r['D_m'], ok=abs(d - r['D_m']) <= m['tolerance_m']))
    c = S['supplierCheck']
    for k in S['slats']:
        d = env(k['axle_m'] / 2, k['roll_m'], c['opening_m'] + S['strap_m'] - S['bottomBar_m']); b = c['box_m'][k['id']]
        out.append(dict(kind='supplier', what=f"{k['label']}, פתח {round(c['opening_m'] * 100)}", calc_m=r3(d), published_m=b, ok=(b - d) / 2 >= c['okClear_m']))
    return out


def build():
    C, B = J('data/config/windows.json'), J('data/architecture/blocks.json')
    items = []; from shapely.geometry import Polygon
    from shapely.ops import unary_union
    floors = [(r['floor'], unary_union([Polygon(p['ringITM'], p.get('holesITM') or []).buffer(0) for p in r['parts']]), r['slabTop']) for r in J('data/finishes/tiling/surfaces.json')['rooms'] if r.get('parts') and r['roomType'] not in ('court', 'balcony')]
    for o in J('data/architecture/openings.json')['openings']:
        if o.get('castFrame'): continue
        door = o['kind'] == 'door'; W, ax = o['width_m'], o['axisITM']; f = o.get('family'); q = o['centerITM']
        runs = [(w, next(x for x in w['openings'] if x['id'] == o['id'])) for w in B['walls'] if any(x['id'] == o['id'] for x in w['openings'])]
        n = f['outITM'] if f else [-ax[1], ax[0]]
        w0 = next((w for w, _ in runs if not w.get('variant') or w['variant']['show'] != 'changed'), None)
        if w0:
            off = (w0['axisITM'][0][0] - q[0]) * n[0] + (w0['axisITM'][0][1] - q[1]) * n[1]; t = w0['thickness_m']
        else: off, t = 0.0, (o.get('hostThickness_m') or (2 * f['faceV'] if f else 0.2))
        base = dict(id=o['id'], floor=o['floor'], kind=o['kind'], name=o['name'], width_m=W, originITM=q, uITM=ax, vITM=n, wallV=[r3(off - t / 2), r3(off + t / 2)], wall=w0['id'] if w0 else o.get('host'),
                    status=o['status'], source=o['source'])
        if door:
            d = C['doorFrame']; items.append({**base, 'zRel': [o['sillRel'], o['headRel']], 'frameV': [r3(off - t / 2 - d['casingDepth_m']), r3(off + t / 2 + d['casingDepth_m'])]}); continue
        boxes = [b for b in B['shutterBoxes'] if b['opening'] == o['id']] or [None]
        for b in boxes:
            var = (b or {}).get('variant'); head = b['headRel'] if b else o['headRel']; bx = b['box_m'] if b else 0
            z0 = o['sillRel']
            up = max([r[1]['z0'] for r in runs if r[1]['z0'] > z0 + 0.005], default=None)      # the wall opening starts higher: an upturned beam (F10, B-28)
            it = {**base, 'headRel': r3(head), 'sillRel': z0, 'leaves': 3 if 'תלת' in o['name'] else 2 if 'דו' in o['name'] else 1, 'fixed': o['id'] in C['fixed']['ids']}
            if var: it['variant'] = var
            if up is not None: it['blockedSill'] = {'topRel': r3(up), 'note': f"הקורה מתחת לפתח גבוהה ב-{round((up - z0) * 100)} ס\"מ מהאדן שבתוכנית. החלון מוצג מראש הקורה"}; z0 = up
            cop = o['kind'] != 'vitrine'; c = C['coping']
            if cop:
                it['coping'] = {'z': [r3(z0), r3(z0 + c['thickness_m'])], 'v': [r3(off - t / 2 + c['innerSetback_m']), r3(f['faceV'] + f['sillOut_m'])], 'faceV': r3(off + t / 2), 'side_m': f['sillOut_m']}
                z0 += c['thickness_m']
            it['zRel'] = [r3(z0), r3(head - bx)]; it['frameV'] = f['frameV']
            if b:
                it['box'] = {'z': [r3(head - bx), r3(head)], 'v': [r3(off - t / 2), r3(off - t / 2 + b['depth_m'])], 'height_m': bx, 'depth_m': b['depth_m'], 'slotV': r3(off + t / 2 - C['box']['slotFromFace_m'])}
            if b and o['id'] in C['shutter']['ids']:
                pick, rows = shutter(C['shutter'], W, it['zRel'][1] - it['zRel'][0], it['box'], C['box']['shell_m'])
                it['shutter'] = {**(pick or rows[0]), 'fits': bool(pick), 'types': rows}
            own = C['opening'].get('owner', {}).get(o['id'])                                    # another way to open, asked by the owner (owner-changes.json)
            if own: it['leaves'] = own['leaves']; it['ownerChange'] = own['change']
            if not it['fixed']: it['open'] = opening(it, C['opening'], floors, C['frame']['profile_m'], C['frame']['leafProfile_m'])
            if own: it['open']['source'] = own['source']
            items.append(it)
    return {'_doc': 'Generated by tools/derive_windows.py – do not edit. u along the wall, v outward from originITM, levels relative to ±0.00.', 'rollChecks': checks(C['shutter'], C['box']['shell_m']), 'items': items}


def main():
    new = json.dumps(build(), ensure_ascii=False, indent=1); p = os.path.join(ROOT, OUT)
    if '--check' in sys.argv:
        ok = os.path.exists(p) and open(p, encoding='utf-8').read() == new; print('windows.json', 'up to date' if ok else 'STALE – run tools/derive_windows.py'); sys.exit(0 if ok else 1)
    open(p, 'w', encoding='utf-8').write(new)
    for i in json.loads(new)['items']:
        s = i.get('shutter')
        print(i['id'], i['kind'], i['width_m'], i['zRel'], (i.get('variant') or {}).get('show', ''), 'coping' if i.get('coping') else '-', {k: v for k, v in s.items() if k != 'types'} if s else '')
    for c in json.loads(new)['rollChecks']: print(c)


if __name__ == '__main__': main()
