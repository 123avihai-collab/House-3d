"""Outside plaster outside, inside plaster inside - on elements that are seen from both (25.12.2026, Avihai: "round the door there is suddenly another colour").

  split_beams    a beam between a room and the outside carried one type for the whole beam: the outer side was drawn and counted as interior plaster.
                 Every side / soffit now follows the space in front of it; the outer part is a record of its own (key ...|out).
  split_reveals  the jambs and the head of an opening in an outer wall: exterior up to the window frame, interior behind it. The place of the frame:
                 data/architecture/windows.json; an opening with no frame in the data (the entrance door): the middle of the wall, provisional.
  base_strips    display only: the plaster ends on the paving finish level, so with the paving switched off a strip of bare block / beam showed under it.
                 The sheet is drawn down to the concrete slab; not in the quantities.
"""
import json
import math
import os

import shapely
from shapely.geometry import LineString, Point, Polygon

WHY_OUT = 'צד חיצוני של אלמנט שנמצא בין חדר לחוץ - טיח חוץ'


def split_beams(G):
    """before keyed(BEAMSURF)"""
    B, r3, out, n = G['BEAMSURF'], G['r3'], [], 0
    lim_ = G['PRM']['scaffoldAbove_m']; rooms = G['ROOM_BY']
    for b in B:
        out.append(b)
        if b['defaultType'] == 'exterior': continue
        parts = b['sides'] + b['flats']; far = [x for x in parts if not x.get('room') and not (x.get('part') and in_wall(G, x))]
        if not far or len(far) == len(parts): 
            if far: b['defaultType'] = 'exterior'; b['typeReason'] = WHY_OUT; b['room'] = None; b['roomType'] = 'outdoor'; n += 1
            continue
        ids = {id(x) for x in far}; A = sum(x['area'] for x in parts) or 1; a = sum(x['area'] for x in far); k = b.get('scaffoldArea') or 0
        o = dict(b, sides=[x for x in b['sides'] if id(x) in ids], flats=[x for x in b['flats'] if id(x) in ids], area=r3(a), net=r3(a), room=None, roomType='outdoor', scaffoldArea=r3(k * a / A),
                 defaultType='exterior', typeReason=WHY_OUT, outer=True)
        b['sides'] = [x for x in b['sides'] if id(x) not in ids]; b['flats'] = [x for x in b['flats'] if id(x) not in ids]
        b['area'] = b['net'] = r3(sum(x['area'] for x in b['sides'] + b['flats'])); b['scaffoldArea'] = r3(k * (1 - a / A)); out.append(o); n += 1
    B[:] = out
    return n


def in_wall(G, x):
    """a soffit / top with no room in front of it although it lies between rooms (the depth of a doorway): stays inside"""
    from shapely.ops import unary_union
    fl = G['floor_of_z'](x['z'])
    c = G.setdefault('_INSIDE', {})
    if fl not in c: c[fl] = unary_union([Polygon(r['ringITM']).buffer(0) for r in G['ROOMS'] if r['floor'] == fl and r['type'] not in ('court', 'outdoor')]).buffer(0.2, join_style=2).buffer(-0.2, join_style=2)
    return c[fl].contains(Polygon(x['ringITM']).representative_point())


def cut(q, at, d, keep):
    """the part of a quad [E, N, z] x 4 on one side of the plane at (E, N) with normal d"""
    f = lambda p: ((p[0] - at[0]) * d[0] + (p[1] - at[1]) * d[1]) * keep; out = []
    for i, p in enumerate(q):
        r = q[(i + 1) % len(q)]; a, b = f(p), f(r)
        if a >= -1e-6: out.append(p)
        if (a > 1e-6 and b < -1e-6) or (a < -1e-6 and b > 1e-6): t = a / (a - b); out.append([round(p[k] + (r[k] - p[k]) * t, 4) for k in range(3)])
    return out if len(out) == 4 else None


def split_reveals(G):
    """after trim: REVS records -> an outer and an inner record"""
    R, r3, room_at, out, log = G['REVS'], G['r3'], G['room_at'], [], []
    W = {w['id']: w for w in json.load(open(os.path.join(G['ROOT'], 'data/architecture/windows.json'), encoding='utf-8'))['items']}
    for r in R:
        jam = [q for q in r['quads'] if q['part'] == 'jamb'] or r['quads']; w = W.get(r['opening']); P = [p for q in r['quads'] for p in q['q']]
        c = (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)); z = sum(p[2] for p in P) / len(P)
        if w: d, at = w['vITM'], None
        elif jam[0]['part'] == 'jamb':
            a, b = jam[0]['q'][0], jam[0]['q'][1]; L = math.dist(a[:2], b[:2]); d, at = ((b[0] - a[0]) / L, (b[1] - a[1]) / L), c
        else: out.append(r); continue
        t = (r['depth'] or 0.2) / 2 + 0.12; f, k = (room_at((c[0] + d[0] * t * s, c[1] + d[1] * t * s), z) for s in (1, -1))
        if bool(f) == bool(k): out.append(r); continue            # between two rooms / two open spaces: one type
        rm = f or k; d = (-d[0], -d[1]) if f else d                # d: towards the outside
        if w:
            v = sum(w['frameV']) / 2; at = (w['originITM'][0] + w['vITM'][0] * v, w['originITM'][1] + w['vITM'][1] * v)
        parts = {1: [], -1: []}
        for q in r['quads']:
            for s in (1, -1):
                y = cut(q['q'], at, d, s)
                if y and area(y) > 1e-4: parts[s].append(dict(q, q=y))
        inn = 'wet' if rm['type'] == 'wet' else 'interior'; tot = sum(area(q['q']) for s in parts for q in parts[s]) or 1
        for s, ty, tag, why in ((1, 'exterior', '|out', 'גליף מהצד החיצוני של המשקוף - טיח חוץ'), (-1, inn, '', r['typeReason'])):
            if not parts[s]: continue
            a = sum(area(q['q']) for q in parts[s]); key = r['key'].replace('#', tag + '#'); o = G['OVR'].get(key)
            out.append(dict(r, quads=parts[s], key=key, area=r3(r['area'] * a / tot), net=r3(r['net'] * a / tot), beads=r3(r['beads'] / 2), scaffoldArea=r3((r['scaffoldArea'] or 0) * a / tot),
                            defaultType=ty, type=o['type'] if o else ty, overridden=bool(o), typeReason=why, **({} if w else dict(status='provisional', note='הגבול בין טיח חוץ לפנים הונח באמצע עובי הקיר'))))
        log.append((r['opening'], len(parts[1]), len(parts[-1])))
    R[:] = out
    return log


def area(q):
    a = [q[1][i] - q[0][i] for i in range(3)]; b = [q[3][i] - q[0][i] for i in range(3)]; c = [q[2][i] - q[1][i] for i in range(3)]
    x = lambda u, v: math.sqrt((u[1] * v[2] - u[2] * v[1]) ** 2 + (u[2] * v[0] - u[0] * v[2]) ** 2 + (u[0] * v[1] - u[1] * v[0]) ** 2)
    e = [q[3][i] - q[1][i] for i in range(3)]
    return (x(a, b) + x(c, e)) / 2


def base_strips(G, SKIN, grid):
    """-> filler records (display only) between the slab and the paving finish"""
    A = json.load(open(os.path.join(G['ROOT'], 'data/site/gate-apron.json'), encoding='utf-8')); L = G['CFG']['bare']
    dry = lambda x: x['type'] != 'membrane'      # the waterproofing of the basement wall goes up behind the paving: a layer of its own, not plaster
    H = dict(G, FACES=[f for f in G['FACES'] if dry(f)], PAVE=None, LOW=dict(L, apron=Polygon(A['ringITM']).buffer(0.03), apronZ=min(A['ringH']) - G['H0'])); r3 = G['r3']
    S, res = SKIN.analyse(H, patches=[p for p in G['PATCHES'] if dry(p)], grid=grid)
    res = [r for r in res if r['kind'] == 'v' and not r.get('soil')]; own = {q['id'] for q in G['SLABS'] if q['id'][:2] == 'GS' and q.get('zone') in ('house', 'mamad')}   # the edge of the house slab is a part of the facade, not the riser of a step
    P = [p for p in SKIN.make_patches(S, res, G) if p['roomType'] in ('court', 'outdoor') and (p['defaultType'] == 'exterior' or (p['owner'] in own and p['defaultType'] == 'none'))]
    V = [(x, x.get('shift') or 0.0) for x in [*G['FACES'], *[p for p in G['PATCHES'] if p['vertical']], *[s for b in G['BEAMSURF'] for s in b['sides']]] if not x.get('hidden')]
    out = []
    for p in P:
        m = Point((p['a'][0] + p['b'][0]) / 2, (p['a'][1] + p['b'][1]) / 2); best = (9, 0.0)      # the plane of the sheet above it
        for x, sh in V:
            if x['normal'][0] * p['normal'][0] + x['normal'][1] * p['normal'][1] < 0.999 or not x['z0'] - 0.1 < p['z1'] < x['z1']: continue
            dd = LineString([x['a'], x['b']]).distance(m)
            if dd < min(best[0], 0.1): best = (dd, max(0.0, sh + (x['a'][0] - m.x) * p['normal'][0] + (x['a'][1] - m.y) * p['normal'][1]))
        out.append(dict(kind='filler', vertical=True, a=p['a'], b=p['b'], normal=p['normal'], z0=p['z0'], z1=p['z1'], length=p['length'], area=0, net=0, floor=p['floor'], room=None, roomType='outdoor',
                        type='exterior', defaultType='exterior', overridden=False, shift=r3(max(best[1], L['front_m'])),
                        typeReason='המשך הטיח מתחת לפני הריצוף עד הבטון - תצוגה בלבד, לא בכמויות', source='tools/finishes/sides.py base_strips()', key=f"{p['floor']}|base|{p['owner']}#{len(out) + 1}"))
    return out


def close_seams(G, SKIN, g, slit, wide):
    """display only: two sheets of one plane may leave a slit of up to about a cm between them (the grid of the patches) and the beam behind it shows as a
    coloured line. `seam` = [at a, at b, down, up]: how far the sheet is drawn over its edge - only where the skeleton goes on behind that edge"""
    prisms = SKIN.model_prisms(G); T = shapely.STRtree([p['poly'] for p in prisms]); n = 0
    pieces = [x for x in [*G['FACES'], *[p for p in G['PATCHES'] if p['vertical']], *G['FILLERS'], *[s for b in G['BEAMSURF'] for s in b['sides']]] if not x.get('hidden') and math.dist(x['a'], x['b']) > 1e-3]
    ty = {id(s): b['type'] for b in G['BEAMSURF'] for s in b['sides']}
    def solid(x, y, z):
        q = Point(x, y); return any(prisms[int(i)]['bottom'] < z < prisms[int(i)]['top'] for i in T.query(q, predicate='within'))
    for x in pieces:
        a, b = x['a'], x['b']; L = math.dist(a, b); u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); m = x['normal']; k = [0, 0, 0, 0]
        at = lambda s, z: solid(a[0] + u[0] * s - m[0] * 0.01, a[1] + u[1] * s - m[1] * 0.01, z)
        S = [L * f for f in (0.08, 0.35, 0.65, 0.92)]; Z = [x['z0'] + (x['z1'] - x['z0']) * f for f in (0.08, 0.35, 0.65, 0.92)]
        side = lambda i, e: ([(-e, z) for z in Z], [(L + e, z) for z in Z], [(s, x['z0'] - e) for s in S], [(s, x['z1'] + e) for s in S])[i]
        for i in range(4):
            t = side(i, g); e = next((e for e in (wide, g) if all(at(*q) for q in side(i, e))), None)      # wide = the 2 cm grid of the patches (the edge lines round U01, Avihai 25.12.2026)
            if e: k[i] = e
            elif i > 1 and ty.get(id(x), x.get('type')) == 'exterior' and all(at(s, z + (slit - g) * (1 if i == 3 else -1)) for s, z in t): k[i] = slit      # an open slit between two elements of the facade
        if any(k): x['seam'] = k; n += 1
    return n


def wrong_side(G):
    """the permanent check (verify_coverage.py): a drawn sheet of inside plaster that looks at the open air, or outside plaster in a room -> [(key, area)]"""
    from shapely.ops import unary_union
    room_at, bad = G['room_at'], []; drawn = {t['id'] for t in G['TYPES']['types'] if t.get('drawn', True) is not False}; IN = {}
    def inside(x, y, z):
        if room_at((x, y), z): return True
        fl = G['floor_of_z'](z)      # the depth of a doorway between two rooms
        if fl not in IN: IN[fl] = unary_union([Polygon(r['ringITM']).buffer(0) for r in G['ROOMS'] if r['floor'] == fl and r['type'] not in ('court', 'outdoor')]).buffer(0.2, join_style=2).buffer(-0.2, join_style=2)
        return IN[fl].contains(Point(x, y))
    P = [(f, f, f['key'], f['net']) for f in [*G['FACES'], *[p for p in G['PATCHES'] if p['vertical']]]] + [(b, s, b['key'], s['area']) for b in G['BEAMSURF'] for s in b['sides']]
    for own, x, key, a in P:
        if own['type'] not in drawn or own.get('overridden') or x.get('hidden') or a < 0.02: continue
        z = (x['z0'] + x['z1']) / 2; d = (x.get('shift') or 0) + 0.1
        q = [((x['a'][0] + (x['b'][0] - x['a'][0]) * t + x['normal'][0] * d, x['a'][1] + (x['b'][1] - x['a'][1]) * t + x['normal'][1] * d)) for t in (0.2, 0.5, 0.8)]
        n = sum(inside(*c, z) for c in q)
        if (n == 0 and own['type'] != 'exterior') or (n == 3 and own['type'] == 'exterior'): bad.append((key, round(a, 2), own['type']))
    return sorted(bad, key=lambda t: -t[1])
