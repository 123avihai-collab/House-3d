#!/usr/bin/env python3
"""ח7 – circuits, conduits and the main panel (proposal for a licensed electrician).

The way of the power (Avihai 24.12.2026): panel -> floor fill (on the concrete, under the tiles) -> a vertical chase in the block wall
-> the box at the height of the point. Lamps: from the switch up the same wall to the ceiling. In concrete there is no chase: the conduit
is laid before the pour. Wet rooms are not crossed in the floor: up outside, over the ceiling, down to the point.
First floor (E19 / E23, Avihai 13.11.2026): no sub panel, every circuit its own line; all of them rise in one place (riser) into the floor
fill of the first floor. Everything here is axis-parallel in the house frame (v, u); lanes keep the lines apart.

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
for w in J('data/architecture/blocks.json')['walls']:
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
FS1 = FS['FS1']; gal = next(poly(t['ringITM']) for t in tiling['rooms'] if t['floor'] == 'first' and 'חלל עולה' in (t['roomName'] or ''))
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
        self.a = prep(area); self.area = area; self.w = prep(unary_union(list(walls))) if walls else None; self.near = prep(near) if near is not None else None; self.c = {}; self.o = 0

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

    def way(self, tree, goals, used, bundle=None):
        """from any cell of the tree to the first of the goals. Beside lines already laid it is cheaper: the lines run together and part at the rooms
        (Avihai 24.12.2026: "cables run together and split to the rooms")"""
        gs = list(goals); hc = {}; bf = RT['bundleFactor']; bundle = bundle or {}
        def h(k):   # never more than the real rest of the way
            if k not in hc: hc[k] = min(abs(k[0] - g[0]) + abs(k[1] - g[1]) for g in gs) * G * bf
            return hc[k]
        D = {}; P = {}; H = [(h(k), i, k, None) for i, k in enumerate(tree)]; heapq.heapify(H); n = len(H)
        for _, _, k, _ in H: D[(k, None)] = 0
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


NETS = {}; BUN = defaultdict(dict); USED = defaultdict(dict)   # what is already laid in every lane: the next line moves aside
def floor_net(fl, mamad):
    k = (fl, mamad)
    if k not in NETS:
        wet = [w.buffer(-RT['reach_m'], join_style=2) for w in ofType(fl, 'wet')]
        NETS[k] = area_net(dry(fl) + (ofType(fl, 'mamad') if mamad else []), slabTop[fl] + 0.05, wet + ([void] if fl == 'ground' else []))
    return NETS[k]
def ceil_net(kind, fl, zone):
    k = (kind, fl, zone if kind == 'slab' and fl == 'ground' else None)
    if k not in NETS:
        rs = [r[2] for r in rooms if r[0] == fl and r[1] != 'court']
        if kind == 'plenum': NETS[k] = area_net([r[2] for r in rooms if r[0] == fl and r[1] != 'mamad'], PT['dropRel'] + RT['plenumAboveDrop_m'], [void])
        elif kind == 'roof': NETS[k] = Net(unary_union(rs).envelope.buffer(3))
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
MP = supply['mainPanel']; PANEL = {'MDB': dict(fl='ground', at=loc(MP['faceITM']), n=(-1, 0), bottom=MP['bottomRel'], width=MP['width_m'])}
for u in units['units']:
    p = u['panel']; n = p['normalITM']; PANEL[p['id']] = dict(fl='unit', at=loc(p['faceITM']), n=(round(n[0] * V[0] + n[1] * V[1]), round(n[0] * U[0] + n[1] * U[1])), bottom=p['bottomAbs'] - H0, width=p['width_m'], height=p['height_m'])
SMALL = {k: dict(fl='site') for k in ('DB-P', 'DB-PL', 'DB-B')}; PANEL.update(SMALL)   # their lines are short and have a way of their own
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
    lines_comm.append(dict(id=f'C{i + 1}', panel=pn, cls='comm', group=None, kW=0, name=f"תקשורת: {next(z['name'] for z in PT['zones'] if z['id'] == p['zone'])}", take=[[p['id']]]))
for pn in PANEL:
    q = [c for c in order + lines_comm if c['panel'] == pn]
    if pn == 'MDB': q += [dict(id=s['id'], cls='comm', panel='MDB', take=[], spare=s, name=s['name'], kW=0) for s in INP['spareConduits']]
    nl = RT['layers']
    for i, c in enumerate(q): laneOf[c['id']] = (((i // nl) % RT['lanes'] - (RT['lanes'] - 1) / 2) * RT['lanePitch_m'], i % nl, i, len(q)); c['_run'] = True
    order += [c for c in q if c.get('spare')]
order += lines_comm; taken = {}; upK = [0]; roofK = [0]; sleeves = defaultdict(list)


def select(c):
    o = []
    for t in c['take']:
        o += [pts[t[0]]] if len(t) == 1 else [p for p in PT['points'] if p['zone'] == t[0] and p['type'] == t[1]]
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
                     farthest_m=r3(far[0]), farthest=far[1], voltDrop_pct=round(vd, 2) if vd is not None else None, viaRiser=any(s['kind'] == 'sleeve' for s in segs), spare=bool(sp), **({'ask': c['ask']} if c.get('ask') else {}))
    if vd is not None: chk(cid + '/volt', vd <= K.get('maxDrop_pct', RT['maxVoltDrop_pct']), f'{cid}: מפל מתח {vd:.1f}% בנקודה הרחוקה ({far[0]:.0f} מ\')')


for c in order:
    K = INP['classes'][c['cls']]; sp = c.get('spare'); Dmm = sp['conduit_mm'] if sp else K['conduit_mm']; D = Dmm / 1000; cid = c['id']; off, layer, idx, cnt = laneOf[cid]
    P = PANEL[c['panel']]; ps = select(c); segs = []; far = [0, None]
    for p in ps:
        if p['id'] in taken: raise SystemExit(f"{p['id']} in two circuits: {taken[p['id']]}, {cid}")
        taken[p['id']] = cid
    def seg(kind, q, floor, typ=None):
        o = [q[0]]
        for x in q[1:]:
            if math.dist(x, o[-1]) > 2e-3: o.append(x)
        if len(o) < 2: return 0
        L = sum(math.dist(o[i], o[i + 1]) for i in range(len(o) - 1))
        segs.append(dict(kind=kind, type=typ or {'cast': 'cast', 'slab': 'cast', 'beam': 'cast', 'poolWall': 'cast', 'padCast': 'cast', 'garden': 'cobra', 'underGutter': 'cobra', 'crossBeam': 'surface', 'sleeve': 'riser', 'riser': 'riser', 'unitCeil': 'surface', 'paving': 'cobra', 'roof': 'rigid'}.get(kind, 'flex'), floor=floor, length_m=r3(L), pts=[out3(x) for x in o])); return L
    def reach(L, p):
        if L > far[0]: far[0], far[1] = L, p['id']

    def grow(net, root, z, base, targets, kind, floor, o):
        """one tree from the root to all targets [(v, u, tag, after)]; every branch leaves the nearest place of the tree. o = lane offset"""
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
            face, q, kd = climb(cid, sw, v, u, sw['normalLoc'], hs, zb, D); L += seg(kd, [(*q, hs + CH['box_m'] / 2), (*q, zb), (q[0], ub, zb)], 'ground')
            for i, vf in enumerate(sorted({p['loc'][0] for p in ps if p['role'] == 'fan'})):
                A = L + seg('beam', [(q[0] if i == 0 else vPrev, ub, zb), (vf, ub, zb)], 'ground'); vPrev = vf; L = A
                for p in ps:
                    if p['loc'][0] != vf or p is sw: continue
                    pv, pu = p['loc']; h = p['H'] - H0
                    if p['role'] == 'fan': reach(A + seg('crossBeam', [(vf, 13.17, zb), (vf, 16.275, zb)], 'site') * 0.5 + seg('crossBeam', [(pv, pu, zb), (pv, pu, h)], 'site'), p)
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
        elif ps:   # the bar: along the wall it stands on, inside its pour
            b0 = pts[a_['point']]; v0, u0 = b0['loc']; zb = b0['H'] - H0 - B_['size'][1] / 2 - 0.05 - layer * 0.05; s_ = 0
            for p in ps:
                v, u = p['loc']; h = p['H'] - H0; reach(seg('cast', [(v0 + 0.06, u0, b0['H'] - H0 - B_['size'][1] / 2), (v0 + 0.06, u0, zb), (v + 0.06, u, zb), (v + 0.06, u, h), (v, u, h)], 'site'), p)
        finish(); continue
    # panel -> its floor
    k = idx - (cnt - 1) / 2; al = (-P['n'][1], P['n'][0]); spread = min(0.03 * k * 1.0, 9) if cnt < 14 else k * (P['width'] - 0.1) / (cnt - 1); fl = P['fl']
    z = slabTop[fl] + RT['conduitAboveSlab_m'] + D / 2 + layer * RT['layerStep_m']; r0 = (P['at'][0] + al[0] * spread + P['n'][0] * (0.02 + layer * 0.03), P['at'][1] + al[1] * spread + P['n'][1] * (0.02 + layer * 0.03))
    base = seg('panel', [(*r0, P['bottom']), (*r0, z)], fl)
    fig = P['at'][0] + P['n'][0] * 0.3, P['at'][1] + P['n'][1] * 0.3
    byFloor = defaultdict(list)
    for p in ps: byFloor['ground' if p['zone'] == 'G-STAIR' else p['floor']].append(p)
    if sp: byFloor[sp['to']] = []

    def serve(fl, ps, root, base, o, z):
        """the points of one floor from a root on its fill"""
        T, net = [], floor_net(fl, any(p['zone'] == 'G-MAMAD' for p in ps)).lane(round(o, 3)); up = defaultdict(list); stairPts = [p for p in ps if p['zone'] == 'G-STAIR' and c.get('stairs')]
        for p in ps:
            if p in stairPts: continue
            if upward(p): up[p['zone']].append(p); continue
            v, u = p['loc']; n = p['normalLoc'] or (0, 1); h = p['H'] - H0
            if p['mount'] in ('island', 'floorBox', 'plenum'):
                T.append((v, u, p, lambda L, p=p, v=v, u=u, h=h: reach(L + seg('island' if p['mount'] == 'island' else 'floorBox', [(v, u, z), (v, u, h)], fl), p))); continue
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
        climbs = []
        for zid, us in up.items():   # from below to the ceiling of the zone: at its switch, or in the riser
            lamp = next((p for p in us if p['mount'] in ('ceiling', 'plenum')), None); drop = fl == 'ground' and zid != 'G-MAMAD' and not (zid == 'G-LIV' and c['cls'] == 'light')
            zc = (PT['dropRel'] + RT['plenumAboveDrop_m']) if drop else (lamp['ceilingRel'] if lamp else next(p['ceilingRel'] for p in PT['points'] if p['floor'] == fl and p.get('ceilingRel') is not None and p['mount'] == 'ceiling')) + RT['slabAboveSoffit_m']
            kindC = 'plenum' if drop else 'slab'; zc += (layer * RT['layerStep_m'] if drop else 0); sw = zoneSwitch.get(zid) or next(zoneSwitch[p['zone']] for p in ps if p['zone'] in zoneSwitch)
            own = sw in ps; cn = ceil_net(kindC, fl, zid)
            def over(L, at, us=us, zc=zc, kindC=kindC, cn=cn):
                R = []
                for p in us:
                    v, u = p['loc']; h = p['H'] - H0
                    if p['mount'] in ('ceiling', 'plenum'): R.append((v, u, p, lambda L, p=p, v=v, u=u, h=h: reach(L + seg(kindC, [(v, u, zc), (v, u, h)], fl), p))); continue
                    face, q, kd = climb(cid, p, v, u, p['normalLoc'], h, zc, D)
                    R.append((*q, p, lambda L, p=p, q=q, h=h, kd=kd: reach(L + seg(kd, [(*q, zc), *into(p, q, h, zc)], fl), p)))
                grow(cn, at, zc, L, R, kindC, fl, o)
            if c.get('climb') == 'riser': climbs.append(('riser', over, zc)); continue
            n = sw['normalLoc']; hs = sw['H'] - H0; face, q, kd = climb(cid, sw, *sw['loc'], n, hs if own else z, zc, D)
            if own:
                prev = next(t for t in T if t[2] is sw); i = T.index(prev)
                def both(L, prev=prev, sw=sw, q=q, kd=kd, over=over, hs=hs, zc=zc, n=n):
                    prev[3](L)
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
        if any(x[0] == 'riser' for x in climbs):
            s = slot(); T.append((*s, None, lambda L: climbs[0][1](L + seg('riser', [(*s, z), (*s, climbs[0][2])], fl), s)))
        grow(net, root, z, base, T, 'floor', fl, o)

    n_ = lambda p: p['normalLoc']
    def slot():
        i = upK[0]; upK[0] += 1; per = int((RS['v'][1] - RS['v'][0]) / CH['pitch_m']) + 1; return (RS['v'][0] + (i % per) * CH['pitch_m'], RS['face_u'] + 0.025 + (i // per) * RS['rowStep_m'])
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
    here = byFloor.pop(P['fl'], None) if P['fl'] in byFloor else None
    if here: serve(P['fl'], here, r0, base, off, z)
    if perg: sw = next(p for p in perg if p['type'] == 'switch'); alongBeam(sw)(sw['_L'])
    elif away:
        X = OD['exits'][c.get('exit', 'S')]; got = {}; w_ = (X['out'][0] + off, X['out'][1])
        grow(floor_net('ground', False), r0, z, base, [(*X['at'], None, lambda L: got.update(L=L))], 'floor', 'ground', off)
        outside(w_, got['L'] + seg('wallPass', [(*X['at'], z), (w_[0], X['at'][1], z), (*w_, z), (*w_, under(*w_, D, layer)[1])], 'ground'), [outPoint(p) for p in away], off)
    if P['fl'] == 'unit' and byFloor:   # the boiler of a unit: along the ceiling of the unit, up through the ground slab, then as every line to the roof
        at = INP['unitRiser']['at'][c['panel']]; zu = FM_SOFFIT - 0.03 - layer * 0.03; got = {}; top_ = P['bottom'] + P['height']
        if ('unitCeil', 'unit') not in NETS: NETS[('unitCeil', 'unit')] = area_net([r[2] for r in rooms if r[0] == 'unit' and r[1] == 'basement'], -0.8)
        base = seg('unitCeil', [(*r0, top_), (*r0, zu)], 'unit'); zg = slabTop['ground'] + RT['conduitAboveSlab_m'] + D / 2 + layer * RT['layerStep_m']
        grow(NETS[('unitCeil', 'unit')], r0, zu, base, [(*at, None, lambda L: got.update(L=L))], 'unitCeil', 'unit', off)
        base = got.get('L', 0) + seg('sleeve', [(*at, zu), (*at, zg)], 'ground'); r0, z = at, zg; sleeves['GS1'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*at)], bottom=r3(H0 + FM_SOFFIT), top=r3(H0 + slabTop['ground'])))
    if c.get('toBoard') and INP['boards'][c['toBoard']].get('way'):   # the pool board: under the living room floor, under the sill of the vitrine, under the paving, down through the roof of the machine room
        X = INP['boards'][c['toBoard']]; A_, Y = X['at'], X['way']; ex = (Y['exit_v'], Y['outU'] - 0.15); got = {}; down = (A_['v'] + 0.05, A_['u'])
        grow(floor_net('ground', False), r0, z, base, [(*ex, None, lambda L: got.update(L=L))], 'floor', 'ground', off)
        L = got.get('L', 0) + seg('paving', [(*ex, z), (ex[0], down[1], z), (*down, z)], 'site') + seg('sleeve', [(*down, z), (*down, Y['roofBottom'])], 'site') + seg('open', [(*down, Y['roofBottom']), (*down, A_['bottomRel'] + X['size'][1])], 'site')
        far = [L, c['toBoard']]; sleeves['POOL'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*down)], bottom=r3(H0 + Y['roofBottom']), top=r3(H0 + Y['roofTop'])))
    for tf, tp in byFloor.items():   # first floor / roof: through the riser
        s = slot(); got = {}
        grow(floor_net('ground', False), r0, z, base, [(*s, None, lambda L: got.update(L=L))], 'floor', 'ground', off)
        z1 = slabTop['first'] + RT['conduitAboveSlab_m'] + D / 2 + layer * RT['layerStep_m']; und = FS1['topRel'] - FS1['thickness_m']
        L = got.get('L', 0) + seg('riser', [(*s, z), (*s, und)], 'ground') + seg('sleeve', [(*s, und), (*s, z1)], 'first'); sleeves['FS1'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*s)], bottom=r3(H0 + und), top=r3(H0 + FS1['topRel'])))
        if tf == 'first':
            if tp: serve('first', tp, s, L, off, z1)
            else: seg('floor', [(*s, z1), (s[0], s[1] + 0.4, z1)], 'first')
            continue
        a = (RR['at'][0] + roofK[0] * CH['pitch_m'], RR['at'][1]); roofK[0] += 1; zr = ROOF + RT['aboveRoof_m']; got = {}
        dummy = {'id': RR['id'], 'floor': 'first'}; face, q, kd = climb(cid, dummy, *a, RR['normal'], z1, ROOF - 0.26, D)
        grow(floor_net('first', False), s, z1, L, [(*q, None, lambda L: got.update(L=L))], 'floor', 'first', off)
        L = got.get('L', 0) + seg(kd, [(*q, z1), (*q, ROOF - 0.25)], 'first') + seg('sleeve', [(*q, ROOF - 0.25), (*q, zr)], 'roof'); sleeves['RS'].append(dict(circuit=cid, D_mm=Dmm, ITM=[r3(x) for x in itm(*q)], bottom=r3(H0 + ROOF - 0.25), top=r3(H0 + ROOF)))
        if tp: grow(ceil_net('roof', 'roof', None), q, zr, L, [(*p['loc'], p, lambda L, p=p: reach(L + seg('roof', [(*p['loc'], zr), (*p['loc'], p['H'] - H0)], 'roof'), p)) for p in tp], 'roof', 'roof', off)
        else: seg('roof', [(*q, zr), (q[0], q[1], zr + 0.4)], 'roof')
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
for k_ in ('DB-PL', 'DB-B'):
    A_ = INP['boards'][k_]['at']; q_ = pts[A_['point']] if A_.get('point') else None; n_ = A_['n']
    PLACE[k_] = dict(faceITM=q_['ITM'] if q_ else [r3(x) for x in itm(A_['v'], A_['u'])], normalITM=[r3(n_[0] * V[0]), r3(n_[0] * V[1])], bottomAbs=r3(q_['H'] - INP['boards'][k_]['size'][1] / 2 if q_ else H0 + A_['bottomRel']))
boards = [board(p) for p in ('PIL', 'MDB', 'DB-U1', 'DB-U2', 'DB-P', 'DB-PL', 'DB-B')]
# water: what is not 12V stays 3.5 m from the edge of the water, or higher than 2.5 m above the deck (IEC 60364-7-702, zones 1 and 2; for the electrician)
for p in PT['points']:
    if p['zone'][:2] != 'X-' or p['panel'] == 'DB-PL': continue
    d_ = gutter.distance(Point(p['loc'])); chk(p['id'] + '/water', d_ >= 3.5 or p['H'] - H0 >= 2.5 or p['floor'] == 'ground', f"{p['id']}: {d_:.1f} מ' מהמים, גובה {p['H'] - H0:.1f}")
for b_ in boards: b_['order'] = [x['id'] for x in b_['layout']]; del b_['order']
nx = boards[0]['phases_kW'].values(); chk('site/balance', max(nx) - min(nx) <= 0.1 * max(nx), f"איזון פאזות בחיבור: {boards[0]['phases_kW']} קילוואט")

lines = [c['_out'] for c in order]; by = defaultdict(float)
for c in lines:
    for k, v in c['by'].items(): by[k] += v
nr = upK[0]; seen = {c['wall'] for c in chases}
doc = {'_doc': 'ח7 – מעגלים, צנרת, חציבות, העלייה לקומה א\' והלוח הראשי. נוצר ע"י tools/electrical/propose_circuits.py – לא לערוך ידנית. הצעה, לאישור חשמלאי מוסמך.', 'status': INP['status'], 'source': INP['source'], 'classes': INP['classes'], 'conduitTypes': INP['conduitTypes'],
       'riser': {**{k: v for k, v in RS.items() if k not in ('v', 'face_u', 'normal')}, 'conduits': nr, 'ITM': [r3(x) for x in itm(sum(RS['v']) / 2, RS['face_u'])], 'ringITM': [[r3(x) for x in itm(*q)] for q in ((RS['v'][0] - 0.05, RS['face_u']), (RS['v'][1] + 0.05, RS['face_u']), (RS['v'][1] + 0.05, RS['face_u'] + RS['boxDepth_m']), (RS['v'][0] - 0.05, RS['face_u'] + RS['boxDepth_m']))], 'bottom': r3(H0 + slabTop['ground']), 'top': r3(H0 + FS1['topRel'] - FS1['thickness_m'])},
       'roofRiser': {**{k: v for k, v in RR.items() if k not in ('at', 'normal')}, 'conduits': roofK[0], 'ITM': [r3(x) for x in itm(*RR['at'])]}, 'commCabinet': INP['commCabinet'], 'sleeves': sleeves, 'lines': lines, 'chases': chases, 'marks': marks, 'boxes': boxes, 'chaseRule': CH['note'], 'boxSize': {'w': CH['box_m'], 'd': CH['boxDeep_m']}, 'boards': boards, 'live': INP['live'],
       'checks': checks, 'warnings': sorted(set(warnings)), 'summary': {'lines': len(lines), 'length_m': {k: r3(v) for k, v in by.items()}, 'total_m': r3(sum(by.values())), 'chase_m': r3(sum(c['z'][1] - c['z'][0] for c in chases if not c.get('aside'))), 'aside': sum(1 for c in chases if c.get('aside')), 'chasedWalls': len(seen), 'boxesBlock': sum(b['host'] == 'block' for b in boxes), 'boxesConcrete': sum(b['host'] == 'concrete' for b in boxes), 'checks': len(checks), 'failed': sum(not c['ok'] for c in checks)}}
beams = [b for b in GR['ceiling']['beams'] if LineString([loc(q) for q in b['axisITM']]).buffer(b['width_m'] / 2).intersects(box(RS['v'][0] - 0.03, RS['face_u'], RS['v'][1] + 0.03, RS['face_u'] + RS['boxDepth_m']))]
chk('RS-1/beams', not beams, "העלייה לקומה א' לא פוגעת בקורה: " + (', '.join(b['id'] for b in beams) or 'אין קורה במקום')); doc['summary'].update(checks=len(checks), failed=sum(not c['ok'] for c in checks))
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
