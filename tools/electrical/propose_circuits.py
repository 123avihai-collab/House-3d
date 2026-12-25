#!/usr/bin/env python3
"""ח7 – circuits, conduits and the main panel (proposal for a licensed electrician).

The way of the power (Avihai 24.12.2026): panel -> floor fill (on the concrete, under the tiles) -> a vertical chase in the block wall
-> the box at the height of the point. Lamps: from the switch up the same wall to the ceiling. In concrete there is no chase: the conduit
is laid before the pour. Wet rooms are not crossed in the floor: up outside, over the ceiling, down to the point.
First floor (E23, Avihai 25.12.2026): a board of its own in the gallery (DB-F). Its feeder leaves the TOP of the main board, goes straight up through the slab over the entrance, runs above
the high gypsum and comes down into that board (upRiser); only the boiler lines and the unit over the kitchen rise in the kitchen wall (riser). The lamps of a room are one chain, lamp to lamp (E38). Everything here is axis-parallel in the house frame (v, u); lanes keep the lines apart.

In:  tools/electrical/circuits-inputs.json, data/electrical/points.json (tools/electrical/propose_points.py – run it first), walls, slabs, rooms.
Out: data/electrical/circuits.json (lines, chases, boxes, riser, panel).
Run: python3 tools/electrical/propose_circuits.py [--check]"""
import heapq, json, math, os, sys
from collections import defaultdict
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
r3 = lambda x: round(float(x), 3)
INP = J('tools/electrical/circuits-inputs.json'); PT = J('data/electrical/points.json')
H0 = J('data/site/origin.json')['H0']; FR = PT['frame']; O, U, V = FR['origin'], FR['u'], FR['v']
RT, CH, RS, RR = INP['routing'], INP['chase'], INP['riser'], INP['roofRiser']
loc = lambda p: ((p[0] - O[0]) * V[0] + (p[1] - O[1]) * V[1], (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1])
itm = lambda v, u: (O[0] + v * V[0] + u * U[0], O[1] + v * V[1] + u * U[1])
out3 = lambda q: [r3(c) for c in itm(q[0], q[1])] + [r3(H0 + q[2])]
poly = lambda ring: Polygon([loc(p) for p in ring]).buffer(0)

# ---------------------------------------------------------------- walls, rooms, slabs
GR, FI, FM, ST = J('data/structure/floor-ground.json'), J('data/structure/floor-first.json'), J('data/structure/framing.json'), J('data/architecture/rooms.json')['rooms']
tiling = J('data/finishes/tiling/surfaces.json'); supply = J('data/electrical/supply.json'); units = J('data/electrical/units.json')
holed = lambda w: poly(w['footprintITM']).difference(unary_union([poly(h) for h in w.get('holesITM') or []]))
CONC = [(fl, w['id'], holed(w), w['bottomRel'], w['topRel']) for fl, ws in (('ground', GR['walls'] + GR['columns']), ('first', FI['walls'] + FI['columns']), ('unit', FM['basementWalls'])) for w in ws]
BLK = []
for w in J('data/architecture/blocks.json')['walls'] + J('data/architecture/unit-layout.json')['walls']:
    if (w.get('variant') or {}).get('show') == 'changed': continue
    a, b = (loc(q) for q in w['axisITM']); L = math.dist(a, b); d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    BLK.append(dict(w=w, id=w['id'], fl=w['floor'], a=a, d=d, n=(-d[1], d[0]), L=L, t=w['thickness_m'], poly=LineString([a, b]).buffer(w['thickness_m'] / 2, cap_style=2)))
# n = left of the axis, the same side sense as js/geometry/blocks.js
for b in BLK: b['hit'] = prep(b['poly'].buffer(0.012))
CHIT = [(i, prep(p.buffer(0.012)), z0, z1) for _, i, p, z0, z1 in CONC]
rooms = [(r['floor'], r.get('type') or next((t['roomType'] for t in tiling['rooms'] if t['room'] == r['key']), None), poly(r['ringITM'])) for r in ST]
slabTop = {fl: min(t['slabTop'] for t in tiling['rooms'] if t['floor'] == fl and t['slabTop'] is not None and t['area'] > 6) for fl in ('unit', 'ground', 'first')}
FM_SOFFIT = next(q['bottomRel'] for q in GR['slab'] if q['id'] == 'GS1')
FS = {s['id']: s for s in GR['ceiling']['slab']}; ROOF = max(r['topRel'] for r in FI['roofLevels'])
FS1, FS2 = FS['FS1'], FS['FS2']; gal = next(poly(t['ringITM']) for t in tiling['rooms'] if t['floor'] == 'first' and 'חלל עולה' in (t['roomName'] or ''))
stair = next(s for s in J('data/structure/stairs.json')['stairs'] if s['id'] == 'ST2')
checks, warnings = [], []
chk = lambda ref, ok, text: checks.append({'ref': ref, 'ok': bool(ok), 'text': text})

# outside: the boundary walls stand behind the lamps too; the beams of the pergola and the pool wall only carry them
PW = [(w['id'], poly(w['ringITM']), w['bottomRel'], w['topRel']) for w in J('data/structure/perimeter.json')['walls']]
for i_, p_, a_, b_ in PW: CONC.append(('site', i_, p_, a_, b_)); CHIT.append((i_, prep(p_.buffer(0.012)), a_, b_))
for b_ in GR['ceiling']['beams']:
    if b_['id'] in ('B-28', 'B-30'): CHIT.append((b_['id'], prep(LineString([loc(q) for q in b_['axisITM']]).buffer(b_['width_m'] / 2 + 0.012, cap_style=2)), b_['bottomRel'], b_['topRel']))
POOL = J('data/structure/pool.json'); poolOut = poly(POOL['pool']['outerITM']); gutter = poly(POOL['gutter']['ringOuterITM'])
CHIT.append(('קיר הבריכה', prep(poolOut.exterior.buffer(0.25)), -2.4, -0.15))


def host(v, u, z, n):
    """the wall right behind a face point: ('block', wall, s, t) / ('concrete', id) / (None, None)"""
    for back in (0.03, 0.07):
        q = Point(v - n[0] * back, u - n[1] * back)
        for b in BLK:
            if b['w']['bottomRel'] - 0.2 <= z <= b['w']['topRel'] + 0.02 and b['hit'].contains(q):
                s = (v - b['a'][0]) * b['d'][0] + (u - b['a'][1]) * b['d'][1]; t = (v - b['a'][0]) * b['n'][0] + (u - b['a'][1]) * b['n'][1]
                return 'block', b, s, t
        for i, p, z0, z1 in CHIT:
            if z0 - 0.2 <= z <= z1 + 0.05 and p.contains(q): return 'concrete', i, 0, 0
    return None, None, 0, 0


# ---------------------------------------------------------------- ways: a grid, short and with few turns
G = RT['grid_m']


class Net:
    """cheapest ways inside an area; slower beside walls and through block walls, never through concrete"""
    def __init__(self, area, walls=(), near=None):
        self.a = prep(area); self.area = area; self.wall = unary_union(list(walls)) if walls else None; self.w = prep(self.wall) if walls else None; self.near = prep(near) if near is not None else None; self.c = {}; self.o = 0

    def lane(self, o):
        """the same area on a grid moved by the lane of the circuit, so the lines lie side by side"""
        n = object.__new__(Net); n.__dict__.update(self.__dict__); n.o = o; n.c = self.__dict__.setdefault('lanes', {}).setdefault(o, {}); return n

    def at(self, k): return (k[0] * G + self.o, k[1] * G + self.o)

    def cost(self, k):
        if k not in self.c:
            p = Point(self.at(k))
            self.c[k] = None if not self.a.contains(p) else RT['blockCrossFactor'] if self.w and self.w.contains(p) else RT['nearWallFactor'] if self.near and self.near.contains(p) else 1.0
        return self.c[k]

    def cell(self, v, u):
        i, j = round((v - self.o) / G), round((u - self.o) / G); best = None
        for r in range(0, 9):
            for a in range(i - r, i + r + 1):
                for b in range(j - r, j + r + 1):
                    if max(abs(a - i), abs(b - j)) == r and self.cost((a, b)) is not None:
                        x = self.at((a, b)); d = math.hypot(x[0] - v, x[1] - u)
                        if best is None or d < best[0]: best = (d, (a, b))
            if best and best[0] <= r * G: return best[1]
        return best[1] if best else None

    def way(self, tree, goals, used, bundle=None, start=None):
        """from any cell of the tree to the first of the goals. Beside lines already laid it is cheaper: the lines run together and part at the rooms
        (Avihai 24.12.2026: "cables run together and split to the rooms")"""
        gs = list(goals); hc = {}; bf = RT['bundleFactor']; bundle = bundle or {}
        def h(k):   # never more than the real rest of the way
            if k not in hc: hc[k] = min(abs(k[0] - g[0]) + abs(k[1] - g[1]) for g in gs) * G * bf
            return hc[k]
        D = {}; P = {}; start = start or {}; H = [(h(k) + start.get(k, 0), i, k, None) for i, k in enumerate(tree)]; heapq.heapify(H); n = len(H)
        for _, _, k, _ in H: D[(k, None)] = start.get(k, 0)
        while H:
            d, _, k, dr = heapq.heappop(H); d -= h(k)
            if d > D.get((k, dr), 9e9) + 1e-9: continue
            if k in goals:
                path, s = [], (k, dr)
                while s: path.append(s[0]); s = P.get(s)
                return path[::-1]
            for e in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                m = (k[0] + e[0], k[1] + e[1]); c = self.cost(m)
                if c is None: continue
                nd = d + G * c * (bf if m in bundle and not used.get(m) else 1) * (1 + RT['sameLaneFactor'] * used.get(m, 0)) + (RT['turnCost_m'] if dr and dr != e else 0)
                if nd < D.get((m, e), 9e9) - 1e-9: D[(m, e)] = nd; P[(m, e)] = (k, dr); n += 1; heapq.heappush(H, (nd + h(m), n, m, e))
        return None


def corners(net, cells):
    q = [net.at(k) for k in cells]; o = q[:1]
    for i in range(1, len(q) - 1):
        if abs((q[i][0] - q[i - 1][0]) - (q[i + 1][0] - q[i][0])) > 1e-6 or abs((q[i][1] - q[i - 1][1]) - (q[i + 1][1] - q[i][1])) > 1e-6: o.append(q[i])
    return o + q[-1:] if len(q) > 1 else o


treads = unary_union([poly(t[k]) for t in stair.get('treads') or [] for k in t if k.startswith(('footprint', 'ring'))] or [Polygon()])
void = box(*treads.bounds).buffer(-0.03, join_style=2) if not treads.is_empty else Polygon()
def dry(fl): return [gal if (r[2].intersection(gal).area > 0.5 * gal.area and fl == 'first') else r[2] for r in rooms if r[0] == fl and r[1] in ('dry', 'kitchen', 'basement')]
def ofType(fl, t): return [r[2] for r in rooms if r[0] == fl and r[1] == t]
concAt = lambda z: unary_union([p for fl, i, p, z0, z1 in CONC if z0 - 0.05 <= z <= z1 - 0.05])
blkAt = lambda z: [b['poly'] for b in BLK if b['w']['bottomRel'] - 0.05 <= z <= b['w']['topRel']]


def area_net(rs, z, minus=()):
    a = unary_union([r.buffer(RT['reach_m'], join_style=2) for r in rs]).difference(unary_union([concAt(z).buffer(-0.02), *[m for m in minus]]))
    ws = blkAt(z); return Net(a, ws, unary_union([concAt(z), *ws]).buffer(RT['wallNear_m']))


SOFFIT = min(p['soffitRel'] for p in PT['points'] if p.get('inDrop') and p.get('soffitRel') is not None and p['floor'] == 'ground')   # the conduits above the gypsum are clipped to the concrete, not hung in the air
HIGHZ = min(p['soffitRel'] for p in PT['points'] if p.get('inDrop') and p.get('soffitRel') is not None and p['floor'] == 'first')
HIGH = [Polygon([loc(q) for q in c_['ringITM']]).buffer(0) for c_ in (lambda d_: d_['ceilings'] + d_['sealedCeilings'])(J('data/finishes/plaster/surfaces.json')) if c_['z'] > 6 and c_['floor'] in ('ground', 'first')]
NETS = {}; BUN = defaultdict(dict); USED = defaultdict(dict)   # what is already laid in every lane: the next line moves aside
def floor_net(fl, mamad):
    k = (fl, mamad)
    if k not in NETS:
        wet = [w.buffer(-RT['reach_m'], join_style=2) for w in ofType(fl, 'wet')]
        NETS[k] = area_net(dry(fl) + (ofType(fl, 'mamad') if mamad else []), slabTop[fl] + 0.05, wet + ([void, box(RS['v'][0] - 0.1, RS['face_u'] - 0.12, RS['v'][1] + 0.1, RS['face_u'] + RS['boxDepth_m'] + 0.04)] if fl == 'ground' else []))
    return NETS[k]
def ceil_net(kind, fl, zone):
    high = kind == 'plenum' and (fl == 'first' or zone == 'G-LIV'); k = (kind, fl, zone if kind == 'slab' and fl == 'ground' else 'high' if high else None)
    if k not in NETS:
        rs = [r[2] for r in rooms if r[0] == fl and r[1] != 'court']
        if high: NETS[k] = area_net([lp_ for lp_ in HIGH], 6.60)   # under the roof slab: the first floor and the double height are one ceiling
        elif kind == 'plenum': NETS[k] = area_net([r[2] for r in rooms if r[0] == fl and r[1] != 'mamad'], SOFFIT - RT['clip_m'], [void])
        elif kind == 'roof': NETS[k] = Net(unary_union([holed(x) for x in FI['ceiling']['slab']]))
        else: NETS[k] = Net(unary_union([r.buffer(0.6, join_style=2) for r in rs]))
    return NETS[k]


# ---------------------------------------------------------------- outside: under the paving, in the pour of the parking, in the ground of the gardens
OD = INP['outdoor']; EXT = {r['room'][4:]: unary_union([poly(p['ringITM']) for p in r['parts']]) for r in J('data/finishes/tiling/exterior.json')['rooms']}
SLAB = {q['id']: q['topRel'] for q in GR['slab']}; PAVED = ('GS2', 'GS4', 'GS5', 'GS6', 'GS8', 'GS3', 'STP1')
paved = {k: EXT[k].buffer(0.02) for k in PAVED if k in EXT}
lot = unary_union([p for _, p, _, _ in PW]).convex_hull.difference(unary_union([p for _, p, _, _ in PW])); garden = lot.difference(unary_union(list(EXT.values())).buffer(0.01)); garden = unary_union([garden.intersection(box(-9, 17.7, 3.5, 30)), garden.intersection(box(-9, -9, 7.4, 0.96))])
apron = poly(J('data/site/gate-apron.json')['ringITM'])
channel = poly(POOL['channel']['outerITM'])
def outNet():
    if 'out' not in NETS:
        house = unary_union([r[2] for r in rooms if r[0] == 'ground'] + [p for fl, i, p, z0, z1 in CONC if fl in ('ground', 'site')] + [b['poly'] for b in BLK if b['fl'] == 'ground'])
        a = unary_union([*paved.values(), garden, apron]).buffer(0.06, join_style=2).difference(unary_union([house.buffer(0.02), gutter, channel, poolOut, EXT['H1'], EXT['H2'], EXT['ST3L']]))
        NETS['out'] = Net(a)
    return NETS['out']
def under(v, u, D, layer):
    """(kind, level) of a conduit outside at (v, u)"""
    p = Point(v, u)
    if garden.contains(p) and not any(g.contains(p) for g in paved.values()): return 'garden', OD['garden_z']
    k = min(paved, key=lambda k: paved[k].distance(p))
    if apron.contains(p) or k == 'GS3': return 'padCast', SLAB['GS3'] - OD['parkingInSlab_m'] - layer * RT['layerStep_m']
    return 'paving', {'STP1': SLAB['GS9']}.get(k, SLAB.get(k, 0)) + RT['conduitAboveSlab_m'] + D / 2 + layer * RT['layerStep_m']


# ---------------------------------------------------------------- the lines
MP = supply['mainPanel']; PANEL = {'MDB': dict(fl='ground', at=loc(MP['faceITM']), n=(-1, 0), bottom=MP['bottomRel'], width=MP['width_m'], height=MP['height_m'])}
for u in units['units']:
    p = u['panel']; n = p['normalITM']; PANEL[p['id']] = dict(fl='unit', at=loc(p['faceITM']), n=(round(n[0] * V[0] + n[1] * V[1]), round(n[0] * U[0] + n[1] * U[1])), bottom=p['bottomAbs'] - H0, width=p['width_m'], height=p['height_m'])
DF = INP['boards']['DB-F']; PANEL['DB-F'] = dict(fl='first', at=(DF['at']['v'], DF['at']['u']), n=tuple(DF['at']['n']), bottom=DF['at']['bottomRel'], width=DF['size'][0], height=DF['size'][1]); RF = INP['upRiser']
SMALL = {k: dict(fl='site') for k in ('DB-P', 'DB-PL')}; PANEL.update(SMALL)   # their lines are short and have a way of their own
pts = {p['id']: p for p in PT['points']}; zoneSwitch = {}
for p in PT['points']:
    if p['role'] == 'switch' and p['zone'] != 'G-STAIR': zoneSwitch.setdefault(p['zone'], p)
wetZones = {z['id'] for z in PT['zones'] if any(p['zone'] == z['id'] and 'wet' in str(p.get('heightKey')) for p in PT['points'])} | {'G-LAUN'}
walls_used = defaultdict(list)   # wall face -> [(s, z0, z1)] of the vertical runs, to keep them apart
chases, marks, boxes = [], [], []


def climb(cid, p, v, u, n, z0, z1, D, keep=True, target=None):
    """a vertical run in the wall at (v, u), moved aside if the place is taken, crosses an opening or a lintel. Returns (points, kind)"""
    along = (-n[1], n[0]); lo, hi = min(z0, z1), max(z0, z1); zm = (lo + hi) / 2; best = None
    for k in range(0, 13):
        for sg in (1, -1):
            off = sg * k * CH['pitch_m']; a, b = v + along[0] * off, u + along[1] * off
            hs = [host(a, b, z, n) for z in (lo + 0.16, zm, hi - 0.12)]
            if p.get('zone') == 'G-MAMAD': hs = [('concrete', 'ממ"ד', 0, 0)] * 3   # every wall of the mamad is cast
            if any(h[0] is None for h in hs): continue
            bad = False
            for kind, w, s, t in hs:
                if kind != 'block': continue
                for o in w['w']['openings'] + (w['w'].get('lintels') or []):
                    if o['s0'] - 0.02 < s < o['s1'] + 0.02 and o['z0'] < hi - 0.02 and o['z1'] > lo + 0.02: bad = True
            key = (round(n[0]), round(n[1]), round(v * n[0] + u * n[1], 1)); pos = a * along[0] + b * along[1]
            if bad or any(abs(pos - s) < CH['pitch_m'] - 0.004 and lo < z_1 - 0.02 and hi > z_0 + 0.02 for s, z_0, z_1 in walls_used[key]): continue
            best = (a, b, key, pos, hs); break
        if best: break
    if not best:
        hs = [host(v, u, z, n) for z in (lo + 0.16, zm, hi - 0.12)]; best = (v, u, (0, 0, 0), 0, hs)
        warnings.append(f"{cid}: עלייה ב-{p['id']} בלי מקום נקי בקיר (פתח, משקוף או קיר חסר בתוכניות)")
    a, b, key, pos, hs = best; walls_used[key].append((pos, lo, hi)); back = D / 2 + CH['cover_m']
    kinds = {h[0] for h in hs}; q = (a - n[0] * back, b - n[1] * back)
    # block walls: a real groove; concrete: only a mark on the face, the conduit is inside the pour
    for w in {id(h[1]): h[1] for h in hs if h[0] == 'block'}.values():
        s = (a - w['a'][0]) * w['d'][0] + (b - w['a'][1]) * w['d'][1]; t = (a - w['a'][0]) * w['n'][0] + (b - w['a'][1]) * w['n'][1]; side = 1 if t >= 0 else -1
        half = D / 2 + CH['side_m']; c0, c1 = max(lo, w['w']['bottomRel']), min(hi, w['w']['topRel'])
        jog = abs(pos - (v * along[0] + u * along[1])) if target else 0
        chases.append(dict(wall=w['id'], circuit=cid, point=p['id'], side=side, s=[r3(s - half), r3(s + half)], z=[r3(c0), r3(c1)], depth_m=r3(D + CH['cover_m']), thickness_m=w['t'], floor=w['fl']))
    if 'concrete' in kinds: marks.append(dict(circuit=cid, point=p['id'], floor=p['floor'], pts=[out3((a + n[0] * 0.004, b + n[1] * 0.004, lo)), out3((a + n[0] * 0.004, b + n[1] * 0.004, hi))]))
    return (a, b), q, 'cast' if kinds == {'concrete'} else 'chase' if 'block' in kinds else 'open'


circuits = []; order = [c for c in INP['circuits'] if c['take'] or c.get('toBoard')]; laneOf = {}; lines_comm = []
for i, p in enumerate(p for p in PT['points'] if p['type'] == 'נ'):
    pn = p['panel'] if p['panel'] != 'MDB' else 'MDB'
    lines_comm.append(dict(id=f'C{i + 1}', panel=pn, cls='comm', group=None, kW=0, name=f"תקשורת: {next(z['name'] for z in PT['zones'] if z['id'] == p['zone'])}", take=[[p['id']]], **({'exit': 'N'} if p['zone'] == 'X-YARD' else {})))
for pn in PANEL:
    q = [c for c in order + lines_comm if c['panel'] == pn]
    if pn == 'MDB': q += [dict(id=s['id'], cls='comm', panel='MDB', take=[], spare=s, name=s['name'], kW=0) for s in INP['spareConduits']]
    nl = RT['layers']
    for i, c in enumerate(q): laneOf[c['id']] = (((i // nl) % RT['lanes'] - (RT['lanes'] - 1) / 2) * RT['lanePitch_m'], i % nl, i, len(q)); c['_run'] = True
    order += [c for c in q if c.get('spare')]
order += lines_comm; TOPS = {c['id'] for c in order if c['panel'] == 'MDB' and (c.get('toBoard') == 'DB-F' or c.get('climb') == 'top' or c.get('spare') or (c['cls'] == 'comm' and any(pts[t[0]]['floor'] == 'first' for t in c['take'])))}
chk('RS-F/order', sorted(RF['order']) == sorted(i for i in TOPS if not next(c for c in order if c['id'] == i).get('climb')), "לכל קו שעולה מהלוח הראשי יש שרוול משלו")
taken = {}; upK = [0]; roofK = [0]; sleeves = defaultdict(list)


def select(c):
    o = []
    for t in c['take']:
        o += [pts[t[0]]] if len(t) == 1 else [p for p in PT['points'] if p['zone'] == t[0] and p['type'] == t[1] and p['role'] != 'boilerSwitch']
    return o


def upward(p):
    """is this point fed from above? lamps, and everything inside a wet room"""
    if p['mount'] in ('ceiling', 'plenum'): return True
    if p['type'] == 'מ' and p['zone'] != 'G-STAIR': return True
    return p['zone'] in wetZones and p['type'] != 'switch'


def finish():
    """what is known about the line c after it was laid"""
    A = c.get('amps', K['amps']); kw = c['kW']; vd = None
    if K['mm2'] and (ps or c.get('toBoard')):
        E = K.get('volts', 230) if K['poles'] == 1 else 400; I = min(A, kw * 1000 / (E if K['poles'] == 1 else E * 1.732)); vd = (2 if K['poles'] == 1 else 1.732) * far[0] * I * 0.0225 / c.get('mm2', K['mm2']) / E * 100
    by = defaultdict(float)
    for s in segs: by[s['kind']] += s['length_m']
    c['_out'] = dict(id=cid, name=c['name'], cls=c['cls'], panel=c['panel'], conduit_mm=Dmm, cable=c.get('cable', K['cable']) if not sp else '', points=[p['id'] for p in ps], segs=segs, length_m=r3(sum(by.values())), by={k: r3(v) for k, v in by.items()},
                     farthest_m=r3(far[0]), farthest=far[1], voltDrop_pct=round(vd, 2) if vd is not None else None, chains=c.get('_chains') or [], viaRiser=any(s['kind'] == 'sleeve' for s in segs), spare=bool(sp), **({'ask': c['ask']} if c.get('ask') else {}))
    if vd is not None: chk(cid + '/volt', vd <= K.get('maxDrop_pct', RT['maxVoltDrop_pct']), f'{cid}: מפל מתח {vd:.1f}% בנקודה הרחוקה ({far[0]:.0f} מ\')')


# ---------------------------------------------------------------- the floor: one ordered tree of conduits, side by side (Avihai 24.12.2026: "תפרוס אותם יפה על הרצפה ... אחד אחרי השני, לא אחד על השני")
def leastCross(order_, dep, kids):
    """the order of lines side by side, from the left. A line that turns off crosses every line beyond it that goes on"""
    far_ = {c: max(d[0] for d in dep[c]) for c in order_}
    def cost(a, b):   # a is left of b
        x = 0
        for s, sd, k in dep[a]:
            if sd < 0 and far_[b] >= s - 1e-6:
                if k is not None and (s, sd, k) in dep[b]: x += kids[k][a] > kids[k][b]
                elif far_[b] > s + 1e-6 or any(d[1] > 0 for d in dep[b] if abs(d[0] - s) < 1e-6): x += 1
        for s, sd, k in dep[b]:
            if sd > 0 and far_[a] >= s - 1e-6:
                if k is not None and (s, sd, k) in dep[a]: x += kids[k][a] > kids[k][b]
                elif far_[a] > s + 1e-6: x += 1
        return x
    C_ = {(a, b): cost(a, b) for a in order_ for b in order_ if a != b}; blocks = defaultdict(set)
    for c in order_: blocks[c].add(c); [blocks[('to', k)].add(c) for _, _, k in dep[c] if k is not None]; [blocks[('at', s, sd)].add(c) for s, sd, _ in dep[c]]
    total_ = lambda o: sum(C_[(a, b)] for i, a in enumerate(o) for b in o[i + 1:])
    def settle(o):   # one line at a time, and then whole bundles that turn together
        for _ in range(30):
            moved = False
            for g in blocks.values():
                M = [c for c in o if c in g]; rest = [c for c in o if c not in g]
                if not rest: continue
                now = total_(o); x = sum(C_[(c, b)] for c in M for b in rest) + total_(M) + total_(rest); vals = [x]
                for b in rest: x += sum(C_[(b, c)] - C_[(c, b)] for c in M); vals.append(x)
                i = o.index(M[0]); j = min(range(len(vals)), key=lambda j: (vals[j], abs(j - i)))
                if vals[j] < now: o = rest[:j] + M + rest[j:]; moved = True
            if not moved: break
        return o
    return min((settle(list(order_)), settle(list(order_)[::-1])), key=total_)


class Tree:
    """all the lines that leave one place on one floor. Every new end joins the tree at its nearest place, so the lines run together and part at the rooms.
    A run = a straight piece of the tree. In a run every line has one lane from its start to its end; the lanes keep the order of the ends from left to right, so lines do not cross
    at the corners. Runs along v lie on the slab, runs along u one conduit higher: where a branch has to pass over other lines it passes over them, never through."""
    def __init__(self, root): self.root = root; self.par = {}; self.kids = defaultdict(list); self.dist = {}; self.rc = None; self.ends = {}; self.up = set(); self.net = None
    def add(self, net, cid, i, t):
        if self.rc is None:
            self.rc = net.cell(*self.root); self.dist[self.rc] = 0; self.par[self.rc] = None; self.foot = set(); P_, (sg_, nc_) = next(((P, RT['trunk'][n_]) for n_, P in PANEL.items() if n_ in RT['trunk'] and self.fl == P['fl'] and math.dist(P['at'], self.root) < 0.3), (None, (1, 0)))
            for j_ in range(nc_):   # the whole bank leaves the board straight, and only then turns. -1 = under the wall behind it, to the rooms there
                a = (self.rc[0] + round(P_['n'][0]) * sg_ * j_, self.rc[1] + round(P_['n'][1]) * sg_ * j_); b = (a[0] + round(P_['n'][0]) * sg_, a[1] + round(P_['n'][1]) * sg_); self.par[b] = a; self.kids[a].append(b); self.dist[b] = self.dist[a] + G; self.foot.add(a)
        self.net = net if self.net is None or net.area.area > self.net.area.area else self.net
        if t[2] is None and len(t) > 4: t = (*t[4], None, t[3])   # every line to the riser ends at one place of the tree: the order in it comes from the slots
        k = net.cell(t[0], t[1])
        if k is None: warnings.append(f"{cid}: אין מקום לצנרת ליד {t[2]['id'] if t[2] else 'העלייה'} ({t[0]:.2f}, {t[1]:.2f})"); return
        if '+' in cid and t[2] and math.dist(self.root, t[:2]) < RT['nearBoard_m']: self.ends[(cid, i)] = (self.rc, t[0], t[1]); return   # right under the board
        if k not in self.par:
            st_ = {a: d for a, d in self.dist.items() if a not in self.foot}; path = net.way(list(st_), {k}, {}, None, {a: d * RT['treeFactor'] for a, d in st_.items()})
            if not path: warnings.append(f'{cid}: אין דרך ברצפה'); return
            for a, b in zip(path, path[1:]):
                if b in self.par: continue
                self.par[b] = a; self.kids[a].append(b); self.dist[b] = self.dist[a] + G
        self.ends[(cid, i)] = (k, t[0], t[1])
        if t[2] is None: self.up.add((cid, i))   # goes up in the riser
    def plan(self, prefer=None):
        """order of the ends, the runs and the lanes"""
        prefer = prefer or {}; rank = {}; at = defaultdict(list)
        for e, (k, v, u) in self.ends.items(): at[k].append(e)
        side = lambda d, e: d[0] * e[1] - d[1] * e[0]   # > 0: e is to the left of d
        first = self.face
        stack = [(self.rc, first)]; n = 0
        while stack:   # depth first, from the left to the right
            k, d = stack.pop()
            if isinstance(k, list):
                for e in k: rank[e] = n; n += 1
                continue
            ks = sorted(((b[0] - k[0], b[1] - k[1]), b) for b in self.kids[k]); L = [x for x in ks if side(d, x[0]) > 0]; S = [x for x in ks if side(d, x[0]) == 0]; R = [x for x in ks if side(d, x[0]) < 0]
            own = sorted(at[k], key=lambda e: (side(d, (self.ends[e][1] - k[0] * G, self.ends[e][2] - k[1] * G)) < 0, prefer.get(e[0], 0), e))
            lft = [e for e in own if side(d, (self.ends[e][1] - k[0] * G, self.ends[e][2] - k[1] * G)) > 1e-6]; rgt = [e for e in own if e not in lft]
            for x in reversed([(b, dd) for dd, b in L] + [(lft, None)] + [(b, dd) for dd, b in S] + [(rgt, None)] + [(b, dd) for dd, b in R]): stack.append(x)
        self.rank = rank; self.runs = []; self.runOf = {}
        # runs
        def walk(k, d, prev):
            todo = [(k, d, prev)]
            while todo:
                k, d, pr = todo.pop()
                cells = [k]
                while True:
                    m = (cells[-1][0] + d[0], cells[-1][1] + d[1])
                    if m in self.kids[cells[-1]]: cells.append(m)
                    else: break
                r = dict(i=len(self.runs), d=d, cells=cells, up=pr, ax=0 if d[0] else 1); self.runs.append(r)
                for a, c in enumerate(cells):
                    if a: self.runOf[c] = r['i']
                    for b in self.kids[c]:
                        e = (b[0] - c[0], b[1] - c[1])
                        if e != d and (a or False): todo.append((c, e, r['i']))
        for b in self.kids[self.rc]: walk(self.rc, (b[0] - self.rc[0], b[1] - self.rc[1]), None)
        for r in self.runs: r['ends'] = []; r['n'] = 0; r['kid'] = False
        for r in self.runs:
            if r['up'] is not None: self.runs[r['up']]['kid'] = True
        for e, (k, v, u) in self.ends.items():
            if k in self.runOf: self.runs[self.runOf[k]]['n'] += 1
        self.chain = {}
        for e, (k, v, u) in self.ends.items():
            ch = []; i = self.runOf.get(k); q = self.runs[i] if i is not None else None
            if q and q['up'] is not None and (not q['kid'] and q['n'] > 5 and (len(q['cells']) - 1) * G < q['n'] * 0.035): i = q['up']   # a wide bundle does not turn for a short last step: every line goes over to its place by itself
            if e in self.up:   # to the riser: from the last run that passes along it
                j, m, far_ = i, k, 0
                while j is not None and self.runs[j]['up'] is not None:
                    far_ += self.runs[j]['cells'].index(m) * G if m in self.runs[j]['cells'] else 0; m = self.runs[j]['cells'][0]
                    if far_ > 1: break
                    j = self.runs[j]['up']
                    if not self.runs[j]['ax']: i = j
            while i is not None: ch.append(i); i = self.runs[i]['up']
            self.chain[e] = ch[::-1]
            for i in ch: self.runs[i]['ends'].append(e)
        ids_ = {r['i']: {e[0] for e in r['ends']} for r in self.runs}
        for r in reversed(self.runs):   # from the rooms back to the board: the order in which the lines cross each other the least
            ids = defaultdict(list); dep = defaultdict(set); s0 = r['cells'][0][r['ax']] * G; sg = r['d'][r['ax']]
            for e in r['ends']:
                ids[e[0]].append(rank[e]); ch = self.chain[e]; j = ch.index(r['i'])
                if j + 1 < len(ch):
                    q = self.runs[ch[j + 1]]; dep[e[0]].add((round((q['cells'][0][r['ax']] * G - s0) * sg, 3), 1 if side(r['d'], q['d']) > 0 else -1, q['i'])); continue
                at_ = slotAt(e[0]) if e in self.up and self.fl == 'ground' and math.dist(self.ends[e][1:], RC) < 0.4 else self.ends[e][1:]
                x = side(r['d'], (at_[0] - r['cells'][0][0] * G, at_[1] - r['cells'][0][1] * G)); dep[e[0]].add((round((at_[r['ax']] - s0) * sg, 3), 0 if abs(x) < 0.03 + len(ids_[r['i']]) * 0.008 else 1 if x > 0 else -1, None))
            r['lines'] = leastCross(sorted(ids, key=lambda c: (sum(ids[c]) / len(ids[c]), c)), dep, {q['i']: {c: i for i, c in enumerate(q['lines'])} for q in self.runs if q['up'] == r['i'] and 'lines' in q or q['i'] > r['i']}); w = [DIA[c] + RT['laneGap_m'] for c in r['lines']]; tot = sum(w); x = -tot / 2; r['off'] = {}
            left = -1 if (r['d'][0] == -1 or r['d'][1] == 1) else 1   # the left hand of the run, as a sign on its cross axis
            for c, wi in zip(r['lines'], w): r['off'][c] = -left * (x + wi / 2) * 1.0; x += wi
            r['w'] = tot; r['c'] = r['cells'][0][1 - r['ax']] * G
        # where the middle of every run lies: clear of concrete, clear of the other runs, straight to the end when it serves one place
        A = self.net; done = [dict(q, i=None) for (f, _), T in TREES.items() if f == self.fl and T is not self for q in getattr(T, 'laid', [])]
        def ext(r):
            a = [c[r['ax']] * G for c in (r['cells'][0], r['cells'][-1])]; return min(a), max(a)
        for r in sorted((r for r in self.runs if r['ends']), key=lambda r: (-r['w'], -len(r['cells']))):
            row = [x for e in r['ends'] if e in self.up and self.chain[e][-1] == r['i'] for x in ((RS['v'] if r['ax'] else (RS['face_u'], RS['face_u'] + RS['boxDepth_m'])) if self.fl == 'ground' and math.dist(self.ends[e][1:], RC) < 0.4 else (self.ends[e][2 - r['ax']],))]; lo, hi = ext(r); last = r['cells'][-1]; goal = {round(self.ends[e][2 - r['ax']], 3) for e in r['ends'] if self.ends[e][0] == last and len(r['ends']) == 1}; c0 = r['c']; best = None
            cand = [c0 + s * RT['laneTry_m'] * i for i in range(0, int(RT['laneShift_m'] / RT['laneTry_m']) + 1) for s in ((1, -1) if i else (1,))] + [g for g in goal if abs(g - c0) < 0.2]
            F_ = next((RT['footU'][n_] for n_, P_ in PANEL.items() if n_ in RT['footU'] and self.fl == P_['fl'] and 'at' in P_ and math.dist(self.root, P_['at']) < 1), None)
            if self.fl == ('first', 'high') and r['ax'] == 0 and any(e[0] in RF['into'] for e in r['ends']) and last[0] * G < RF['at'][0] + 0.3: cand = [RF['at'][1]]   # the bundle arrives right over the board of the first floor
            if self.fl == ('first', 'high') and r['ax'] == 0 and r['up'] is None and math.dist(self.root, PANEL['DB-F']['at']) < 0.3: cand = [PANEL['DB-F']['at'][1] + DF['topShift_m']]   # and what leaves that board stands beside it
            if F_ and r['up'] is None and r['ax'] == self.normAx and r['w'] > 0.5: cand = [F_[0] + r['w'] / 2]   # the bank starts at the foot of the board, so its lines leave straight
            for c in cand:
                bad = 0
                for o in (min(r['off'].values()), 0, max(r['off'].values())):
                    q = [(c + o, lo), (c + o, hi)] if r['ax'] else [(lo, c + o), (hi, c + o)]; ln = LineString(q)
                    bad += 10 * (ln.length - ln.intersection(A.area).length) + (4 * ln.intersection(A.wall).length if A.wall is not None else 0)
                for e in r['ends']:   # and the last step from the lane to the point
                    if self.chain[e][-1] != r['i'] or e in self.up: continue
                    a, b = self.ends[e][1 + r['ax']], self.ends[e][2 - r['ax']]; q = [(c, a), (b, a)] if r['ax'] else [(a, c), (a, b)]; h = LineString(q)
                    if h.length > 0.05: bad += 10 * h.intersection(CONC2.get(self.fl, Polygon())).length
                if r['up'] is not None and self.runs[r['up']]['ax'] != r['ax']:   # never back past the place where its own bundle started
                    q = self.runs[r['up']]; g0 = (c - (self.root[q['ax']] if q['up'] is None else self.runs[q['up']]['c'])) * q['d'][q['ax']]; bad += 60 * max(0, r['w'] / 2 + (RT['fan_m'] if q['up'] is None else 0) - g0)
                if len(row) > 5: bad += 40 * max(0, min(c + r['w'] / 2, max(row) + 0.06) - max(c - r['w'] / 2, min(row) - 0.06))   # the lines to the riser pass in front of it, each one turns to its own place
                for q in done:
                    if q['ax'] != r['ax'] or (q['i'] is not None and q['i'] == r['up']): continue
                    l2, h2 = ext(q); ov = min(hi, h2) - max(lo, l2)
                    if ov > -0.05: bad += 8 * max(0, min(c + r['w'] / 2, q['c'] + q['w'] / 2) - max(c - r['w'] / 2, q['c'] - q['w'] / 2)) * (ov + 0.1)
                cost = bad + (0.35 if r['w'] > 0.2 else 2.0) * abs(c - c0) - (0.05 if c in goal else 0)
                if best is None or cost < best[0] - 1e-9: best = (cost, c)
            r['c'] = best[1]; done.append(r)
        for r in self.runs:   # a line never runs past the place where it turns and comes back to it: the turn moves on (Avihai 25.12.2026: "לברוח מקו ואז לחזור")
            if not r['ends'] or r['up'] is None or self.runs[r['up']]['up'] is None: continue
            q = self.runs[r['up']]; g = self.runs[q['up']]; sg = q['d'][q['ax']]
            if g['ax'] == q['ax'] or r['ax'] == q['ax'] or not all(c in g['off'] for c in r['lines']): continue
            miss = max((self.lane(g['i'], c) - self.lane(r['i'], c)) * sg for c in r['lines'])
            if 0 < miss < 0.8: r['c'] += sg * (miss + RT['turnOn_m'])
        self.laid = [r for r in self.runs if r['ends']]
    def lane(self, i, c): r = self.runs[i]; return r['c'] + r['off'][c]
    def lay(self, cid, root, targets, z, D, step, only=None):
        """the pieces of one line: [(target, length to it, [polyline])]"""
        zz = lambda ax: z + (step if ax else 0); E = [(i, t, self.chain.get((cid, i))) for i, t in enumerate(targets) if only is None or i in only]; E = [x for x in E if x[2] is not None]; reach = {}; start = {}; base = {}
        used = {i for _, _, ch in E for i in ch}; out = []; first = {}
        def pt(ax, along, across, zv): return (along, across, zv) if ax == 0 else (across, along, zv)
        for i in used:
            r = self.runs[i]; ax = r['ax']
            if r['up'] is None: start[i] = root[ax]
            else: start[i] = self.lane(r['up'], cid)
            reach[i] = []
        for i, t, ch in E:
            for a, b in zip(ch, ch[1:]): reach[a].append(self.lane(b, cid))
            if ch: reach[ch[-1]].append(t[self.runs[ch[-1]]['ax']])
        def length(i):
            r = self.runs[i]
            if i not in base: base[i] = abs(root[1 - r['ax']] - self.lane(i, cid)) if r['up'] is None else length(r['up']) + abs(self.lane(i, cid) - start[r['up']])
            return base[i]
        for i in sorted(used):
            r = self.runs[i]; ax = r['ax']; x = self.lane(i, cid); far_ = [reach[i][0]] if reach[i] else []; pieces = []
            zs = zz(ax); fan = []
            if r['up'] is None:
                v = r['d'][ax]
                if ax == self.normAx and self.fl != ('first', 'high'):   # straight out of the wall: the lines open like a fan to their lanes
                    f = self.root[ax] + v * RT['fan_m']; n_ = next((k_[0] for q_, k_ in slotOf.items() if q_[1] == cid), 0) % 2 * RT['fanLayer_m']; fan = [(*root, z), (*root, z + n_), pt(ax, f, x, zs + n_), pt(ax, f, x, zs)]; start_ = f   # in the narrow place under the board: two layers in turn, so no conduit touches the next one
                   
                else: fan = [(*root, z), pt(ax, start[i], x, z), pt(ax, start[i], x, zs)]; start_ = start[i]
                pieces.append(fan)
            else: start_ = start[i]; pieces.append([pt(ax, start_, x, zz(1 - ax)), pt(ax, start_, x, zs)])
            for w in (min([*reach[i], start_]), max([*reach[i], start_])):
                if abs(w - start_) > 2e-3: pieces.append([pt(ax, start_, x, zs), pt(ax, w, x, zs)])
            first[i] = pieces
        said = set()
        for i, t, ch in E:
            P_ = []; L = 0
            for k in ch:
                if k not in said: said.add(k); P_ += first[k]
            if ch:
                k = ch[-1]; ax = self.runs[k]['ax']; x = self.lane(k, cid); zs = zz(ax); a = t[ax]; b = t[1 - ax]; L = length(k) + abs(a - start[k])
                if abs(b - x) > 2e-3: P_.append([pt(ax, a, x, zs), pt(ax, a, x, zz(1 - ax)), pt(ax, a, b, zz(1 - ax)), pt(ax, a, b, z)]); L += abs(b - x)
                elif zs != z: P_.append([pt(ax, a, x, zs), (t[0], t[1], z)])
            else: P_.append([(*root, z), (t[0], root[1], z), (t[0], t[1], z)]); L = abs(t[0] - root[0]) + abs(t[1] - root[1])
            out.append((t, L, P_))
        return out


def straightV(cid, at):
    """where the lane of a line leaves the house: the line goes on in it, without a step to the side (Avihai 25.12.2026: "גם הוא בא, עובר בחלון, לוקח שמאלה, הוא לא צריך לקחת שמאלה")"""
    for (f, _), T in TREES.items():
        for e, (k, v, u) in T.ends.items():
            if PASS and f == 'ground' and e[0] == cid and math.dist((v, u), at) < 0.3 and T.chain.get(e) and T.runs[T.chain[e][-1]]['ax'] == 1: return r3(T.lane(T.chain[e][-1], cid))
    return at[0]


CONC2 = {fl: concAt(slabTop[fl] + 0.05).buffer(-0.03).union(void if fl == 'ground' else Polygon()) for fl in slabTop}
ACBOX = defaultdict(list)   # the concealed air conditioners (tools/hvac): the conduits go around them
for u_ in J('data/hvac/hvac.json')['units']:   # the unit with its plenum and its short duct
    q_ = [box(c_[0] - s_['s'][0] / 2, c_[1] - s_['s'][2] / 2, c_[0] + s_['s'][0] / 2, c_[1] + s_['s'][2] / 2) for it_ in J('data/hvac/hvac.json')['items'] if it_['id'] in (u_['id'], 'D-' + u_['id']) for s_ in it_['shapes'] if s_['t'] == 'box' for c_ in [loc(s_['c'])]]
    ACBOX[u_['floor']].append(box(*unary_union(q_).bounds).buffer(0.03, join_style=2))
topAt = {}; backOf = {}; slotF = {}; topOf = {}; TREES = {}; DIA = {}; slotOf = {}; riserOf = {}; fanTo = {}; exitsOf = {}; PASS = 0; RC = (sum(RS['v']) / 2, RS['face_u'] - 0.25)   # in front of the riser
def slotAt(cid):
    """the place of a line in the riser"""
    i = riserOf.get(cid)
    if i is None: return RC
    per = int((RS['v'][1] - RS['v'][0]) / CH['pitch_m']) + 1; col, row = i if isinstance(i, tuple) else (i % per, i // per); return (RS['v'][0] + (col + row * 0.5) * CH['pitch_m'], RS['face_u'] + 0.025 + row * RS['rowStep_m'])
def tree(fl, root):
    """the tree of a floor by where it starts: a board, the riser, the hole of the boilers"""
    near = min((T for (f, k), T in TREES.items() if f == fl), key=lambda T: math.dist(T.root, root), default=None)
    if near and math.dist(near.root, root) < (1.2 if PASS else 0.75): return near   # the foot of a board is wider than the board
    T = TREES[(fl, len(TREES))] = Tree(root); T.fl = fl; T.queue = []; return T
FOOT0 = 0.03   # from the wall to the row at the wall
FEED_R = supply['feeder']['conduits'][0]['D_mm'] / 2000
def panelFoot(pn, cid, P, al):
    """where a conduit meets the floor under the board: the lines open on the wall, over the whole width of the niche, so on the floor they are already almost in their lanes"""
    F_ = RT['footU'].get(pn); X_ = [x for (q, _), x in fanTo.items() if q == pn]; x = fanTo.get((pn, cid)); r = panelSlot(pn, cid, P, al)
    if not F_ or x is None or len(X_) < 2: return r
    ax = 0 if P['n'][1] else 1; s = al[ax]; lo, hi = sorted((s * (F_[0] - P['at'][ax]), s * (F_[1] - P['at'][ax]))); b0 = 0.046; fan = RT['fan_m'] + FOOT0; X_.sort()
    q = [loc(p) for p in (supply['feeder']['lanes3d'][0][-1], supply['feeder']['lanes3d'][1][-1])]; bf = (q[0][1 - ax] - P['at'][1 - ax]) * P['n'][1 - ax]; w = (bf - b0) / (fan - b0)   # the feeders come up through the floor in front of the board: the lines pass on both sides of them
    m = [s * (t[ax] - P['at'][ax]) for t in q]; r_ = FEED_R + max(DIA.values()) / 2 + RT['feederGap_m']; g0, g1 = min(m) - r_, max(m) + r_; p0, p1 = (1 - w) * lo + w * X_[0], (1 - w) * hi + w * X_[-1]
    t = p0 + (p1 - p0 - (g1 - g0)) * (x - X_[0]) / (X_[-1] - X_[0]); t += (g1 - g0) if t > g0 else 0   # where the line crosses the row of the feeders
    b = 0.03 + (slotOf[(pn, cid)][0] % 2) * 0.032; a = x + (t - x) * (fan - b) / (fan - bf)
    return (P['at'][0] + al[0] * a + P['n'][0] * b, P['at'][1] + al[1] * a + P['n'][1] * b)
def dropTo(P, a, b, z):
    """on the wall, from the board to the foot: down, over, down"""
    d = RT['footStraight_m']; return [(*a, P['bottom']), (*a, P['bottom'] - d), (*b, z + d), (*b, z)] if math.dist(a, b) > 1e-3 else [(*b, P['bottom']), (*b, z)]
def panelSlot(pn, cid, P, al):
    """where a conduit leaves the foot of a board: in rows, in the order of the lanes"""
    i, n = slotOf.get((pn, cid), (0, 1)); rows = 2 if pn in RT['footU'] else max(1, math.ceil(n * (DIA_MAX + 0.004) / (P['width'] - 0.1))); per = math.ceil(n / rows); wd = min(P['width'] - 0.1, (n - 1) * 0.033) if n > 1 else 0
    a = (i / (n - 1) - 0.5) * wd if n > 1 else 0; b = 0.03 + (backOf[(pn, cid)] if (pn, cid) in backOf else i % rows) * 0.032; x = fanTo.get((pn, cid))
    if x is not None and pn not in RT['footU']: a += (x - a) * (b - 0.03) / (RT['fan_m'] - 0.03)   # every row stands on the ray of its line, so the fan does not cross
    return (P['at'][0] + al[0] * a + P['n'][0] * b, P['at'][1] + al[1] * a + P['n'][1] * b)
for c in order: DIA[c['id']] = (c['spare']['conduit_mm'] if c.get('spare') else c.get('conduit_mm') or INP['classes'][c['cls']]['conduit_mm']) / 1000
for c in order: DIA.update({c['id'] + '+' * k: DIA[c['id']] for k in range(1, len(c.get('second', [])) + 1)})
DIA_MAX = 0.02; RISER_SIGN = 1
for PASS in (0, 1):
    taken = {}; upK = [0]; roofK = [0]; sleeves = defaultdict(list); chases.clear(); marks.clear(); walls_used.clear(); BUN.clear(); USED.clear(); checks[:] = checks0[:] if PASS else checks; warnings.clear()
    if PASS == 0: checks0 = checks[:]
    else:
        for T in TREES.values():   # the farthest point first: the long corridors are set by it and the near points join them, with fewer crossings (Avihai 25.12.2026). The floor of the first floor starts at the riser, there the order of the lines is better
            far1 = lambda a: 0 if T.fl == 'first' else -sum(abs(x - y) for x, y in zip(a[3][4] if a[3][2] is None and len(a[3]) > 4 else a[3], T.root))
            for a in sorted(T.queue, key=far1): T.add(*a)
        for T in TREES.values():
            q = next((P for P in PANEL.values() if P.get('n') and math.dist(P['at'], T.root) < 0.3), None); n_ = q['n'] if q else RS['normal']
            if isinstance(T.fl, tuple): n_ = min((p for p in PT['points'] if p.get('normalLoc') and p['type'] == 'switch'), key=lambda p: math.dist(p['loc'], T.root))['normalLoc']
            T.face = (round(n_[0]), round(n_[1])); T.normAx = 0 if T.face[0] else 1
        up_ = [T for (f, _), T in TREES.items() if f == 'first']; pref = {}
        for T in up_:
            T.plan()
            for e, r_ in T.rank.items(): pref.setdefault(e[0], []).append(r_)
        # the slots of the riser: what turns back upstairs in the row at the wall, the rest in the row in front of it, both in the order of their lanes, so nothing crosses at the top
        T = min(up_, key=lambda T: math.dist(T.root, RC)); per = int((RS['v'][1] - RS['v'][0]) / CH['pitch_m']) + 1; grp = {0: [], 1: []}
        for cid_ in {e[0] for e in T.ends}:
            q = defaultdict(int)
            for e, ch in T.chain.items():
                if e[0] == cid_ and ch: q[ch[0]] += 1
            if PANEL[next(c['panel'] for c in order if c['id'] == cid_)]['fl'] == 'unit': grp[1].append((-9, cid_)); continue   # comes from the west: the first place
            if not q: grp[1].append((9, cid_)); continue
            R_ = T.runs[max(q, key=lambda i: q[i])]; x = T.lane(R_['i'], cid_) if R_['ax'] else 99 * R_['d'][0]; grp[0 if R_['d'] == (0, -1) else 1].append((x, cid_))
        pref = {}
        while len(grp[1]) > per: grp[0].append(grp[1].pop())
        for row, g in grp.items():
            g.sort(); k0 = (per - len(g)) // 2
            for i, (x, c_) in enumerate(g): riserOf[c_] = (max(0, k0) + i, row); pref[c_] = RISER_SIGN * (max(0, k0) + i + row * 0.5)
        pref.update({c_: i for i, c_ in enumerate(RF['order'])})
        for (f, _), T in TREES.items():
            if f != 'first': T.plan(pref)
        topAt.clear(); slotF.clear(); backOf.clear()
        for pn, f_ in (('MDB', ('first', 'high')), ('DB-F', ('first', 'high'))):   # what leaves the top of a board stands there in the order of its lanes
            T = min((T for (f, _), T in TREES.items() if f == f_), key=lambda T: math.dist(T.root, PANEL[pn]['at'])); al = {}
            for e, ch in T.chain.items():
                if ch: al[e[0]] = T.lane(ch[0], e[0])
                if ch and e[0] in RF['order'] and T.runs[ch[-1]]['ax'] == 0: slotF[e[0]] = r3(T.lane(ch[-1], e[0]))   # the sleeve stands where the lane arrives
            for c_ in [e[0] for e, ch in T.chain.items() if pn == 'DB-F' and ch and T.runs[ch[0]]['ax'] == 1]: al[c_] = r3(max(x for k_, x in al.items() if k_ != c_) + RF['pitch_m'])   # goes along the wall itself: the last one in the row
            for i, c_ in enumerate(sorted(al, key=al.get)): topAt[c_] = (i, len(al), al[c_])
            if pn == 'MDB': topAt[RF['toRoof']] = (len(al), len(al))   # straight on to the roof, beside the others
        for pn, P in PANEL.items():
            if 'at' not in P: continue
            T = next((T for (f, _), T in TREES.items() if f == P['fl'] and math.dist(T.root, P['at']) < 0.3), None); ids = [k_ for c in order if c['panel'] == pn and not (pn == 'MDB' and c['id'] in TOPS) for k_ in [c['id'] + '+' * k for k in range(len(c.get('second', [])) + 1)]]; al = (-P['n'][1], P['n'][0])
            rk = defaultdict(list)
            for e, r_ in (T.rank if T else {}).items(): rk[e[0]].append(r_)
            ids.sort(key=lambda c: (sum(rk[c]) / len(rk[c]) if rk.get(c) else 1e9, c)); sg = 1 if P['n'][0] * al[1] - P['n'][1] * al[0] < 0 else -1   # al to the right of the normal: rank grows with it
            at_ = {}   # where the lane of every line begins, along the face of the board
            for e, ch in (T.chain if T else {}).items():
                if ch and T.runs[ch[0]]['ax'] == T.normAx: at_[e[0]] = (T.lane(ch[0], e[0]) - P['at'][1 - T.normAx]) * al[1 - T.normAx]
                if ch and pn == 'DB-F' and T.runs[ch[0]]['ax'] == T.normAx: backOf[(pn, e[0])] = min(backOf.get((pn, e[0]), 9), 0 if T.runs[ch[0]]['d'] != T.face else 1)
            if at_: ids.sort(key=lambda c: (at_.get(c, 1e9), c)); sg = 1; fanTo.update({(pn, c): x for c, x in at_.items()})
            for i, c in enumerate(ids): slotOf[(pn, c)] = (i if sg > 0 else len(ids) - 1 - i, len(ids))
    for c in order:
        K = INP['classes'][c['cls']]; sp = c.get('spare'); Dmm = sp['conduit_mm'] if sp else c.get('conduit_mm') or K['conduit_mm']; D = Dmm / 1000; cid = c['id']; off, layer, idx, cnt = laneOf[cid]
        P = PANEL[c['panel']]; ps = select(c); segs = []; far = [0, None]
        for p in ps:
            if p['id'] in taken: raise SystemExit(f"{p['id']} in two circuits: {taken[p['id']]}, {cid}")
            taken[p['id']] = cid
        def seg(kind, q, floor, typ=None, lead=False):
            o = [q[0]]
            for x in q[1:]:
                if math.dist(x, o[-1]) > 2e-3: o.append(x)
            if len(o) < 2: return 0
            if kind == 'chase' and (cid, r3(o[0][0]), r3(o[0][1])) in topOf: o[0] = (*o[0][:2], topOf[(cid, r3(o[0][0]), r3(o[0][1]))])
            L = sum(math.dist(o[i], o[i + 1]) for i in range(len(o) - 1))
            segs.append(dict(kind=kind, type=typ or {'cast': 'cast', 'slab': 'cast', 'beam': 'cast', 'poolWall': 'cast', 'padCast': 'cast', 'garden': 'cobra', 'underGutter': 'cobra', 'crossBeam': 'surface', 'sleeve': 'riser', 'riser': 'riser', 'unitCeil': 'surface', 'paving': 'cobra', 'roof': 'rigid'}.get(kind, 'flex'), floor=floor, length_m=r3(L), pts=[out3(x) for x in o], **(dict(lead=True) if lead else {}))); return L
        def reach(L, p):
            if L > far[0]: far[0], far[1] = L, p['id']

        def grow(net, root, z, base, targets, kind, floor, o):
            """one tree from the root to all targets [(v, u, tag, after)]; every branch leaves the nearest place of the tree. o = lane offset"""
            if kind == 'floor': return grow_floor(net, root, z, base, targets, floor)
            if kind in ('plenum', 'slab', 'roof'): return grow_floor(net, root, z, base, targets, floor, kind)   # the ceilings lie in the same order, side by side
            net = net.lane(round(o, 3)); rc = net.cell(*root); dist = {rc: base}; left = {}
            for t in targets:
                k = net.cell(t[0], t[1])
                if k is None: warnings.append(f"{cid}: אין מקום לצנרת ליד {t[2]['id'] if t[2] else 'העלייה'} ({floor}, {t[0]:.2f}, {t[1]:.2f})"); continue
                left.setdefault(k, []).append(t)
            first = True; lane = USED[(floor, kind, layer, net.o)]; bun = BUN[(floor, kind)]
            while left:
                w = [k for k in left if k in dist]
                if w: path = [w[0]]
                else: path = net.way(list(dist), set(left), lane, bun)
                if not path: warnings.append(f'{cid}: אין דרך בקומה {floor}'); break
                for k in path[1:]: lane[k] = lane.get(k, 0) + 1; bun[k] = 1
                for a, b in zip(path, path[1:]): dist[b] = min(dist.get(b, 9e9), dist[a] + G)
                q = corners(net, path)
                if path[0] == rc and first: q = [(root[0], root[1]), (q[0][0], root[1])] + q; first = False
                goal = left.pop(path[-1]); horiz = len(q) > 1 and abs(q[-1][1] - q[-2][1]) < 1e-6
                for i, t in enumerate(goal):
                    a = q if i == 0 else q[-1:]; e = (t[0], a[-1][1]) if horiz else (a[-1][0], t[1])
                    w = [(*x, z) for x in a + [e, (t[0], t[1])]]; seg(kind, w, floor); t[3](dist[path[-1]] + math.dist(q[-1], (t[0], t[1])))
        def own2(t):
            if t[2] and t[2]['mount'] in ('ceiling', 'plenum'): return cid
            i = t[2]['id'] if t[2] else ''; return cid + '+' * next((k + 1 for k, g in enumerate(c.get('second', [])) if any(i.startswith(x) for x in g)), 0)
        def grow_floor(net, root, z, base, targets, fl, kind='floor'):
            """in the floor all the lines lie side by side, in one ordered tree (see Tree)"""
            T = tree(fl if kind == 'floor' else (fl, kind if kind == 'roof' else 'high' if z > 5 else kind), root)
            if PASS == 0:
                T.queue += [(net, own2(t), i, t) for i, t in enumerate(targets)]
                for t in targets: t[3](base)
                return
            for k_ in dict.fromkeys(own2(t) for t in targets):   # what lies on the other side of the board leaves the same breaker in a conduit of its own, so it does not cross the rest
                mine = [t for t in targets if own2(t) == k_]; near = k_ != cid and len(mine) == 1 and math.dist(mine[0][:2], P['at']) < RT['nearBoard_m']; rt = mine[0][:2] if near else panelFoot(c['panel'], k_, P, al) if k_ != cid else root   # right under the board: straight down
                if k_ != cid and near and c['panel'] in RT['footU'] and math.dist(rt, P['at']) > P['width'] / 2:   # beside the board: along the wall at the foot of the board, without going down to the floor and back
                    al_ = [(rt[i] - P['at'][i]) * al[i] for i in (0, 1)]; e_ = math.copysign(P['width'] / 2 - 0.05, sum(al_)); round_ = abs(sum((rt[i] - P['at'][i]) * P['n'][i] for i in (0, 1))) > 2 * RT['reach_m']; v_ = [(P['at'] if round_ else rt)[i] if P['n'][i] else P['at'][i] + al[i] * e_ for i in (0, 1)]; zt = P['bottom'] - RT['footStraight_m'] / 2
                    cr_ = [P['at'][i] if P['n'][i] else rt[i] for i in (0, 1)]   # a point round the corner: along both walls
                    seg('panel', [(*v_, P['bottom']), (*v_, zt), *([(*cr_, zt)] if round_ else []), (*rt, zt)], fl); topOf[(cid, r3(rt[0]), r3(rt[1]))] = zt
                elif k_ != cid: seg('panel', dropTo(P, rt if near else panelSlot(c['panel'], k_, P, al), rt, z), fl)
                for t, dst, pieces in T.lay(k_, rt, targets, z, D, RT['layerStep_m'] * (-1 if kind in ('plenum', 'slab') else 1), {i for i, t in enumerate(targets) if own2(t) == k_}):
                    for q in pieces: seg(kind, q, fl)
                    t[3](base + dst)
        def outside(root, base, targets, o):
            """a tree outside; every straight piece takes the level of what is above it"""
            def lay(kind, w, floor):
                zs = [under(x[0], x[1], D, layer) for x in w]; L = 0; piece = [(*w[0][:2], zs[0][1])]; kd = zs[0][0]
                for a, b in zip(w, w[1:]):
                    n = max(1, int(math.dist(a[:2], b[:2]) / 0.1))
                    for i in range(1, n + 1):
                        x = (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); k2, z2 = under(*x, D, layer)
                        if k2 != kd or abs(z2 - piece[-1][2]) > 1e-6: piece.append((*x, piece[-1][2])); L += seg_(kd, piece, 'site'); L += seg_(k2, [piece[-1], (*x, z2)], 'site'); piece = [(*x, z2)]; kd = k2
                        elif i == n: piece.append((*x, z2))
                return L + seg_(kd, piece, 'site')
            global seg; seg_ = seg; seg = lambda kind, w, floor, typ=None: lay(kind, w, floor) if kind == 'outside' else seg_(kind, w, floor, typ)
            grow(outNet(), root, 0, base, targets, 'outside', 'site', o); seg = seg_
        def outPoint(p):
            """a point outside: from the ground, up inside the wall behind it"""
            v, u = p['loc']; n = p['normalLoc']; h = p['H'] - H0; tv, tu = v + n[0] * 0.12, u + n[1] * 0.12; z = under(tv, tu, D, layer)[1]; zw = max(z, min(-0.15, h - 0.1)); face, q, kind = climb(cid, p, v, u, n, zw, h, D)   # below -0.15 the block wall has not begun: the conduit is still in the ground
            def up_(L, p=p):
                nk = outNet().lane(round(off, 3)); k = nk.cell(tv, tu); L += seg('wallPass', [(tv, tu, z), (*q, z)], 'site'); L += seg(kind, [(*q, z), *into(p, q, h, zw)], 'site'); reach(L, p)
            return (tv, tu, p, up_)
        def alongBeam(sw):
            """the pergola: from the switch inside up to the beam, along inside its pour, and over on the light cross beams"""
            v, u = sw['loc']; hs = sw['H'] - H0; zb = OD['beamZ']; ub = 13.02
            def st(L):
                def roofOut(L, q):   # the bare concrete ceiling outside, over G17 (no gypsum, Avihai 25.12.2026): the conduit is cast in the slab, at the level of the beam
                    o_ = [p for p in ps if p['role'] == 'ceilingLight']
                    if not o_: return
                    v0 = OD['ceilingEntry_v']; u_ = o_[0]['loc'][1]
                    L += seg('beam', [(q[0], ub, zb), (v0, ub, zb), (v0, 13.2, zb)], 'ground') + seg('slab', [(v0, 13.2, zb), (v0, u_, zb)], 'ground')
                    for p in sorted(o_, key=lambda p: -p['loc'][0]): L += seg('slab', [(v0, u_, zb), (p['loc'][0], u_, zb)], 'ground'); v0 = p['loc'][0]; reach(L + seg('slab', [(v0, u_, zb), (v0, u_, p['H'] - H0)], 'ground', lead=True), p)
                face, q, kd = climb(cid, sw, v, u, sw['normalLoc'], hs, zb, D); L += seg(kd, [(*q, hs + CH['box_m'] / 2), (*q, zb), (q[0], ub, zb)], 'ground'); roofOut(L, q)
                for i, vf in enumerate(sorted({p['loc'][0] for p in ps if p['role'] == 'fan'})):
                    A = L + seg('beam', [(q[0] if i == 0 else vPrev, ub, zb), (vf, ub, zb)], 'ground'); vPrev = vf; L = A
                    for p in ps:
                        if p['loc'][0] != vf or p is sw: continue
                        pv, pu = p['loc']; h = p['H'] - H0
                        if p['role'] == 'ribLight': reach(A + abs(pu - 13.17), p)
                        elif p['role'] == 'fan': zr = OD['ribZ']; reach(A + seg('beam', [(vf, ub, zb), (vf, ub, zr), (vf, 13.17, zr)], 'ground') + seg('crossBeam', [(vf, 13.17, zr), (vf, 16.275, zr)], 'site') * 0.5 + seg('crossBeam', [(pv, pu, zr), (pv, pu, h)], 'site'), p)
                        elif pu < 14: reach(A + seg('beam', [(vf, ub, zb), (pv, pu, h)], 'ground'), p)
                        else: reach(A + abs(pu - 13.17), p)
            return st
        if c['panel'] in SMALL:
            B_ = INP['boards'][c['panel']]; a_ = B_['at']
            if c['panel'] == 'DB-P':   # to the cabinet beside it
                t = INP['boards'][c['toBoard']]; z = t['at']['bottomRel'] + t['size'][1] + 0.04; far = [seg('open', [(a_['v'] + 0.04, a_['u'], a_['bottomRel'] + B_['size'][1]), (a_['v'] + 0.04, a_['u'], z), (a_['v'] + 0.04, t['at']['u'], z), (a_['v'] + 0.04, t['at']['u'], z - 0.04)], 'site'), c['toBoard']]
            elif c['panel'] == 'DB-PL':
                i = int(cid[-1]) - 1; w0 = (a_['v'] + 0.05, a_['u'] - 0.075 + i * 0.05); z0 = a_['bottomRel'] + B_['size'][1]; zr = B_['roof']; zp = under(*w0, D, 0)[1]; layer = 0
                base = seg('open', [(*w0, z0), (*w0, zr['bottom'])], 'site') + seg('sleeve', [(*w0, zr['bottom']), (*w0, zp)], 'site'); sleeves['POOL'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*w0)], bottom=r3(H0 + zr['bottom']), top=r3(H0 + zr['top'])))
                T = []
                for p in ps:
                    if not p.get('pool'): T.append(None); continue
                    W = B_['lampWall']; ve = W['exit_v'] + (i - 1) * 0.06; uw = W['u'] - (i - 1) * 0.04
                    def dive(L, p=p):
                        L += seg('underGutter', [(ve, W['riseU'], under(ve, W['riseU'], D, 0)[1]), (ve, W['riseU'], W['z']), (ve, uw, W['z'])], 'site'); h = p['H'] - H0
                        reach(L + seg('poolWall', [(ve, uw, W['z']), (p['loc'][0], uw, W['z']), (p['loc'][0], uw, h), (*p['loc'], h)], 'site'), p)
                    T.append((ve, W['riseU'], p, dive))
                outside(w0, base, [t or outPoint(p) for t, p in zip(T, ps)], off)
            finish(); continue
        # panel -> its floor
        k = idx - (cnt - 1) / 2; al = (-P['n'][1], P['n'][0]); spread = min(0.03 * k * 1.0, 9) if cnt < 14 else k * (P['width'] - 0.1) / (cnt - 1); fl = P['fl']
        z = slabTop[fl] + RT['conduitAboveSlab_m'] + D / 2 ; rs = panelSlot(c['panel'], cid, P, al); r0 = panelFoot(c['panel'], cid, P, al)
        base = seg('panel', dropTo(P, rs, r0, z), fl)
        fig = P['at'][0] + P['n'][0] * 0.3, P['at'][1] + P['n'][1] * 0.3
        byFloor = defaultdict(list)
        for p in ps: byFloor['ground' if p['zone'] == 'G-STAIR' else p['floor']].append(p)
        if sp: byFloor[sp['to']] = []
        chains = c['_chains'] = []
        def chain(cn, at, zc, L, us, kindC, fl, sw, drop):
            """the lamps of one switch on one conduit, lamp to lamp (Avihai 25.12.2026: "הם אמורים לרוץ על אותו קו"): the shortest order, in straight rows"""
            zz = zc + (-RT['chainBelowAt'].get(us[0]['zone'], RT['chainBelow_m']) if kindC == 'plenum' else RT['chainBelow_m'] / 2); E = []
            for p in us:
                if p['mount'] == 'ceiling': E.append((p, tuple(p['loc']), None))
                else: face, q, kd = climb(cid, p, *p['loc'], p['normalLoc'], p['H'] - H0, zz, D); E.append((p, q, kd))
            P0 = [tuple(at)] + [e[1] for e in E]; w = lambda a, b: abs(a[0] - b[0]) + abs(a[1] - b[1]) + (RT['chainTurn_m'] if min(abs(a[0] - b[0]), abs(a[1] - b[1])) > 0.05 else 0); n = len(E)
            best = {(1 << i, i): (w(P0[0], P0[i + 1]), None) for i in range(n)}   # exact: all the orders, by subsets
            for S_ in range(1, 1 << n):
                for i in range(n):
                    if (S_, i) not in best: continue
                    for j in range(n):
                        if S_ >> j & 1: continue
                        k = (S_ | 1 << j, j); x = best[(S_, i)][0] + w(P0[i + 1], P0[j + 1])
                        if k not in best or x < best[k][0] - 1e-9: best[k] = (x, (S_, i))
            k = min(((1 << n) - 1, i) for i in range(n)) if n == 1 else min((((1 << n) - 1, i) for i in range(n)), key=lambda k: (round(best[k][0], 6), k)); seq = []
            while k: seq.append(k[1]); k = best[k][1]
            i0 = len(segs); way = [tuple(sw['loc']), P0[0]]; a = P0[0]; seg(kindC, [(*a, zc), (*a, zz)], fl); hard = concAt(zc).buffer(-0.03); prev = None
            for i in seq[::-1]:
                p, b, kd = E[i]; ways = [[a, b]] if min(abs(a[0] - b[0]), abs(a[1] - b[1])) < 2e-3 else [[a, (b[0], a[1]), b], [a, (a[0], b[1]), b]]
                q = min(ways, key=lambda q: (round((LineString(q).intersection(hard).length if kindC == 'plenum' else 0) + (LineString(q).length - LineString(q).intersection(cn.area).length), 2), prev is not None and abs(q[1][prev] - a[prev]) > 1e-3))
                hit = [k_ for k_ in ACBOX.get(fl, []) if LineString(q).intersects(k_)] if kindC == 'plenum' else []
                if hit:   # an air conditioner in the way: around the back of it, beside the wall
                    j_ = 0 if abs(a[0] - b[0]) < abs(a[1] - b[1]) else 1; x_ = min((hit[0].bounds[j_] - 0.05, hit[0].bounds[j_ + 2] + 0.05), key=lambda x: abs(x - a[j_]) + abs(x - b[j_])); q = [a, (x_, a[1]) if j_ == 0 else (a[0], x_), (x_, b[1]) if j_ == 0 else (b[0], x_), b]
                L += seg(kindC, [(*x, zz) for x in q], fl); way += q[1:]; prev = 0 if abs(q[-1][0] - q[-2][0]) < 1e-3 else 1; a = b
                reach(L + (seg(kindC, [(*b, zz), (*b, p['H'] - H0)], fl, lead=drop) if kd is None else seg(kd, [(*b, zz), *into(p, b, p['H'] - H0, zz)], fl)), p)
            for s_ in segs[i0:]: s_['sw'] = sw['id']   # after the switch: dead when it is off
            chains.append(dict(switch=sw['id'], floor=fl, lamps=[E[i][0]['id'] for i in seq[::-1]], pathITM=[[r3(x) for x in itm(*q)] for q in way]))

        def serve(fl, ps, root, base, o, z):
            """the points of one floor from a root on its fill"""
            T, net = [], floor_net(fl, any(p['zone'] == 'G-MAMAD' for p in ps)).lane(round(o, 3)); up = defaultdict(list); stairPts = [p for p in ps if p['zone'] == 'G-STAIR' and c.get('stairs')]
            for p in ps:
                if p in stairPts or p.get('beside'): continue
                if upward(p): up[(p['zone'], next((s_['id'] for s_ in ps if s_['type'] == 'switch' and s_.get('lights') == [p['id']] and p.get('chandelier')), None))].append(p); continue
                v, u = p['loc']; n = p['normalLoc'] or (0, 1); h = p['H'] - H0
                if p['mount'] in ('island', 'floorBox', 'plenum'):
                    T.append((v, u, p, lambda L, p=p, v=v, u=u, h=h: reach(L + seg('island' if p['mount'] == 'island' else 'floorBox', [(v, u, z), (v, u, z + RT['islandStub_m'] if p['mount'] == 'island' else h)], fl), p))); continue
                # outside face: the line comes in the room and goes through the foot of the wall
                face, q, kind = climb(cid, p, v, u, n, z, h, D)
                tv, tu = q
                k = net.cell(v, u)
                if k is None or math.dist(net.at(k), (v, u)) > 0.2:
                    for d in (0.15, 0.25, 0.35, 0.45, 0.55, 0.65):
                        a = (face[0] - n[0] * d, face[1] - n[1] * d); k = net.cell(*a)
                        if k and math.dist(net.at(k), a) < 0.12: tv, tu = a; break
                def up_(L, p=p, face=face, q=q, kind=kind, h=h, tv=tv, tu=tu):
                    L += seg('wallPass', [(tv, tu, z), (*q, z)], fl) if (tv, tu) != q else 0
                    L += seg(kind, [(*q, z), *into(p, q, h, z)], fl); reach(L, p); p['_L'] = L
                T.append((tv, tu, p, up_))
            for (zid, swId), us in up.items():   # from below to the ceiling of the zone: at its switch, or in the riser
                lamp = next((p for p in us if p['mount'] in ('ceiling', 'plenum')), None); drop = bool((lamp or next((p for p in PT['points'] if p['zone'] == zid and p['mount'] in ('ceiling', 'plenum')), {})).get('inDrop')); soff = (lamp or next(p for p in PT['points'] if p['zone'] == zid and p.get('soffitRel') is not None))['soffitRel'] if drop else None
                zc = ((SOFFIT if soff < 4 else soff) - RT['clip_m']) if drop else (lamp['ceilingRel'] if lamp else next(p['ceilingRel'] for p in PT['points'] if p['floor'] == fl and p.get('ceilingRel') is not None and p['mount'] == 'ceiling')) + RT['slabAboveSoffit_m']
                kindC = 'plenum' if drop else 'slab'; sw = pts.get(swId) or zoneSwitch.get(zid) or next(zoneSwitch[p['zone']] for p in ps if p['zone'] in zoneSwitch)
                own = sw in ps; cn = ceil_net(kindC, fl, zid)
                def over(L, at, us=us, zc=zc, kindC=kindC, cn=cn, sw_=sw, drop_=drop):
                    R = []
                    if c['cls'] == 'light': return chain(cn, at, zc, L, us, kindC, fl, sw_, drop_)
                    for p in us:
                        v, u = p['loc']; h = p['H'] - H0
                        if p['mount'] in ('ceiling', 'plenum'): R.append((v, u, p, lambda L, p=p, v=v, u=u, h=h: reach(L + seg(kindC, [(v, u, zc), (v, u, h)], fl, lead=drop), p))); continue
                        face, q, kd = climb(cid, p, v, u, p['normalLoc'], h, zc, D)
                        R.append((*q, p, lambda L, p=p, q=q, h=h, kd=kd: reach(L + seg(kd, [(*q, zc), *into(p, q, h, zc)], fl), p)))
                    grow(cn, at, zc, L, R, kindC, fl, o)
                
                n = sw['normalLoc']; hs = sw['H'] - H0; face, q, kd = climb(cid, sw, *sw['loc'], n, hs if own else z, zc, D)
                if own:
                    prev = next(t for t in T if t[2] is pts.get(sw.get('beside'), sw)); i = T.index(prev)
                    def both(L, prev=prev, sw=sw, q=q, kd=kd, over=over, hs=hs, zc=zc, n=n):
                        prev[3](L)
                        if prev[2] is not sw: sw['_L'] = prev[2]['_L'] + math.dist(sw['loc'], prev[2]['loc']); reach(sw['_L'], sw)   # box to box
                        over(sw['_L'] + seg(kd, [*into(sw, q, hs, zc)[::-1], (*q, zc)], fl), q)
                    T[i] = (*prev[:3], both)
                else: T.append((*q, sw, lambda L, q=q, kd=kd, over=over, zc=zc: over(L + seg(kd, [(*q, z), (*q, zc)], fl), q)))
            if stairPts:   # the stairs: one line in the concrete wall beside them, from the basement to the first floor
                S = {p['id'][-2:]: p for p in stairPts}; s7 = S['07']; v, u = s7['loc']; n = s7['normalLoc']; face, q, kd = climb(cid, s7, v, u, n, z, s7['H'] - H0, D); vb = q[0]; m = u - 0.5; hh = lambda i: S[i]['H'] - H0
                def st7(L):
                    L += seg(kd, [(*q, z), (*q, hh('07'))], fl); reach(L, s7); w = lambda i: S[i]['loc'][1]
                    L1 = L + seg('cast', [(vb, q[1], hh('07')), (vb, m, hh('07')), (vb, m, hh('02')), (vb, w('02'), hh('02'))], fl); reach(L1, S['02'])
                    L2 = L + seg('cast', [(vb, m, hh('02')), (vb, m, hh('03')), (vb, m, hh('08')), (vb, w('08'), hh('08'))], 'first') + 1.6; reach(L2, S['08'])
                    L3 = L2 + seg('cast', [(vb, m, hh('08')), (vb, m, hh('04')), (vb, w('04'), hh('04'))], 'first'); reach(L3, S['04'])
                    for a, b, x, y in ((m, m, hh('07'), hh('04')),): marks.append(dict(circuit=cid, point=s7['id'], floor='ground', pts=[out3((v + 0.004, a, x)), out3((v + 0.004, b, y))]))
                T.append((*q, s7, st7))
                for i in ('01', '06'):   # down to the basement, in the wall / through the slab
                    p = S[i]; n = p['normalLoc']; a = (p['loc'][0] - n[0] * 0.05, p['loc'][1] - n[1] * 0.05); T.append((*a, p, lambda L, p=p, a=a: reach(L + seg('cast', [(*a, z), (*a, p['H'] - H0)], 'unit'), p)))
            grow(net, root, z, base, T, 'floor', fl, o)

        n_ = lambda p: p['normalLoc']
        def slot():
            i = riserOf.get(cid, upK[0]); upK[0] += 1; per = int((RS['v'][1] - RS['v'][0]) / CH['pitch_m']) + 1; col, row = i if isinstance(i, tuple) else (i % per, i // per); return (RS['v'][0] + (col + row * 0.5) * CH['pitch_m'], RS['face_u'] + 0.025 + row * RS['rowStep_m'])
        def into(p, q, h, z0):
            """the end of a vertical run at the edge of the box; if the run had to stand beside the point, a short groove to the side of the box"""
            n = p['normalLoc']; b = (p['loc'][0] - n[0] * (D / 2 + CH['cover_m']), p['loc'][1] - n[1] * (D / 2 + CH['cover_m'])); hb = CH['box_m'] / 2; off = math.dist(q, b)
            if p['mount'] != 'wall' or off < hb - D / 2: return [(*q, h + (hb if z0 > h else -hb))]
            e = (b[0] + (q[0] - b[0]) * hb / off, b[1] + (q[1] - b[1]) * hb / off); kd, w, s, t = host(*p['loc'], h, n); r = D / 2 + CH['side_m']
            if kd == 'block':
                x = [(k[0] - w['a'][0]) * w['d'][0] + (k[1] - w['a'][1]) * w['d'][1] for k in (q, b)]; sd = 1 if t >= 0 else -1
                chases.append(dict(wall=w['id'], circuit=cid, point=p['id'], side=sd, s=[r3(min(x) - r), r3(max(x) + r)], z=[r3(h - r), r3(h + r)], depth_m=r3(D + CH['cover_m']), thickness_m=w['t'], floor=w['fl'], aside=True))
            return [(*q, h), (*e, h)]
        away = byFloor.pop('site', None); perg = [p for p in ps if p['zone'] == 'X-PERG']
        zcT, cnT = HIGHZ - RT['clip_m'], ceil_net('plenum', 'first', None)
        def topWay(targets):
            """out of the top of the board, straight up the wall to the gypsum under the roof; from the main board through the slab over the entrance"""
            rt, L = up_(zcT); grow(cnT, rt, zcT, L, targets, 'plenum', 'first', off)
        def up_(zc):
            i_, n_a = topAt.get(cid, (0, 1))[:2]; k = i_ - (n_a - 1) / 2; rt = (P['at'][0] + P['n'][0] * 0.03, topAt[cid][2] if P['fl'] == 'first' and cid in topAt else P['at'][1] + k * RF['pitch_m']); t_ = P['bottom'] + P['height']
            if P['fl'] == 'first': return rt, seg('panel', [(*rt, t_), (*rt, zc)], 'first')
            a_, b_ = FS2['topRel'] - FS2['thickness_m'], FS2['topRel']; sleeves['RF'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*rt)], bottom=r3(H0 + a_), top=r3(H0 + b_)))
            return rt, seg('panel', [(*rt, t_), (*rt, a_)], 'ground') + seg('sleeve', [(*rt, a_), (*rt, b_)], 'first') + seg('riser', [(*rt, b_), (*rt, zc)], 'first')
        def toRoof(s, L, z1, tp):
            a = (RR['at'][0] + roofK[0] * CH['pitch_m'], RR['at'][1]); roofK[0] += 1; zr = ROOF + RT['aboveRoof_m']; got = {}
            dummy = {'id': RR['id'], 'floor': 'first'}; face, q, kd = climb(cid, dummy, *a, RR['normal'], z1, ROOF - 0.26, D)
            grow(floor_net('first', False), s, z1, L, [(*q, None, lambda L: got.update(L=L))], 'floor', 'first', off)
            L = got.get('L', 0) + seg(kd, [(*q, z1), (*q, ROOF - 0.25)], 'first') + seg('sleeve', [(*q, ROOF - 0.25), (*q, zr)], 'roof'); sleeves['RS'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*q)], bottom=r3(H0 + ROOF - 0.25), top=r3(H0 + ROOF)))
            if tp: grow(ceil_net('roof', 'roof', None), q, zr, L, [(*p['loc'], p, lambda L, p=p: reach(L + seg('roof', [(*p['loc'], zr), (*p['loc'], p['H'] - H0)], 'roof'), p)) for p in tp], 'roof', 'roof', off)
            else: seg('roof', [(*q, zr), (q[0], q[1], zr + 0.4)], 'roof')
        if c.get('climb') == 'top' or (cid in TOPS and ps):   # a unit above the gypsum: straight from the top of the board
            T = []; zc = zcT
            for p in ps:
                h = p['H'] - H0
                if p['mount'] == 'plenum': T.append((*p['loc'], p, lambda L, p=p, h=h: reach(L + seg('plenum', [(*p['loc'], zc), (*p['loc'], h)], P['fl'], lead=True), p))); continue
                face, q, kd = climb(cid, p, *p['loc'], p['normalLoc'], h, zc, D); T.append((*q, p, lambda L, p=p, q=q, h=h, kd=kd: reach(L + seg(kd, [(*q, zc), *into(p, q, h, zc)], P['fl']), p)))
            byFloor.clear(); topWay(T)
        elif c.get('climb') == 'kitchen':   # the unit over the kitchen: up in the end of the kitchen wall like the boilers, and on above the gypsum. There is no slab over the living room to hang from
            byFloor.clear(); s = (c['slot_v'], RS['face_u'] + 0.025); got = {}; zc = SOFFIT - RT['clip_m']; face, q, kd = climb(cid, {'id': RS['id'], 'floor': 'ground'}, s[0], RS['face_u'], RS['normal'], z, zc, D)
            grow(floor_net('ground', False), r0, z, base, [(*s, None, lambda L: got.update(L=L), RC)], 'floor', 'ground', off)
            L = got.get('L', 0) + seg('wallPass', [(*s, z), (*q, z)], 'ground') + seg(kd, [(*q, z), (*q, zc)], 'ground')
            grow(ceil_net('plenum', 'ground', None), q, zc, L, [(*p['loc'], p, lambda L, p=p: reach(L + seg('plenum', [(*p['loc'], zc), (*p['loc'], p['H'] - H0)], 'ground', lead=True), p)) for p in ps], 'plenum', 'ground', off)
        elif c.get('toBoard') == 'DB-F' or (sp and sp['to'] == 'first'):   # into the top of the board of the first floor
            byFloor.clear(); w_ = PANEL['DB-F']; s = (RF['at'][0], slotF.get(cid, RF['at'][1])); got = {}; topWay([(*s, None, lambda L: got.update(L=L), RF['at'])])
            far = [got.get('L', 0) + seg('panel', [(*s, zcT), (*s, w_['bottom'] + w_['height'])], 'first'), 'DB-F']
        elif cid in TOPS:   # straight up to the roof
            byFloor.clear(); q, L = up_(ROOF - 0.25); zr = ROOF + RT['aboveRoof_m']; seg('sleeve', [(*q, ROOF - 0.25), (*q, zr)], 'roof'); sleeves['RS'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*q)], bottom=r3(H0 + ROOF - 0.25), top=r3(H0 + ROOF))); seg('roof', [(*q, zr), (*q, zr + 0.4)], 'roof')
        elif P['fl'] == 'first' and 'roof' in byFloor: toRoof(r0, base, z, byFloor.pop('roof'))
        here = byFloor.pop(P['fl'], None) if P['fl'] in byFloor else None
        if here: serve(P['fl'], here, r0, base, off, z)
        if perg: sw = next(p for p in perg if p['type'] == 'switch'); alongBeam(sw)(sw['_L'])
        elif away:
            ex_ = c.get('exit', 'S'); X = dict(OD['exits'][ex_]); xs = exitsOf.setdefault(ex_, []); xs.append(cid) if cid not in xs else None; dv = (xs.index(cid) - (len(xs) - 1) / 2) * (DIA_MAX + 0.013); v_ = straightV(cid, X['at']) if X.get('straight') else X['at'][0] + dv; w_ = (v_ if X.get('straight') else X['out'][0] + dv, X['out'][1]); X['at'] = [v_, X['at'][1]]; got = {}
            grow(floor_net('ground', False), r0, z, base, [(*X['at'], None, lambda L: got.update(L=L))], 'floor', 'ground', off)
            outside(w_, got['L'] + seg('wallPass', [(*X['at'], z), (w_[0], X['at'][1], z), (*w_, z), (*w_, under(*w_, D, layer)[1])], 'ground'), [outPoint(p) for p in away], off)
        if P['fl'] == 'unit' and byFloor:   # the boiler of a unit: along the ceiling of the unit, up through the ground slab, then as every line to the roof
            at = INP['unitRiser']['at'][c['panel']]; zu = FM_SOFFIT - 0.03 - layer * 0.03; got = {}; top_ = P['bottom'] + P['height']
            if ('unitCeil', 'unit') not in NETS: NETS[('unitCeil', 'unit')] = area_net([r[2] for r in rooms if r[0] == 'unit' and r[1] == 'basement'], -0.8)
            base = seg('unitCeil', [(*r0, top_), (*r0, zu)], 'unit'); zg = slabTop['ground'] + RT['conduitAboveSlab_m'] + D / 2
            grow(NETS[('unitCeil', 'unit')], r0, zu, base, [(*at, None, lambda L: got.update(L=L))], 'unitCeil', 'unit', off)
            base = got.get('L', 0) + seg('sleeve', [(*at, zu), (*at, zg)], 'ground'); r0, z = at, zg; sleeves['GS1'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*at)], bottom=r3(H0 + FM_SOFFIT), top=r3(H0 + slabTop['ground'])))
        if c.get('toBoard') and INP['boards'][c['toBoard']].get('way'):   # the pool board: under the living room floor, under the sill of the vitrine, under the paving, down through the roof of the machine room
            X = INP['boards'][c['toBoard']]; A_, Y = X['at'], X['way']; ex = (Y['exit_v'], Y['outU'] - 0.15); ex = (straightV(cid, ex), ex[1]); got = {}; down = (A_['v'] + 0.05, A_['u'])
            grow(floor_net('ground', False), r0, z, base, [(*ex, None, lambda L: got.update(L=L))], 'floor', 'ground', off)
            L = got.get('L', 0) + seg('paving', [(*ex, z), (ex[0], down[1], z), (*down, z)], 'site') + seg('sleeve', [(*down, z), (*down, Y['roofBottom'])], 'site') + seg('open', [(*down, Y['roofBottom']), (*down, A_['bottomRel'] + X['size'][1])], 'site')
            far = [L, c['toBoard']]; sleeves['POOL'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*down)], bottom=r3(H0 + Y['roofBottom']), top=r3(H0 + Y['roofTop'])))
        for tf, tp in byFloor.items():   # the boilers: up in the end of the kitchen wall, then in the floor of the first floor to the roof
            s = slot(); got = {}; z1 = slabTop['first'] + RT['conduitAboveSlab_m'] + D / 2; und = FS1['topRel'] - FS1['thickness_m']
            face, q, kd = climb(cid, {'id': RS['id'], 'floor': 'ground'}, s[0], RS['face_u'], RS['normal'], z, und, D)
            grow(floor_net('ground', False), r0, z, base, [(*s, None, lambda L: got.update(L=L), RC)], 'floor', 'ground', off)
            L = got.get('L', 0) + seg('wallPass', [(*s, z), (*q, z)], 'ground') + seg(kd, [(*q, z), (*q, und)], 'ground') + seg('sleeve', [(*q, und), (*q, z1)], 'first'); sleeves['FS1'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*q)], bottom=r3(H0 + und), top=r3(H0 + FS1['topRel'])))
            toRoof(q, L, z1, tp)
        finish()

# the lines in the floor stay on the slab: not through concrete, not over the stairs
for fl in ('ground', 'first', 'unit'):
    bad_ = concAt(slabTop[fl] + 0.05).buffer(-0.03).union(void if fl == 'ground' else Polygon()); worst = 0
    for c in order:
        for s in c['_out']['segs']:
            if s['kind'] == 'floor' and s['floor'] == fl:
                x = LineString([loc(q) for q in s['pts']]).intersection(bad_).length; worst += x
                if x > 0.12: warnings.append(f"{c['id']}: {x:.2f} מ' מהקו ברצפה עובר בבטון או מעל המדרגות ({fl})")
    chk(f'{fl}/floor', worst < 0.5, f"קווי הרצפה, {fl}: {worst:.2f} מ' בתוך בטון או מעל פתח המדרגות")

# ---------------------------------------------------------------- boxes in the walls
for p in PT['points']:
    if p['mount'] != 'wall': continue
    v, u = p['loc']; z = p['H'] - H0; kind, w, s, t = host(v, u, z, p['normalLoc']); mam = p['zone'] == 'G-MAMAD'
    b = dict(point=p['id'], host='concrete' if mam else kind, circuit=taken.get(p['id']))
    if kind == 'block': b.update(wall=w['id'], side=1 if t >= 0 else -1, s=[r3(s - CH['box_m'] / 2), r3(s + CH['box_m'] / 2)], z=[r3(z - CH['box_m'] / 2), r3(z + CH['box_m'] / 2)], depth_m=CH['boxDeep_m'], thickness_m=w['t'])
    elif kind == 'concrete': b['wall'] = w
    boxes.append(b)
    if b['host'] is None: warnings.append(f"{p['id']}: אין קיר בתוכניות מאחורי הנקודה")
for i, a in enumerate(boxes):
    for b in boxes[i + 1:]:
        if a.get('wall') and a['wall'] == b.get('wall') and a['host'] == 'block' and a['side'] != b['side'] and a['s'][0] < b['s'][1] and b['s'][0] < a['s'][1] and a['z'][0] < b['z'][1] and b['z'][0] < a['z'][1]:
            chk(f"{a['point']}/{b['point']}/back", a['thickness_m'] >= CH['minBackToBack_m'], f"{a['point']} ו-{b['point']}: שתי קופסאות גב אל גב בקיר {round(a['thickness_m'] * 100)} ס\"מ ({a['wall']})")
for c in chases: chk(f"{c['circuit']}/{c['point']}/{c['wall']}/chase", c['depth_m'] <= c['thickness_m'] * CH['maxDepthRatio'] + 1e-6, f"{c['wall']}: חציבה {c['depth_m'] * 100:.1f} ס\"מ בקיר {c['thickness_m'] * 100:.0f} ס\"מ")
for w in J('data/architecture/blocks.json')['walls']:   # the same walls with a waiting change (OC-n): is a chase or a box inside a wider opening?
    if (w.get('variant') or {}).get('show') != 'changed': continue
    for c in chases + boxes:
        if c.get('wall') == w['id'].split('~')[0] and c.get('s'):
            for o in w['openings']:
                if o['s0'] - 0.02 < c['s'][1] and o['s1'] + 0.02 > c['s'][0] and o['z0'] < c['z'][1] - 0.02 and o['z1'] > c['z'][0] + 0.02: warnings.append(f"{c.get('point')}: נופל בתוך הפתח {o['id']} אם {w['variant']['change']} מאושר")
for p in PT['points']:   # no switch or socket on a board or on the gypsum box around it
    for k_, P in PANEL.items():
        if p['mount'] != 'wall' or 'at' not in P or P['fl'] != p['floor'] or tuple(round(x) for x in p['normalLoc']) != tuple(P['n']): continue
        d_ = [p['loc'][i] - P['at'][i] for i in (0, 1)]; al_ = abs(d_[0] * P['n'][1]) + abs(d_[1] * P['n'][0]); off_ = abs(d_[0] * P['n'][0] + d_[1] * P['n'][1]); h_ = p['H'] - H0
        if off_ < 0.3 and al_ < 1 and p['type'] == 'switch': chk(f"{p['id']}/{k_}/clear", al_ > P['width'] / 2 + 0.05, f"{p['id']}: {al_ - P['width'] / 2:.2f} מ' מקצה הלוח {k_}")
for p in PT['points']: chk(p['id'] + '/circuit', p['id'] in taken, f"{p['id']} שייך למעגל")

# ---------------------------------------------------------------- the boards: pillar -> house / unit 1 / unit 2, house -> pool (Avihai 24.12.2026)
def dev(c):
    K = INP['classes'][c['cls']]; A = c.get('amps', K['amps']); x = c.get('_out') or {}
    return dict(id=c['id'], name=c['name'], cls=c['cls'], poles=K['poles'], amps=A, curve=K['curve'], text=f"{'3×' if K['poles'] == 3 else ''}{A}A {K['curve']}", modules=K['poles'], cable=c.get('cable', K['cable']), kW=c['kW'],
                points=len(x.get('points', [])), **{k: c[k] for k in ('reserve', 'ask', 'drawn', 'extra', 'toBoard') if c.get(k)})
site = {1: 0.0, 2: 0.0, 3: 0.0}   # the three phases of the whole connection
def spread(cs):
    """single-phase breakers on the three phases: the heavy ones first, each on the lightest phase of its board (then of the whole site)"""
    load = {1: 0.0, 2: 0.0, 3: 0.0}
    for c in sorted(cs, key=lambda c: -c['kW']):
        d = c['_dev'] = dev(c)
        if INP['boards'][c['panel']].get('single'): d['phase'] = 1; load[1] += c['kW']; site[1] += c['kW']; continue
        if d.get('toBoard'):
            if d['poles'] == 1: d['phase'] = 1
            continue
        if d['poles'] == 3:
            if c['id'] != 'Y5':
                for f in load: load[f] += c['kW'] / 3; site[f] += c['kW'] / 3
        else: f = min(load, key=lambda f: (round(load[f], 3), round(site[f], 3))); d['phase'] = f; load[f] += c['kW']; site[f] += c['kW']
    return load
LOAD = {p: spread([c for c in INP['circuits'] if c['panel'] == p]) for p in INP['boards'] if p[0] != '_'}
def total(q, k):   # a board and everything that hangs on it
    return LOAD[q][k] + sum(total(r, k) for r in INP['boards'] if r[0] != '_' and any(c['id'] == INP['boards'][r].get('fedBy') for c in INP['circuits'] if c['panel'] == q))
def board(pid):
    B, X = INP['boards'][pid], INP['box']; cs = [c for c in INP['circuits'] if c['panel'] == pid]; load = dict(LOAD[pid])
    for q in INP['boards']:   # what hangs on this board through another board
        f = INP['boards'][q].get('fedBy') if q[0] != '_' else None
        if f and (any(c['id'] == f for c in cs) or any(x['id'] == f for x in B.get('feeds', []))):
            for k in load: load[k] += total(q, k)
    head = B.get('head') or INP['head']
    if B.get('feeds'): groups = [dict(id='FEED', name='הקווים שיוצאים מהפילר', poles=0, modules=0, circuits=[dict(id=f['id'], name=f['name'], cls='power3', poles=3, amps=f['amps'], curve='C', text=f"3×{f['amps']}A C", modules=3, cable=f['cable'], kW=0, points=0, toBoard=f['to'], feeder=f['line'], **({'extra': dict(f['meter'], kind='meter')} if f.get('meter') else {})) for f in B['feeds']])]
    elif B.get('groups'): groups = [dict(g, modules=g['poles'], circuits=[c['_dev'] for c in cs if c['group'] == g['id']]) for g in B['groups']]
    elif B.get('rcd'): groups = [dict(B['rcd'], modules=B['rcd']['poles'], circuits=[c['_dev'] for c in cs])]
    else: groups = [dict(g, modules=g['poles'], circuits=[c['_dev'] for c in cs if c['group'] == g['id']]) for g in INP['groups']]
    used = sum(h['modules'] for h in head) + sum(g['modules'] + sum(d['modules'] + (d.get('extra') or {}).get('modules', 0) for d in g['circuits']) for g in groups)
    rm, rows = B['rowModules'], B['rows']; layout, r, m = [], 0, 0
    def put(id_, n, kind, **k):
        nonlocal r, m
        if m + n > rm: r, m = r + 1, 0
        layout.append(dict(id=id_, row=r, m=m, n=n, kind=kind, **k)); m += n
    for h_ in head: put(h_['id'], h_['modules'], h_.get('kind') or {'Q0': 'main', 'SPD': 'spd', 'H1': 'lamps'}.get(h_['id'], 'head'))
    for g in groups:
        if g['modules']:
            if m and m + g['modules'] + 1 > rm: r, m = r + 1, 0
            put(g['id'], g['modules'], 'rcd')
        for d in g['circuits']:
            if m + d['modules'] + (d.get('extra') or {}).get('modules', 0) > rm: r, m = r + 1, 0   # a breaker and its meter / RCD stay together
            put(d['id'], d['modules'], 'breaker', cls=d['cls'])
            if (d.get('extra') or {}).get('modules'): put(d['id'] + '-X', d['extra']['modules'], d['extra'].get('kind', 'extra'), cls=d['cls'])
    if pid == 'MDB': size = [MP['width_m'], MP['height_m'], MP['depth_m']]
    elif B.get('size'): size = B['size']
    else: p = next(u['panel'] for u in units['units'] if u['panel']['id'] == pid); size = [p['width_m'], p['height_m'], p['depth_m']]
    need = X['topBottom_m'] * (2 if pid == 'MDB' else 1) + rows * X['rowPitch_m']
    chk(f'{pid}/rows', r < rows, f"{B['name']}: כל המכשירים נכנסים ב-{rows} שורות (בפועל {r + 1})")
    chk(f'{pid}/fit', need <= size[1] + 1e-6 and rm * X['module_m'] <= size[0] - 0.06, f"{B['name']}: {used} מודולים, {rows} שורות של {rm}. דרוש גובה {need:.2f} מ', יש {size[1]:.2f}")
    return dict(id=pid, name=B['name'], short=B['short'], fedBy=B.get('fedBy'), note=B.get('note') or X['note'], head=head, groups=groups, used=used, spare=rows * rm - used, rows=rows, rowModules=rm, module_m=X['module_m'], rowPitch_m=X['rowPitch_m'], layout=layout, needHeight_m=r3(need), box=size,
                breakers=sum(len(g['circuits']) for g in groups), rcds=sum(1 for g in groups if g['poles']), phases_kW={f'L{f}': round(x, 1) for f, x in load.items()}, **({'at': PLACE[pid]} if pid in PLACE else {}))
PB = INP['boards']['DB-P']; PLACE = {'DB-P': dict(faceITM=[r3(x) for x in itm(PB['at']['v'], PB['at']['u'])], normalITM=[r3(PB['at']['n'][0] * V[0]), r3(PB['at']['n'][0] * V[1])], bottomAbs=r3(H0 + PB['at']['bottomRel'])),
         'PIL': None}
_r = supply['meterCabinet']['ringITM']; _a, _b = min(((_r[i], _r[(i + 1) % 4]) for i in range(4)), key=lambda e: loc([(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2])[1])   # the street side of the cabinet
_L = math.dist(_a, _b); _m = [(_a[i] + _b[i]) / 2 for i in (0, 1)]; _n = [(_b[1] - _a[1]) / _L, -(_b[0] - _a[0]) / _L]; _s = 1 if _n[0] * U[0] + _n[1] * U[1] < 0 else -1; _n = [_s * x for x in _n]
PLACE['PIL'] = dict(faceITM=[r3(_m[i] - _n[i] * INP['boards']['PIL']['at']['behindDoor_m']) for i in (0, 1)], normalITM=[r3(x) for x in _n], bottomAbs=r3(H0 + INP['boards']['PIL']['at']['bottomRel']), behindDoor_m=INP['boards']['PIL']['at']['behindDoor_m'])
for k_ in ('DB-PL', 'DB-F'):
    A_ = INP['boards'][k_]['at']; q_ = pts[A_['point']] if A_.get('point') else None; n_ = A_['n']
    PLACE[k_] = dict(faceITM=q_['ITM'] if q_ else [r3(x) for x in itm(A_['v'], A_['u'])], normalITM=[r3(n_[0] * V[0]), r3(n_[0] * V[1])], bottomAbs=r3(q_['H'] - INP['boards'][k_]['size'][1] / 2 if q_ else H0 + A_['bottomRel']))
boards = [board(p) for p in ('PIL', 'MDB', 'DB-F', 'DB-U1', 'DB-U2', 'DB-P', 'DB-PL')]
# order: how many times two lines cross in plan, by floor. More than the limit = the order of the lanes was broken (Avihai 24.12.2026: "כבלים ברצפות נחתכים, ולא הולכים לפי הסדר")
_X = {}
for l_ in [c['_out'] for c in order]:
    for s_ in l_['segs']:
        if s_['kind'] in ('floor', 'plenum', 'slab', 'roof'):
            for a_, b_ in zip(s_['pts'], s_['pts'][1:]):
                if abs(a_[2] - b_[2]) < 1e-3 and abs(a_[0] - b_[0]) + abs(a_[1] - b_[1]) > 0.02: _X.setdefault(('floor' if s_['kind'] == 'floor' else 'ceiling') + ' ' + s_['floor'], []).append((l_['id'], LineString([a_[:2], b_[:2]])))
for k_, lim_ in INP['maxCrossings'].items():
    q_ = _X.get(k_, []); n_ = sum(1 for i_ in range(len(q_)) for j_ in range(i_ + 1, len(q_)) if q_[i_][0] != q_[j_][0] and q_[i_][1].distance(q_[j_][1]) < 1e-6)
    chk('order/' + k_, n_ <= lim_, f'סדר הקווים, {k_}: {n_} הצטלבויות (עד {lim_})')
# water: what is not 12V stays 3.5 m from the edge of the water, or higher than 2.5 m above the deck (IEC 60364-7-702, zones 1 and 2; for the electrician)
for p in PT['points']:
    if p['zone'][:2] != 'X-' or p['panel'] == 'DB-PL': continue
    d_ = gutter.distance(Point(p['loc'])); chk(p['id'] + '/water', d_ >= 3.5 or p['H'] - H0 >= 2.5 or p['floor'] == 'ground' or (bool(p.get('rcdNearWater')) and d_ > 2.0), f"{p['id']}: {d_:.1f} מ' מהמים, גובה {p['H'] - H0:.1f}" + (', על פחת 30mA. לאישור חשמלאי' if p.get('rcdNearWater') and d_ < 3.5 else ''))
for b_ in boards: b_['order'] = [x['id'] for x in b_['layout']]; del b_['order']
nx = boards[0]['phases_kW'].values(); chk('site/balance', max(nx) - min(nx) <= 0.1 * max(nx), f"איזון פאזות בחיבור: {boards[0]['phases_kW']} קילוואט")

lines = [c['_out'] for c in order]; by = defaultdict(float)
for c in lines:
    for k, v in c['by'].items(): by[k] += v
nr = upK[0]; seen = {c['wall'] for c in chases}
doc = {'_doc': 'ח7 – מעגלים, צנרת, חציבות, העלייה לקומה א\' והלוח הראשי. נוצר ע"י tools/electrical/propose_circuits.py – לא לערוך ידנית. הצעה, לאישור חשמלאי מוסמך.', 'status': INP['status'], 'source': INP['source'], 'classes': INP['classes'], 'conduitTypes': INP['conduitTypes'],
       'riser': {**{k: v for k, v in RF.items() if k not in ('_doc', 'at', 'pitch_m', 'box', 'into', 'toRoof')}, 'conduits': len(RF['into']), 'ITM': [r3(x) for x in itm(*RF['at'])], 'ringITM': [[r3(x) for x in itm(DF['at']['v'] + d_, u_)] for d_, u_ in ((0, RF['box']['u'][0]), (0, RF['box']['u'][1]), (RF['box']['depth_m'], RF['box']['u'][1]), (RF['box']['depth_m'], RF['box']['u'][0]))],
                 'parts': [[r3(H0 + slabTop['first']), r3(H0 + DF['at']['bottomRel'])], [r3(H0 + DF['at']['bottomRel'] + DF['size'][1]), r3(H0 + HIGHZ)]]},
       'boilerRiser': {**{k: v for k, v in RS.items() if k not in ('v', 'face_u', 'normal', 'rowStep_m', 'boxDepth_m')}, 'conduits': len(sleeves['FS1']), 'ITM': [r3(x) for x in itm(sum(RS['v']) / 2, RS['face_u'])]},
       'roofRiser': {**{k: v for k, v in RR.items() if k not in ('at', 'normal')}, 'conduits': roofK[0], 'ITM': [r3(x) for x in itm(*RR['at'])]}, 'commCabinet': INP['commCabinet'], 'sleeves': sleeves, 'lines': lines, 'chases': chases, 'marks': marks, 'boxes': boxes, 'chaseRule': CH['note'], 'boxSize': {'w': CH['box_m'], 'd': CH['boxDeep_m']}, 'boards': boards, 'live': INP['live'],
       'checks': checks, 'warnings': sorted(set(warnings)), 'summary': {'lines': len(lines), 'length_m': {k: r3(v) for k, v in by.items()}, 'total_m': r3(sum(by.values())), 'chase_m': r3(sum(c['z'][1] - c['z'][0] for c in chases if not c.get('aside'))), 'aside': sum(1 for c in chases if c.get('aside')), 'chasedWalls': len(seen), 'boxesBlock': sum(b['host'] == 'block' for b in boxes), 'boxesConcrete': sum(b['host'] == 'concrete' for b in boxes), 'checks': len(checks), 'failed': sum(not c['ok'] for c in checks)}}
holes = [(q['circuit'], Point(loc(q['ITM'])).buffer(q['D_mm'] / 2000 + 0.005)) for k in ('RF', 'FS1') for q in sleeves[k]]
hit = sorted({f"{b['id']} ({i})" for b in GR['ceiling']['beams'] for i, h in holes if LineString([loc(q) for q in b['axisITM']]).buffer(b['width_m'] / 2, cap_style=2).intersects(h)})
chk('sleeves/beams', not hit, "השרוולים לקומה א' לא פוגעים בקורה: " + (', '.join(hit) or 'אין קורה במקום')); doc['summary'].update(checks=len(checks), failed=sum(not c['ok'] for c in checks))
def dump(p, d): return json.dumps(d, ensure_ascii=False, separators=(',', ':'))
bad = False
for p, d in (('data/electrical/circuits.json', doc),):
    t = dump(p, d)
    if '--check' in sys.argv: bad |= not os.path.exists(os.path.join(ROOT, p)) or open(os.path.join(ROOT, p), encoding='utf-8').read() != t
    else: open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(t)
if '--check' in sys.argv: print('circuits:', 'OUT OF DATE' if bad else 'up to date'); sys.exit(1 if bad else 0)
print(json.dumps(doc['summary'], ensure_ascii=False)); [print(b['id'], {k: b[k] for k in ('used', 'spare', 'rows', 'needHeight_m', 'breakers', 'rcds', 'phases_kW')}) for b in boards]; print('riser', nr, 'roof', roofK[0])
for c in checks:
    if not c['ok']: print('✘', c['text'])
for w in doc['warnings']: print('!', w)
