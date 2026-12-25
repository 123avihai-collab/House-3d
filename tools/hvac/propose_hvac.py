#!/usr/bin/env python3
"""Air conditioning proposal: tools/hvac/hvac-inputs.json -> data/hvac/hvac.json (loads, comparison of the three options, units, ducts,
pipes, drains, condensers, checks). --check: fails when the stored file is not up to date."""
import json, math, os, sys
from shapely.geometry import Point, Polygon, LineString, box
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
I = J('tools/hvac/hvac-inputs.json'); PT = J('data/electrical/points.json'); F = PT['frame']; OP = {o['id']: o for o in J('data/architecture/openings.json')['openings']}
NET = {n['id']: n for n in J('data/plumbing/network.json')['nodes']}; H0 = J('data/site/origin.json').get('H0', 280.5); H0 = H0 if isinstance(H0, (int, float)) else 280.5
r3 = lambda x: round(x + 0.0, 3)
def loc(p): a, b = p[0] - F['origin'][0], p[1] - F['origin'][1]; return a * F['v'][0] + b * F['v'][1], a * F['u'][0] + b * F['u'][1]
def itm(v, u): return [r3(F['origin'][k] + v * F['v'][k] + u * F['u'][k]) for k in (0, 1)]
out3 = lambda q: [*itm(q[0], q[1]), r3(H0 + q[2])]
ZP = {z['id']: Polygon([loc(p) for p in z['polyITM']]).buffer(0) for z in PT['zones'] if z.get('polyITM')}
CLOSET = {'G-MASTER': 'G-CLOSET', 'F-R1': 'F-CL1', 'F-R2': 'F-CL2'}   # the open wardrobe room of a bedroom, cooled with it
checks = []; chk = lambda ref, ok, text: checks.append(dict(ref=ref, ok=bool(ok), text=text))
DR = J('data/finishes/dropped-ceiling.json')['floors']['ground']['height_rel']   # the gypsum of the ground floor
U = {u['id']: u for u in I['units']}; EQ = I['equipment']

# ---------------- loads
L = I['loads']; h = L['hall']; T = L['outside_C'] - L['inside_C']; area = lambda ids: sum(OP[i]['width_m'] * (OP[i]['headRel'] - OP[i]['sillRel']) for i in ids)
gl = {k: area(v) for k, v in h['windows'].items()}; first = J('data/structure/floor-ground.json')['ceiling']['slab']
big_ = {u['id'] for u in I['units'] if u['eq'] == 'big' or u.get('helps')}; second = [u for u in I['units'] if u.get('helps')]   # the units of the central space: the big one and those that help it
low = Polygon([loc(p) for p in next(s for s in first if s['id'] == 'FS1').get('polygonITM') or next(s for s in first if s['id'] == 'FS1')['footprintITM']]).buffer(0)
hall = ZP['G-LIV'].union(ZP['G-KIT']); lowA = hall.intersection(low).area; dbl = hall.area - lowA; gal = ZP[h['gallery']].area
vol = dbl * h['doubleH_m'] + lowA * h['lowH_m'] + gal * h['galleryH_m']; roofA = dbl + gal; b = hall.bounds
ext = ((12.95 - 6.26) + (12.87 - 5.45) + (12.95 - 7.2)) * h['doubleH_m'] - sum(gl.values())
cases = {}
for k, s in L['sun_Wm2'].items():
    c = {'שמש דרך זכוכית': L['shgc'] * sum(gl[d] * s[d] for d in gl), 'הולכה בזכוכית': L['U_glass'] * sum(gl.values()) * T, 'קירות': L['U_wall'] * ext * (T + L['sunExtra_C']['wall']),
         'גג': L['U_roof'] * roofA * (T + L['sunExtra_C']['roof']), 'חדירת אוויר': 0.33 * L['airChanges'] * vol * T, 'אנשים': L['people'] * L['person_W'], 'מכשירים ותאורה': L['equipment_W']}
    cases[k] = {'parts_W': {a: round(x) for a, x in c.items()}, 'total_W': round(sum(c.values()))}
peak = max(c['total_W'] for c in cases.values()); TW = L['winterInside_C'] - L['winterOutside_C']
heat = (L['U_glass'] * sum(gl.values()) + L['U_wall'] * ext + L['U_roof'] * roofA + 0.33 * L['airChanges'] * vol) * TW
flow = peak * L['sensibleShare'] / (0.335 * L['supplyDT_C'])
load = {'status': L['status'], 'note': L['note'], 'area_m2': r3(hall.area), 'double_m2': r3(dbl), 'low_m2': r3(lowA), 'gallery_m2': r3(gal), 'volume_m3': round(vol), 'glass_m2': {k: round(v, 1) for k, v in gl.items()},
        'cases': cases, 'peak_W': peak, 'peak_BTU': round(peak * 3.412), 'heating_W': round(heat), 'flow_m3h': round(flow),
        'pick': '6 כ"ס', 'why': f'השיא יוצא {peak / 1000:.1f} קילוואט ({round(peak * 3.412 / 1000)} אלף BTU). יחידה של 6 כ"ס נותנת עד 14 קילוואט, כלומר רזרבה של {round((14000 / peak - 1) * 100)}%. 7 כ"ס לא נחוצים לפי ההנחות האלה'}
chk('load/big', 14000 >= peak, f'עומס שיא {peak} ואט מול 14,000'); FL_ = EQ['big']['flow_m3h'] + sum(EQ[u['eq']]['flow_m3h'] for u in second); chk('flow/big', FL_ >= flow, f'ספיקה נדרשת {round(flow)} מול {FL_} מ"ק לשעה')
rooms = []
for u in I['units']:
    if u['id'] in big_: continue
    A = ZP[u['zone']].area; A += ZP[CLOSET[u['zone']]].area if u['zone'] in CLOSET else 0; W = A * L['rooms_Wm2'][u['floor']]; cap = {'s': 2500, 'm': 3500}[u['eq']]
    rooms.append({'unit': u['id'], 'area_m2': round(A, 1), 'load_W': round(W), 'unit_W': cap}); chk('load/' + u['id'], cap >= W * 0.98, f"{u['name']}: עומס {round(W)} ואט, יחידה {cap}")

# ---------------- the jets of the three options: entrainment + buoyancy
def jet(z0, deg, dT, reach):
    K = I['jet']; q1 = (EQ['big']['flow_m3h'] - 2 * I['kitchenDiffuser']['flow_m3h']) / K['count'] / 3600; d = K['nozzle_m']; v0 = q1 / (math.pi * d * d / 4)
    a = math.radians(deg); M = q1 * v0; mx, mz, Q, x, z, t, dt = M * math.cos(a), M * math.sin(a), q1, 0, z0, 0, .002; B = 9.81 * dT / 297 * q1; lowest = z0
    while t < 30:
        m = math.hypot(mx, mz); v = m / Q; rb = math.sqrt(Q / v / math.pi)
        if v < .15 or z <= .1 or x >= reach or z > 7: break
        ds = v * dt; Q += 2 * math.pi * rb * K['entrain'] * v * ds; mz += B / v * ds; x += mx / m * ds; z += mz / m * ds; t += dt; lowest = min(lowest, z)
    return dict(x_m=round(x, 1), z_m=round(max(z, .1), 1), lowest_m=round(max(lowest, .1), 1), v_ms=round(v, 2)), v0
opts = []
for o in I['options']:
    c, v0 = jet(o['z'], o['dirCool_deg'], I['jet']['supplyCool_C'], o['reach_m']); w, _ = jet(o['z'], o['dirHeat_deg'], I['jet']['supplyHeat_C'], o['reach_m'])
    opts.append({**{k: o[k] for k in ('id', 'name', 'pros', 'cons')}, 'z_m': o['z'], 'cool': c, 'heat': w, 'recommended': o['id'] == I['recommended']})

# ---------------- geometry: every item is a set of simple shapes in ITM + H
items = []
def B(v, u, z, kind, **k): c = itm((v[0] + v[1]) / 2, (u[0] + u[1]) / 2); return dict(t='box', c=[*c, r3(H0 + (z[0] + z[1]) / 2)], s=[r3(v[1] - v[0]), r3(z[1] - z[0]), r3(u[1] - u[0])], m=kind, **k)
def Tb(pts, d, kind, **k): return dict(t='tube', pts=[out3(p) for p in pts], d=r3(d), m=kind, **k)
def item(id, name, layer, floor, shapes, rows, unit=None, **k): items.append(dict(id=id, name=name, layer=layer, floor=floor, shapes=shapes, rows=rows, unit=unit, **k))
DIR = {'+v': (1, 0), '-v': (-1, 0), '+u': (0, 1), '-u': (0, -1)}
hg = I['hang']; foot = {}; BD = I['bodies']
# the side of the unit that its pipes leave from: +1 / -1 along its width; a point of the unit: how far out of that side, how far behind the front
side_ = lambda u: (lambda p: 1 if p[1 if u['blow'][1] == 'v' else 0] > u['at'][1 if u['blow'][1] == 'v' else 0] else -1)(next(p for p in I['pipes'] if p['unit'] == u['id'])['legs'][0]['path'][0])
def port(u, out, y, sd=None):
    e = EQ[u['eq']]; dr = DIR[u['blow']]; w = (0, 1) if u['blow'][1] == 'v' else (1, 0); k = (sd or side_(u)) * (e['w'] / 2 + out); f = e['d'] / 2 - y
    return u['at'][0] + dr[0] * f + w[0] * k, u['at'][1] + dr[1] * f + w[1] * k
dirI = lambda d: [r3(d[0] * F['v'][k] + d[1] * F['u'][k]) for k in (0, 1)]
# a body of data/hvac/bodies.json at a place: x and y are its axes in ITM (a mirror image when they are left-handed), fit stretches it along them. The shapes it stands for are marked b
def Bd(g, at, x, y, fit=(1, 1), **k): return dict(g=g, at=out3(at), x=dirI(x), y=dirI(y), fit=[r3(f) for f in fit], **k)
stand = lambda s: {**s, 'b': 1}
for u in I['units']:
    e = EQ[u['eq']]; bx = u['blow'][1] == 'v'; hv, hu = (e['d'] / 2, e['w'] / 2) if bx else (e['w'] / 2, e['d'] / 2); v, w = u['at']; V, Uu = [v - hv, v + hv], [w - hu, w + hu]; z = [u['z'], u['z'] + e['h']]; sf = I['levels'][u['floor']]['soffit']
    foot[u['id']] = (V, Uu, z); sh = [stand(B(V, Uu, z, 'unit'))]; dr = DIR[u['blow']]; n = I['plenumBox_m']['big' if u['eq'] == 'big' else 'small']; pz = [z[0] + .01, z[1] - .01]
    side = (V[1], V[1] + n) if u['blow'] == '+v' else (Uu[0] - n, Uu[0]) if u['blow'] == '-u' else (Uu[1], Uu[1] + n)
    if bx: sh.append(B(side, [Uu[0] + .05, Uu[1] - .05] if u['eq'] != 'big' else Uu, pz, 'duct'))
    else: sh.append(B([V[0] + .025, V[1] - .025], side, pz, 'duct'))
    item(u['id'], f"{u['id']} {u['name']}: {e['name']}", 'hvacUnits', u['floor'], sh, [['מידות (גובה × אורך × עומק)', f"{e['h'] * 100:g} × {e['w'] * 100:g} × {e['d'] * 100:g} ס\"מ"], ['דגם ייחוס', e['source']], ['תחתית היחידה', '%+.2f' % z[0]], ['מרווח לתקרה', f"{(sf - z[1]) * 100:.0f} ס\"מ"], ['נקודת חשמל', u['point']], ['לאימות', e['assumed']]], u['id'], warn=u.get('warn'),
         bodies=[Bd(BD['in'][u['eq']], (*port(u, -e['w'] / 2, 0), z[0]), (0, side_(u)) if bx else (side_(u), 0), (-dr[0], -dr[1]), **({'turn': ['drain']} if u['floor'] == 'first' else {}))])
    rods = []
    for sd in (1, -1):
        for y in (BD['rod']['y'], e['d'] - BD['rod']['y']):   # through the ears of the unit
            a, c = port(u, BD['rod']['out'], y, sd); rods += [Tb([(a, c, z[1] - .1), (a, c, sf)], hg['rod_m'], 'steel'), B([a - hg['foot_m'] / 2, a + hg['foot_m'] / 2], [c - hg['foot_m'] / 2, c + hg['foot_m'] / 2], [z[1] - .095, z[1] - .07], 'rubber')]
    item('H-' + u['id'], f"תלייה של {u['id']}", 'hvacUnits', u['floor'], rods, [['פירוט', hg['note']]], u['id'])
    chk('hang/' + u['id'], 0.02 <= sf - z[1] and z[0] >= u['drop'] + .02, f"{u['id']}: {(sf - z[1]) * 100:.0f} ס\"מ מעל, {(z[0] - u['drop']) * 100:.0f} ס\"מ מתחת")
    zone = ZP[u['zone']] if u['id'] != 'AC-1' else hall; zone = zone.union(ZP[CLOSET[u['zone']]].buffer(0.02)) if u['zone'] in CLOSET else zone
    chk('room/' + u['id'], zone.buffer(.06).contains(box(V[0], Uu[0], V[1], Uu[1])), f"{u['id']}: כל היחידה בתוך החדר")
    s = I['service']; m, back = s['margin_m'], s['back_m']; q = [[V[0] - m, V[1] + m], [Uu[0] - m, Uu[1] + m]]; ax = 0 if bx else 1; q[ax] = [q[ax][0] - back + m, q[ax][1] - m] if dr[ax] > 0 else [q[ax][0] + m, q[ax][1] + back - m]
    zz = zone.bounds; q = [[max(q[0][0], zz[0] + .03), min(q[0][1], zz[2] - .03)], [max(q[1][0], zz[1] + .03), min(q[1][1], zz[3] - .03)]]
    if 'service_u' in u: q[1] = u['service_u']
    (a0, a1), (c0, c1) = q; f = s['frame_m']; y = [u['drop'], u['drop'] + s['panel_m']]
    fr = [B([a0, a1], [c0, c0 + f], y, 'grille'), B([a0, a1], [c1 - f, c1], y, 'grille'), B([a0, a0 + f], [c0 + f, c1 - f], y, 'grille'), B([a1 - f, a1], [c0 + f, c1 - f], y, 'grille')]
    k = max(4, round((c1 - c0) / .08)); fr += [B([a0 + f, a1 - f], [c0 + (i + .5) * (c1 - c0) / k - .004, c0 + (i + .5) * (c1 - c0) / k + .004], y, 'grille') for i in range(1, k - 1)]
    g_, gw, gd = BD['service'][u['eq']]; wd, dp = ((c1 - c0, a1 - a0) if bx else (a1 - a0, c1 - c0)); mid = [(a0 + a1) / 2 + dr[0] * dp / 2, (c0 + c1) / 2 + dr[1] * dp / 2]
    item('G-' + u['id'], f"{s['name']} ({u['id']})", 'hvacGrilles', u['floor'], [stand(x) for x in fr], [['פתח', f'{(a1 - a0) * 100:.0f} × {(c1 - c0) * 100:.0f} ס"מ'], ['שימוש', s['note']], ['גובה', '%+.2f' % u['drop']]], u['id'], bodies=[Bd(g_, (*mid, u['drop']), (0, 1) if bx else (1, 0), (-dr[0], -dr[1]), (wd / gw, dp / gd))])
    ew, ed = e['w'], e['d']; fits = (a1 - a0 - 2 * f >= 2 * hv - .001) and (c1 - c0 - 2 * f >= 2 * hu - .001); chk('service/' + u['id'], fits, f"{u['id']}: פתח {(a1 - a0) * 100:.0f}×{(c1 - c0) * 100:.0f} מול יחידה {2 * hv * 100:.0f}×{2 * hu * 100:.0f}")
ins = I['ductInsulation_m']; ductLines = []; nj = 0
for i, d in enumerate(I['ducts']):
    z = d['z']; P = [(*p, z) for p in d['path']]; o = d['d'] + 2 * ins; sf = I['levels']['ground']['soffit']; sh = [Tb(P, o, 'flex')]; ln = LineString(d['path']); ductLines.append((d['name'], ln, o)); e = P[-1]; LL = ln.length
    for k in range(max(1, int(LL / hg['ductEvery_m']))): p = ln.interpolate((k + .5) * LL / max(1, int(LL / hg['ductEvery_m']))); sh.append(Tb([(p.x, p.y, z + o / 2), (p.x, p.y, sf)], .008, 'steel'))
    item(f'D-{i + 1}', d['name'], 'hvacDucts', 'ground', sh, [['קוטר פנימי', f"{d['d'] * 100:g} ס\"מ, בידוד {ins * 100:g} ס\"מ"], ['אורך', f'{LL:.1f} מ\'']], 'AC-1')
    chk('duct/' + d['name'], z + o / 2 <= sf and z - o / 2 >= DR - .001, f"{d['name']}: {o * 100:g} ס\"מ בתוך הנמכה של {(sf - DR) * 100:.0f}")
    if d['end'] == 'jet':
        nj += 1; N = I['jet']; q1 = (EQ['big']['flow_m3h'] - 2 * I['kitchenDiffuser']['flow_m3h']) / N['count']
        item(f'J-{nj}', f"ג'ט {nj}", 'hvacGrilles', 'ground', [stand(dict(t='nozzle', c=out3((6.27, e[1], z)), dir=[r3(x) for x in F['v']], d=N['nozzle_m'], D=d['d'] + .04, m='jet'))], [['קוטר פתח', f"{N['nozzle_m'] * 100:g} ס\"מ"], ['ספיקה', f'{q1:.0f} מ"ק לשעה'], ['מהירות ביציאה', f'{v0:.1f} מ\' לשנייה'], ['כיוון', f"בקירור אופקי, בחימום {N['tiltHeat_deg']}° כלפי מטה. עדיף ג'ט עם מנוע הטיה"]], 'AC-1', bodies=[Bd('jet', (6.27, e[1], z), (0, 1), (-1, 0))])
    else:
        K = I['kitchenDiffuser']; a = K['size_m'] / 2; item(f'KD-{i + 1}', 'מפזר תקרתי במטבח', 'hvacGrilles', 'ground', [stand(B([e[0] - a, e[0] + a], [e[1] - a, e[1] + a], [DR, DR + .015], 'grille')), stand(B([e[0] - a * .75, e[0] + a * .75], [e[1] - a * .75, e[1] + a * .75], [DR + .015, z], 'duct'))], [['מידה', f"{K['size_m'] * 100:g} × {K['size_m'] * 100:g} ס\"מ"], ['ספיקה', f"{K['flow_m3h']} מ\"ק לשעה"]], 'AC-1', bodies=[Bd('diffuser', (e[0], e[1], DR), (1, 0), (0, 1))])
for i, (n, a, w) in enumerate(ductLines):
    for m, b2, w2 in ductLines[i + 1:]: chk(f'ducts/{n}/{m}', a.distance(b2) >= (w + w2) / 2 - .001, f'{n} מול {m}: מרווח {(a.distance(b2) - (w + w2) / 2) * 100:.0f} ס"מ')
for s in I['slots']:
    u = U[s['unit']]; z = [u['z'] + .02, u['z'] + EQ[u['eq']]['h'] - .02]; d, g = s['duct'], s['slot']; sh = [B(d['v'], d['u'], z, 'duct')]
    if s['face'] == 'down': sh.append(B(g['v'], g['u'], [u['drop'], z[1]], 'duct')); gs = [B(g['v'], g['u'], [u['drop'] - .004, u['drop'] + .012], 'grille')]
    else: gs = [B(g['v'], g['u'], z, 'grille')]
    gx, gy = g['v'][1] - g['v'][0], g['u'][1] - g['u'][0]; gc = (sum(g['v']) / 2, sum(g['u']) / 2); long = (1, 0) if gx > gy else (0, 1); dr = DIR[u['blow']]
    if s['face'] == 'down': body = Bd('slot', (*gc, u['drop']), long, (long[1], long[0]), (max(gx, gy) / BD['slot_m'][0], min(gx, gy) / BD['slot_m'][1]))
    else: body = Bd('side_grille', (*gc, sum(z) / 2), long, (-dr[0], -dr[1]), (max(gx, gy) / BD['sideGrille_m'][0], 1))
    gs = [stand(x) for x in gs]
    item('D-' + u['id'], f"תעלת אספקה {u['name']}", 'hvacDucts', u['floor'], sh, [['סוג', 'תעלת פח מבודדת, קצרה']], u['id'])
    item('S-' + u['id'], f"מפזר קווי {u['name']}", 'hvacGrilles', u['floor'], gs, [['אורך', f"{max(g['v'][1] - g['v'][0], g['u'][1] - g['u'][0]) * 100:.0f} ס\"מ"], ['כיוון', 'כלפי מטה' if s['face'] == 'down' else 'אופקי, לתוך החדר']], u['id'], bodies=[body])

# ---------------- shaft, refrigerant pipes, condensers
S = I['shaft']; t = S['wall_m']; v, u, z = S['v'], S['u'], [S['from'], S['to']]
item('SH-AC', S['name'], 'hvacPipes', 'first', [B([v[0], v[0] + t], u, z, 'shaft'), B([v[0] + t, v[1]], [u[0], u[0] + t] if S.get('faces') == 'v0u0' else [u[1] - t, u[1]], z, 'shaft')], [['איפה', S['where']], ['פירוט', S['note']]], None, warn='לאישור האדריכל והקונסטרוקטור')
op = S['opening']; hole = box(op['v'][0], op['u'][0], op['v'][1], op['u'][1])
chk('shaft/slab', low.contains(hole), 'הפתח בתוך תקרת הקרקע FS1')
for b_ in J('data/structure/floor-ground.json')['ceiling']['beams'] + J('data/structure/floor-roof.json')['ceiling']['beams']:
    a = b_.get('axisITM')
    if a: chk('shaft/' + b_['id'], LineString([loc(p) for p in a]).buffer(b_['width_m'] / 2, cap_style=2).distance(hole) > 0, f"הפיר מחוץ לקורה {b_['id']}")
for o in OP.values():
    if o['floor'] == 'first': c = loc(o['centerITM']); chk('shaft/' + o['id'], Point(c).distance(box(v[0], u[0], v[1], u[1])) > o['width_m'] / 2, f"הפיר לא מסתיר את {o['id']}")
R = I['roof']; branches = []; owns = []; cond = {c['unit']: c for c in R['condensers']}; tubes = 0; di = I['insulation_m']
for p in I['pipes']:
    un = U[p['unit']]; e = EQ[un['eq']]; dl, dg = e['liquid_mm'] / 1000 + 2 * di, e['gas_mm'] / 1000 + 2 * di; k = p['k']; leg = p['legs'][0]; c = cond[p['unit']]; ex = 'up' not in p
    ga = (S['opening']['v'][0] + .04 + k * .07) if ex else p['up'][0]; top = (ga, S['at'][1] if ex else p['up'][1])
    path = [tuple(x) for x in leg['path'] if x != 'shaft']
    if ex: path[-1] = (ga, path[-1][1]); path.append(top); chk('shaft/' + p['unit'], hole.contains(Point(top)), f"{p['unit']}: עולה דרך הפתח של הפיר")
    o = e['out']; cv = c['at'][0]; cu = c['at'][1]; sd = 1 if c['face'] == '+v' else -1; ce = (cv - sd * o['d'] / 2, cu - o['w'] / 2 + .12)
    TR = R['tray']; own = p['unit'] in TR['own']; sl_ = 0 if own else TR['lanes'].index(TR['share'].get(p['unit'], p['unit'])); nl = len(TR['lanes']); tv = TR['v'] - ((nl - 1) * TR['pitch'] + TR['mid']) / 2 + sl_ * TR['pitch'] + (TR['mid'] if cond[TR['lanes'][sl_]]['at'][0] > TR['v'] else 0); cs = -sd if p['unit'] not in TR['share'] else sd   # its lane in the tray, the side of its cable
    rows = [['קוטר נוזל / גז', f"{e['liquid_mm']:g} / {e['gas_mm']:g} מ\"מ, בידוד {di * 1000:g} מ\"מ"]]
    # from the port of the unit straight out, up, and along the way of the pipe. On the roof: down beside the unit and into its valve from the side, the cable to the isolator
    zp = un['z'] + BD['pipe']['z'][un['eq']]; ax = 1 if un['blow'][1] == 'v' else 0; VL = BD['valve']; vv = cv + sd * (o['d'] / 2 - VL['y'][un['eq']]); sideU = cu - o['w'] / 2; z0c = R['deck'] + R['stand_m']; si_ = I['power']['isolator_m']
    def line(off, d, kind):
        dv = off * .7; z = leg['z']; y = BD['powerY'][un['eq']] if kind == 'cable' else BD['pipe'][kind + 'Y']; zq = un['z'] + e['h'] / 2 if kind == 'cable' else zp
        p0, p1 = (port(un, t, y) for t in ((-.01, .045) if kind == 'cable' else (.06, .07))); mid = list(p1); mid[ax] = path[1][ax] + dv
        q = [(*p0, zq), (*p1, zq), (*p1, z), (*mid, z)] + [(x + dv, y_ + dv, z) for x, y_ in path[1:]]; q = [c_ for i_, c_ in enumerate(q) if not i_ or math.dist(c_, q[i_ - 1]) > .002]; a = [q[-1], (q[-1][0], q[-1][1], R['deck'])]
        # on the roof: up inside the cowl, one straight run in the tray (the liquid pipe over the gas pipe), straight out beside its unit, up and into the valve
        ord_ = {'gas': 0, 'liquid': 1, 'cable': 2}[kind]; tz = TR['gas_z'] + (TR['liquidUp'] if kind == 'liquid' else 0); lv = tv + (cs * TR['cable'] if kind == 'cable' else 0); hu_ = a[-1][1] if ex else p['up'][1] + (TR['cable'] if kind == 'cable' else 0)
        ul = sideU - VL['side_m'] - (0, .045, .08)[ord_]; ev = cv if kind == 'cable' else vv; zv = z0c + (o['h'] * .5 if kind == 'cable' else VL[kind + 'Z']); eu = sideU - si_[2] / 2 if kind == 'cable' else sideU
        g = [a[-1], (*a[-1][:2], tz)] + ([] if ex or abs(hu_ - a[-1][1]) < .002 else [(a[-1][0], hu_, tz)])
        if own: lv, hu_ = a[-1][0], ul; g = [a[-1], (*a[-1][:2], tz)]   # a unit far from the shaft: its own cowl, straight to its condenser
        r = [(lv, hu_, tz), (lv, ul, tz), (ev, ul, tz)] + ([(ev, ul, zv - .05), (ev, eu, zv - .05), (ev, eu, zv)] if kind == 'cable' else [(ev, ul, zv), (ev, eu, zv)])
        if kind == 'gas' and own: owns.append((p['unit'], sd, vv, ul, p['up']))
        elif kind == 'gas': branches.append((p['unit'], sd, vv, ul, None if ex else p['up'], cs))
        return q, a, g + r
    A, Bb = line(-.02, dl, 'liquid'), line(.02, dg, 'gas'); C = line(.045, I['power']['commCable_m'], 'cable'); ln = LineString([x[:3] for x in A[0] + A[1][1:] + A[2][1:]]); n = sum(math.dist(x, y) for x, y in zip(ln.coords, ln.coords[1:]))
    rows.append(['אורך עד המדחס', f'{n:.1f} מ\'']); rows.append(['כבל', I['power']['note']]); p['len'] = n
    for part, fl, nm in ((0, un['floor'], 'בתקרה'), (1, 'first', 'בפיר' if ex else 'דרך הגג'), (2, 'roof', 'על הגג')):
        item(f"P-{un['id']}-{part + 1}", f"צנרת גז וכבל, {un['id']} {un['name']}, {nm}", 'hvacPipes', fl, [Tb(A[part], dl, 'pipe', k='liquid'), Tb(Bb[part], dg, 'pipe', k='gas'), Tb(C[part], I['power']['commCable_m'], 'cable')], rows, un['id'], warn=un.get('warn') if un['id'] == 'AC-3' else None)
    chk('pipe/' + un['id'], n <= (30 if un['eq'] == 'big' else 20), f"{un['id']}: צנרת {n:.1f} מ' (סף עבודה {30 if un['eq'] == 'big' else 20}, לאמת בדגם)")
    hv, hu = o['d'] / 2, o['w'] / 2; z0 = R['deck'] + R['stand_m']; V, Uu = [cv - hv, cv + hv], [cu - hu, cu + hu]; fx = V[1] if sd > 0 else V[0]
    sh = [stand(B(V, Uu, [z0, z0 + o['h']], 'cond')), stand(dict(t='fan', c=out3((fx, cu - hu * .2, z0 + o['h'] / 2)), dir=[r3(sd * x) for x in F['v']], d=r3(o['h'] * .72), m='fan'))]
    for y in (cu - hu * .7, cu + hu * .7): sh += [B([V[0] - .05, V[1] + .05], [y - .025, y + .025], [z0 - .05, z0], 'steel')] + [B([x - .04, x + .04], [y - .04, y + .04], [R['deck'], z0 - .05], 'rubber') for x in (V[0], V[1])]
    si = I['power']['isolator_m']; sh.append(B([cv - si[0] / 2, cv + si[0] / 2], [Uu[0] - si[2], Uu[0]], [z0 + o['h'] * .5, z0 + o['h'] * .5 + si[1]], 'isolator'))   # on the side of the unit itself, not on a post
    item('C-' + un['id'], f"מדחס של {un['id']} {un['name']}", 'hvacRoof', 'roof', sh, [['מידות (גובה × אורך × עומק)', f"{o['h'] * 100:g} × {o['w'] * 100:g} × {o['d'] * 100:g} ס\"מ"], ['משקל', f"כ-{o['kg']} ק\"ג"], ['דגם ייחוס', e['source']], ['העמדה', 'על הגבהה עם בולמי רעידות. ' + R['deckNote']], ['חשמל', 'מנתק שירות מוגן מים, על דופן המדחס'], ['מי הפשרה', 'בחימום מטפטף מעט מים על הגג, ומשם לנקזי הגג']], un['id'], bodies=[Bd(BD['out'][un['eq']], (fx, cu, z0), (0, -1), (-sd, 0))])
# the closed tray, its legs, the branch of every unit and the cowls over the openings of the roof
TR = R['tray']; tw = [TR['v'] - TR['w'] / 2, TR['v'] + TR['w'] / 2]; cz = [R['deck'], TR['cowl_z']]; cm = TR['cowlMargin']; o_ = S['opening']; lo = min(b_[4][1] for b_ in branches if b_[4]) - .06; hi = o_['u'][0] - cm
tray = [B(tw, [lo, hi], TR['z'], 'tray'), B([o_['v'][0] - cm - .02, o_['v'][1] + cm + .02], [o_['u'][0] - cm, o_['u'][1] + cm], cz, 'tray')]; nleg = math.ceil((hi - lo) / TR['legs_m'])
for i in range(nleg + 1): y = lo + .06 + i * (hi - lo - .12) / nleg; tray.append(B([tw[0] + .02, tw[1] - .02], [y - .04, y + .04], [R['deck'], TR['z'][0]], 'rubber'))
for un_, sd, vv, ul, up, cs in branches:
    tray.append(B(sorted([tw[1] if sd > 0 else tw[0], vv - .03 if sd > 0 else vv + .03]), [ul - TR['branch'][0], ul + TR['branch'][1]], TR['z'], 'tray'))
    if up: tray += [B([up[0] + .1, tw[0]], [up[1] - .04, up[1] + .06], TR['z'], 'tray'), B([up[0] - .1, up[0] + .1], [up[1] - .1, up[1] + .1], cz, 'tray')]
for un_, sd, vv, ul, up in owns:   # its own closed tray and cowl
    m_ = TR['ownCowl_m'] / 2; to = vv - .03 if up[0] > vv else vv + .03; v_ = sorted([to, up[0]]); nl_ = math.ceil((v_[1] - v_[0]) / TR['legs_m'])
    bx_ = [B(v_, [ul - TR['branch'][0], ul + TR['branch'][1]], TR['z'], 'tray'), B([up[0] - m_, up[0] + m_], [min(ul - TR['branch'][0], up[1] - m_), max(ul + TR['branch'][1], up[1] + m_)], cz, 'tray')] + [B([x_ - .04, x_ + .04], [ul - .1, ul + .02], [R['deck'], TR['z'][0]], 'rubber') for x_ in (v_[0] + .2 + i * (v_[1] - v_[0] - .5) / nl_ for i in range(nl_ + 1))]
    item('TRAY-' + un_, f'תעלת הצנרת על הגג, {un_}', 'hvacRoof', 'roof', bx_, [['אורך', f"{v_[1] - v_[0]:.1f} מ'"], ['מעל הפתח', 'ארגז סגור, הצנרת לא יוצאת גלויה']], None, warn='מידות ואיטום: הנחה, לאישור יועץ האיטום')
item('TRAY-roof', 'תעלת הצנרת של המזגנים על הגג', 'hvacRoof', 'roof', tray, [['מידות', f"רוחב {TR['w'] * 100:g} ס\"מ, גובה {(TR['z'][1] - TR['z'][0]) * 100:g} ס\"מ, אורך {hi - lo:.1f} מ'"], ['סדר הקווים', R['trayNote']], ['מעל הפתחים', 'כובע פח אטום למים, עם דופן נפתחת לשירות'], ['עגינה', 'על רגלי גומי, בלי לקדוח באיטום']])
cb = [(c['unit'], box(c['at'][0] - EQ[U[c['unit']]['eq']]['out']['d'] / 2, c['at'][1] - EQ[U[c['unit']]['eq']]['out']['w'] / 2, c['at'][0] + EQ[U[c['unit']]['eq']]['out']['d'] / 2, c['at'][1] + EQ[U[c['unit']]['eq']]['out']['w'] / 2)) for c in R['condensers']]
for i, (n, a) in enumerate(cb):
    for m, b2 in cb[i + 1:]: chk(f'cond/{n}/{m}', a.distance(b2) >= .3, f'{n} מול {m}: {a.distance(b2):.2f} מ\'')
roofP = Polygon([loc(p) for p in J('data/structure/floor-first.json')['ceiling']['slab'][0].get('polygonITM') or J('data/structure/floor-first.json')['ceiling']['slab'][0]['footprintITM']]).buffer(0)
for n, a in cb: chk('cond/roof/' + n, roofP.contains(a), f'{n}: על תקרת הגג')
HT = [loc((x['E'], x['N'])) for x in [NET['HTR@roof']] + J('data/plumbing/proposal.json')['unitHot']['heaters']]
for n, a in cb: chk('cond/boiler/' + n, min(a.distance(Point(q)) for q in HT) > 1.2, f'{n}: רחוק מהדודים')

# ---------------- drains
for d in I['drains']:
    n = NET[d['node']]; end = loc((n['E'], n['N'])); du = U[d['units'][0]]; ds = side_(du) * (-1 if du['floor'] == 'first' else 1); DP = BD['drain']; zo = du['z'] + DP['z']; fl = {'ground': 0.0, 'first': 3.85}[d['floor']] - I['drainRules']['floorAbove_m']; sl = d['slope']
    def run(q, z):
        o = [(*q[0], z)]
        for a, b2 in zip(q, q[1:]): z -= math.dist(a, b2) * sl; o.append((*b2, z))
        return o
    mz = d['start'] - max([LineString(b2).length for b2 in d['branches']] or [0]) * sl; main = run([tuple(x) for x in d['main']], mz); sh = []
    for b2 in d['branches']:
        z = mz + LineString(b2).length * sl; un = min(d['units'], key=lambda i: math.dist(U[i]['at'], b2[0])); q = run([tuple(x) for x in b2], z); sh.append(Tb([(*b2[0], U[un]['z'] + .03), *q], d['d'], 'drain'))
    dn = tuple(d['down']); f = [(*dn, fl), *([(*x, fl) for x in d['floorPath']] if 'floorPath' in d else [(dn[0], end[1], fl)]), (*end, fl)]; tot = [(*port(du, DP['out'] - .03, DP['y'], ds), zo), (*main[0][:2], zo), *main] if main[0][2] > zo + .02 else [(*port(du, DP['out'] - .03, DP['y'], ds), zo), *main]; tot = tot + f; sh.append(Tb(tot, d['d'], 'drain'))
    # a strap on a rod every metre, always lower than the one before
    DC, sf = I['drainClip'], I['levels'][d['floor']]['soffit']; ml = LineString([x[:2] for x in main]); nc = max(1, int(ml.length / DC['every_m']))
    for i in range(nc):
        s_ = (i + .5) * ml.length / nc; p, q_ = ml.interpolate(s_), ml.interpolate(s_ + .01); zc = main[0][2] - s_ * sl; k_ = DC['strap_m'] / .01 / 2; ux, uy = (q_.x - p.x) * k_, (q_.y - p.y) * k_
        sh += [Tb([(p.x - ux, p.y - uy, zc), (p.x + ux, p.y + uy, zc)], d['d'] + .005, 'steel'), Tb([(p.x, p.y, zc + d['d'] / 2), (p.x, p.y, sf)], DC['rod_m'], 'steel')]
    chk('drain/fall/' + d['id'], all(a[2] >= b2[2] for a, b2 in zip(main, main[1:])) and (main[0][2] <= zo + .001 or 'משאב' in d['note']), f"{d['id']}: יורד כל הדרך" + (', המשאבה מרימה ליציאה' if main[0][2] > zo + .001 else ', היציאה גבוהה מהתחלת הצינור'));  sh.append(dict(t='ring', c=out3((*end, 0.0 if d['floor'] == 'ground' else 3.85)), m='drainEnd'))
    sh += [dict(t='arrow', a=out3(a), b=out3(b2), m='drainEnd') for a, b2 in zip(main, main[1:]) if math.dist(a, b2) > .6]; names = ', '.join(d['units'])
    LL = sum(math.dist(a, b2) for a, b2 in zip(tot, tot[1:]))
    item(d['id'], f'ניקוז מזגנים {names}', 'hvacDrains', d['floor'], sh, [['לאן', d['to'] + ' (הטבעת התכולה מסמנת את הנקודה)'], ['מתחיל / נגמר בתקרה', f"{main[0][2]:.2f} / {main[-1][2]:.2f}, יורד {(main[0][2] - main[-1][2]) * 100:.0f} ס\"מ"], ['צינור', f"{d['d'] * 1000:g} מ\"מ, שיפוע {sl * 100:g}%"], ['ירידה', f"בחציבה ליד קיר {d['chase']}, ואז במילוי הרצפה"], ['אורך', f'{LL:.1f} מ\''], ['איך', d['note']], ['כלל', I['drainRules']['note']], *([['שרוול', d['sleeve']]] if 'sleeve' in d else [])], None, warn=d.get('warn'))
    chk('drain/' + d['id'], main[-1][2] - d['d'] / 2 > (DR if d['floor'] == 'ground' else 6.31), f"{d['id']}: נגמר בגובה {main[-1][2]:.2f}, מעל ההנמכה")
# lamps inside a unit
for p in PT['points']:
    if p['mount'] == 'ceiling':
        for i, (V, Uu, z) in foot.items():
            if p['floor'] == U[i]['floor'] and box(V[0], Uu[0], V[1], Uu[1]).buffer(.05).contains(Point(p['loc'])): chk(f"lamp/{p['id']}", i == 'AC-6', f"גוף התאורה {p['id']} באותו מקום כמו {i}: יורד לתחתית ההנמכה")
doc = {'_doc': 'מיזוג אוויר: הצעה. נוצר על ידי tools/hvac/propose_hvac.py מתוך tools/hvac/hvac-inputs.json, לא לערוך ידנית', 'status': I['status'], 'source': I['source'], 'frame': F, 'load': load, 'rooms': rooms, 'roomsNote': L['roomsNote'],
       'options': opts, 'jetNote': I['jet']['note'], 'equipment': EQ, 'units': [{**{k: u[k] for k in ('id', 'name', 'zone', 'floor', 'eq', 'point')}, 'blow': [r3(DIR[u['blow']][0] * F['v'][k] + DIR[u['blow']][1] * F['u'][k]) for k in (0, 1)], 'at': out3((*u['at'], u['z'])), 'pipe_m': r3(next(p['len'] for p in I['pipes'] if p['unit'] == u['id']))} for u in I['units']],
       'items': items, 'notIncluded': I['notIncluded'], 'checks': checks, 'failed': sum(not c['ok'] for c in checks)}
out = os.path.join(ROOT, 'data/hvac/hvac.json'); txt = json.dumps(doc, ensure_ascii=False, indent=1) + '\n'
if '--check' in sys.argv:
    if open(out, encoding='utf-8').read() != txt: sys.exit('data/hvac/hvac.json is not up to date: python3 tools/hvac/propose_hvac.py')
else: open(out, 'w', encoding='utf-8').write(txt)
print(f"hvac: {len(items)} items, {len(checks)} checks, {doc['failed']} failed")
for c in checks:
    if not c['ok']: print('  FAILED', c['ref'], c['text'])
if '-v' in sys.argv: print(json.dumps(load, ensure_ascii=False, indent=1)); print(json.dumps(opts, ensure_ascii=False, indent=1)); print(rooms); print(doc['units'])
if doc['failed']: sys.exit(1)
# the calculation of every space stands on this proposal (calc_hvac.py): kept up to date with it
if '--check' in sys.argv:
    import subprocess; sys.exit(subprocess.call([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'calc_hvac.py'), '--check']))
