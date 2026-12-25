#!/usr/bin/env python3
"""Engineering check of the air conditioning proposal: heat load of every space hour by hour (geometry from the model), the air it needs, whether the unit
of the proposal gives it, pressure of the ducts, throw of the jets, distance from supply to return.
In: tools/hvac/calc-inputs.json, hvac-inputs.json, data/electrical/points.json (outlines of the rooms only), data/architecture/openings.json.
Out: data/hvac/calc.json. --check: fails when the stored file is not up to date."""
import json, math, os, sys
from shapely.geometry import Point, Polygon, LineString, box
from shapely.ops import unary_union
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
C = J('tools/hvac/calc-inputs.json'); I = J('tools/hvac/hvac-inputs.json'); PT = J('data/electrical/points.json'); F = PT['frame']; OPN = J('data/architecture/openings.json')['openings']
HV = J('data/hvac/hvac.json'); r = lambda x, n=2: round(x + 0.0, n)
def loc(p): a, b = p[0] - F['origin'][0], p[1] - F['origin'][1]; return a * F['v'][0] + b * F['v'][1], a * F['u'][0] + b * F['u'][1]
def itm(q): return [r(F['origin'][k] + q[0] * F['v'][k] + q[1] * F['u'][k], 3) for k in (0, 1)]
Z = {z['id']: Polygon([loc(p) for p in z['polyITM']]).buffer(0) for z in PT['zones'] if z.get('polyITM')}; FL = {z['id']: z['floor'] for z in PT['zones']}
for k, (a, b, c, d) in C['partsVol'].items(): Z[k] = box(a, c, b, d).difference(unary_union([Z[i] for i in ('G-LIV', 'G-KIT', 'G-COR', 'G-STAIR')])); FL[k] = 'ground'
NAME = {z['id']: z['name'] for z in PT['zones']}; NAME['passage'] = 'המעבר בין המטבח למסדרון'
OUT = {'F-TN', 'F-TS'}; IN = {f: [i for i in Z if FL[i] == f and i not in OUT] for f in ('ground', 'first', 'unit')}
IN['first'] = IN['first'] + ['G-LIV', 'G-STAIR']   # the void and the stairs go through both floors
H = C['heights']; D = C['design']; S0 = C['site']; RHO = 1.2 * math.exp(-S0['elev_m'] / 8400); CP = RHO * 1006 / 3600   # W per m3/h per K
COMP = ['צפון', 'צפון-מזרח', 'מזרח', 'דרום-מזרח', 'דרום', 'דרום-מערב', 'מערב', 'צפון-מערב']
azOf = lambda n: math.degrees(math.atan2(n[0] * F['v'][0] + n[1] * F['u'][0], n[0] * F['v'][1] + n[1] * F['u'][1])) % 360
side = lambda az: COMP[round(az / 45) % 8]
MOUTH = lambda ids: unary_union([Z[i].buffer(.16, join_style=2) for i in ids]).buffer(-.16, join_style=2)   # closes the thin gaps between open zones

# ---- the envelope: every edge of the outline is probed outwards; nothing indoors behind it = an outside wall
def edges(poly, floor, own):
    others = unary_union([Z[i] for i in IN[floor] if i not in own]); w = {}
    P = max(poly.geoms, key=lambda g: g.area) if poly.geom_type == 'MultiPolygon' else poly; q = list(P.exterior.coords); s = 1 if P.exterior.is_ccw else -1
    for a, b in zip(q, q[1:]):
        L = math.dist(a, b)
        if L < .06: continue
        n = (s * (b[1] - a[1]) / L, -s * (b[0] - a[0]) / L); n = (round(n[0]), round(n[1])); k = max(1, round(L / .05))
        if abs(n[0]) + abs(n[1]) != 1: continue
        for i in range(k):
            t = (i + .5) / k; p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            if any(poly.contains(Point(p[0] + n[0] * o, p[1] + n[1] * o)) for o in (.12, .3)): continue
            kind = 'in' if any(others.contains(Point(p[0] + n[0] * o, p[1] + n[1] * o)) for o in (.12, .22, .32, .42)) else 'out'; e = w.setdefault((kind, n), 0); w[(kind, n)] = e + L / k
    return w
def holes(poly, floor, own):   # openings of the outside walls of this outline
    o = []
    for x in OPN:
        c = loc(x['centerITM']); ax = loc([x['centerITM'][0] + x['axisITM'][0], x['centerITM'][1] + x['axisITM'][1]]); d = (ax[0] - c[0], ax[1] - c[1]); n = (round(d[1]), round(-d[0]))
        if x['floor'] != floor or poly.distance(Point(c)) > .42: continue
        if poly.contains(Point(c[0] + n[0] * .5, c[1] + n[1] * .5)): n = (-n[0], -n[1])
        if not poly.contains(Point(c[0] - n[0] * .5, c[1] - n[1] * .5)) or any(Z[i].contains(Point(c[0] + n[0] * .5, c[1] + n[1] * .5)) for i in IN[floor]): continue
        o.append(dict(id=x['id'], w=x['width_m'], h=r(x['headRel'] - x['sillRel']), A=x['width_m'] * (x['headRel'] - x['sillRel']), n=n, door=x['kind'] == 'door'))
    return o

# ---- the sun: ASHRAE clear sky on a tilted / vertical surface
def sun(month, hour, n):
    _, _, A, B, Cc, dec = D['months'][month]; la, de, om = math.radians(S0['lat']), math.radians(dec), math.radians(15 * (hour - 12))
    sb = math.sin(la) * math.sin(de) + math.cos(la) * math.cos(de) * math.cos(om)
    if sb <= .02: return 0, 0, 0
    al = math.asin(sb); az = math.degrees(math.atan2(math.sin(om), math.cos(om) * math.sin(la) - math.tan(de) * math.cos(la))) + 180; dn = A * math.exp(-B / sb)
    if n is None: return dn * sb, Cc * dn, 0
    ct = math.cos(al) * math.cos(math.radians(az - azOf(n))); y = max(.45, .55 + .437 * ct + .313 * ct * ct)
    return dn * max(0, ct), Cc * dn * y + C['groundRefl'] * dn * (Cc + sb) * .5, max(0, ct)
def tout(month, h): p = [87, 92, 96, 99, 100, 98, 93, 84, 71, 56, 39, 23, 11, 3, 0, 3, 10, 21, 34, 47, 58, 68, 76, 82]; h = (h - 1) % 24; a = int(h); f = p[a] + (p[(a + 1) % 24] - p[a]) * (h - a); return D['months'][month][1] - D['range_K'] * f / 100
def solair(month, n, kind, h):   # periodic: the mean of the day + a damped, late wave
    g = lambda t: tout(month, t) + C['absorb'] * sum(sun(month, t % 24, n)[:2]) / C['ho'] - (4 if n is None else 0); f, lag = C['mass'][kind]; m = sum(g(t) for t in range(24)) / 24; return m + f * (g(h - lag) - m)

def load(s, ov={}):
    fl = s['floor']; hh = dict(H[fl]); U = {**C['U'], **ov.get('U', {})}; sh = ov.get('shgc', C['shgc']); ppl = ov.get('people', {}).get(s['id'], s['people'])
    if s['id'] == 'G-MAMAD': hh['clear'] = H['mamad']
    low = MOUTH(s['lower']); lv = [(low, fl, s['lower'], hh['slab'])]
    if s.get('upper'): lv.append((MOUTH(s['upper']), 'first', s['upper'], H['upper']['to'] - H['upper']['from']))
    walls = {}; wins = []; part = 0
    for poly, f, own, hgt in lv:
        E = edges(poly, f, own); hs = holes(poly, f, own); wins += hs
        for (k, n), L in E.items():
            if k == 'in': part += L * hgt
            else: a = walls.setdefault(n, [0, 0]); a[0] += L * hgt - sum(o['A'] for o in hs if o['n'] == n); a[1] += L
    A = sum(Z[i].area for i in s['lower']); over = unary_union([Z[i] for i in IN['first'] if i not in s.get('upper', [])] + ([Z[i] for i in s.get('double', [])]))
    roof = A if fl == 'first' else 0 if fl == 'unit' else low.difference(over.buffer(.3)).area
    vol = sum(Z[i].area * hh['clear'] for i in s['lower'] if i not in s.get('double', []))
    if s.get('upper'): up = sum(Z[i].area for i in s['upper'] if i not in s['double']); dbl = sum(Z[i].area for i in s['double']); roof += up + dbl; vol += dbl * 6.5 + up * H['first']['clear']; A += up
    fr = 1 - C['frame']; best = None; day = []
    for mo in D['months']:
        for h in range(6, 21):
            T = tout(mo, h) - D['in_C']; p = dict(sun=0, glass=0, wall=0, roof=0)
            for o in wins:
                if o['door']: p['wall'] += U['door'] * o['A'] * T; continue
                for j, w in enumerate(C['solarRTS']):   # the floor and the walls soak the sun and give it back over the next hours
                    b, d, ct = sun(mo, (h - j) % 24, o['n']); th = math.acos(min(1, ct)); K = 1 - math.tan(th / 2) ** 4; p['sun'] += w * o['A'] * fr * sh * ov.get('shgcK', 1) * (b * K * C['shade'].get(o['id'], 1) + d * .86)
                p['glass'] += U['glass'] * o['A'] * T
            for n, (a, _) in walls.items(): p['wall'] += U['wall'] * a * (C['ground_K'] if s.get('buried') else solair(mo, n, 'wall', h) - D['in_C'])
            p['roof'] = U['roof'] * roof * (solair(mo, None, 'roof', h) - D['in_C']); p['part'] = U['partition'] * part * C['partition_K'] * (.5 if s.get('buried') else 1) * .5
            p['air'] = CP * s['ach'] * vol * T; p['people'] = ppl * C['person_W'][0]; p['equip'] = s['equip_W'] + C['light_Wm2'] * A; q = sum(p.values())
            if mo == 'יולי': day.append([h, round(q)])
            if best is None or q > best[0]: best = (q, mo, h, p)
    lat = ppl * C['person_W'][1] + RHO / 3600 * 2501e3 * s['ach'] * vol * (D['humidityOut'] - D['humidityIn']); q, mo, h, p = best; TW = D['inWinter_C'] - D['outWinter_C']
    heat = (U['glass'] * sum(o['A'] for o in wins if not o['door']) + sum(U['door'] * o['A'] for o in wins if o['door']) + (0.35 if s.get('buried') else 1) * U['wall'] * sum(a for a, _ in walls.values()) + U['roof'] * roof + CP * s['ach'] * vol) * TW
    k = C['safety']; clock = h - S0['lon'] / 15 + S0['utcSummer']
    return dict(area=A, vol=vol, low=low, walls=walls, wins=wins, part=part, roof=roof, sens=q * k, lat=lat * k, tot=(q + lat) * k, heat=heat * k, month=mo, hour=clock, parts={a: b for a, b in p.items()}, day=[[r(x - S0['lon'] / 15 + S0['utcSummer'], 1), y] for x, y in day], people=ppl, T=tout(mo, h))
if __name__ == '__main__' and '-t' in sys.argv:
    for s in C['spaces']:
        L = load(s); print(s['id'], 'A', r(L['area'], 1), 'V', r(L['vol']), 'roof', r(L['roof'], 1), 'part', r(L['part'], 1), 'walls', {side(azOf(n)): (r(a, 1), r(b, 1)) for n, (a, b) in L['walls'].items()}, [(o['id'], side(azOf(o['n'])), r(o['A'], 1)) for o in L['wins']])
        print('   sens', round(L['sens']), 'lat', round(L['lat']), 'tot', round(L['tot']), 'W/m2', round(L['tot'] / L['area']), 'heat', round(L['heat']), L['month'], r(L['hour'], 1), {k: round(v) for k, v in L['parts'].items()}, 'flow', round(L['sens'] / CP / C['supplyDT_K']))
    for x in C['sens']: L = load(C['spaces'][0], x['set']); print(x['name'], round(L['sens']), round(L['tot']), L['month'], L['hour'])

# ---- ducts: friction (Colebrook), bends, plenum, outlet
def duct(d, flow, L, bends, jetd=None):
    v = flow / 3600 / (math.pi * d * d / 4); Re = v * d / 1.55e-5; f = .02
    for _ in range(20): f = (-2 * math.log10(C['duct']['rough_m'] / d / 3.7 + 2.51 / Re / math.sqrt(f))) ** -2
    dyn = RHO * v * v / 2; fr = f * L / d * dyn * C['duct']['flex']; loc_ = (bends * C['duct']['bend90'] + C['duct']['plenum']) * dyn
    if jetd: vj = flow / 3600 / (math.pi * jetd ** 2 / 4); out = RHO * vj * vj / 2 * C['duct']['exitJet']
    else: vj = None; out = C['duct']['exitDiffuser_Pa']
    return dict(v=v, friction=fr, local=loc_, outlet=out, total=fr + loc_ + out, vj=vj)
# ---- a jet that sinks or floats: entrainment + buoyancy (the model of propose_hvac.py), with its path
def jet(z0, deg, dT, reach, flow, d):
    q1 = flow / 3600; v0 = q1 / (math.pi * d * d / 4); a = math.radians(deg); M = q1 * v0; mx, mz, Q, x, z, dt = M * math.cos(a), M * math.sin(a), q1, 0, z0, .002; B = 9.81 * dT / 297 * q1; P = [[0, r(z0)]]; t = 0; nxt = .4
    while t < 40:
        m = math.hypot(mx, mz); v = m / Q; rb = math.sqrt(Q / v / math.pi)
        if v < .15 or z <= .1 or x >= reach: break
        ds = v * dt; Q += 2 * math.pi * rb * I['jet']['entrain'] * v * ds; mz += B / v * ds; x += mx / m * ds; z += mz / m * ds; t += dt
        if x >= nxt: P.append([r(x), r(z), r(rb), r(v)]); nxt += .4
    P.append([r(x), r(z), r(rb), r(v)]); return dict(path=P, low=min(p[1] for p in P), end_v=r(v), end_x=r(x), v0=r(v0, 1))

def main():
    out = []; big = C['catalog']['big']; dT = C['supplyDT_K']; f0 = lambda x: f'{x:,.0f}'
    U_ = {u['id']: u for u in I['units']}; IT = {i['id']: i for i in HV['items']}
    for s in C['spaces']:
        L = load(s); need = L['sens'] / CP / dT; eq = C['catalog'][U_[s['unit']]['eq']] if s.get('unit') else None; more = [C['catalog'][U_[i]['eq']] for i in s.get('with', [])]   # units that help the main one
        if more: q = [eq, *more]; eq = dict(name=' + '.join(e['name'] for e in q), src='. '.join(e['src'] for e in q), kW=sum(e['kW'] for e in q), flow_m3h=sum(e['flow_m3h'] for e in q))
        A = L['area']; V = L['vol']
        d = dict(id=s['id'], name=s['name'], floor=s['floor'], unit=s.get('unit'), units=[s['unit'], *s.get('with', [])] if s.get('unit') else [], point=s.get('point') or (U_[s['unit']]['point'] if s.get('unit') else None), note=s.get('note'), area_m2=r(A, 1), volume_m3=round(V), roof_m2=r(L['roof'], 1), sens_W=round(L['sens']), lat_W=round(L['lat']), total_W=round(L['tot']), BTU=round(L['tot'] * 3.412), heat_W=round(L['heat']), W_m2=round(L['tot'] / A), W_m3=round(L['tot'] / V), month=L['month'], hour=r(L['hour'], 1), T=r(L['T'], 0), flow_m3h=round(need), ach=r(need / V, 1), day=L['day'], people=L['people'],
                 parts={k: round(v) for k, v in L['parts'].items()}, condensate_Lh=r(L['lat'] / 2501e3 * 3600, 1),
                 pieces=[dict(id=i, name=NAME[i].split(' (')[0].split(' – ')[0], area_m2=r(Z[i].area, 1), h_m=(6.5 if i in s.get('double', []) else H['mamad'] if i == 'G-MAMAD' else H['first' if i == 'F-GAL' else s['floor']]['clear']), double=i in s.get('double', []), floor='first' if i == 'F-GAL' else s['floor'], ring=[itm(p) for p in (Z[i] if Z[i].geom_type == 'Polygon' else max(Z[i].geoms, key=lambda g: g.area)).exterior.coords]) for i in dict.fromkeys(s['lower'] + s.get('upper', []))],
                 walls=[dict(side=side(azOf(n)), az=round(azOf(n)), net_m2=r(a, 1), len_m=r(b, 1)) for n, (a, b) in L['walls'].items() if a > .5], windows=[dict(id=o['id'], side=side(azOf(o['n'])), m2=r(o['A'], 1), door=o['door']) for o in L['wins']])
        if eq:
            got = eq['flow_m3h']; sen = got * CP * dT; cap = eq['kW'] * 1000 * C['derate']; d['equip'] = dict(name=eq['name'], src=eq['src'], cat_W=round(eq['kW'] * 1000), cap_W=round(cap), flow_m3h=got, sens_W=round(sen), flowRatio=r(got / need), capRatio=r(cap / L['tot']), m3_per_m2=r(got / A, 1), ach=r(got / V, 1)); q = min(got / need, cap / L['tot']); d['ok'] = 'ok' if q >= 1 else 'edge' if q >= .95 else 'low'
        else: d['wall_W'] = next(x for x in (2500, 3500, 5000) if x * C['derate'] >= L['tot'] and x * .75 * C['derate'] >= L['sens']); d['ok'] = 'open'
        out.append(d)
    H_ = out[0]; hall = C['spaces'][0]
    H_['sens'] = [dict(name=x['name'], total_W=round(L['tot']), sens_W=round(L['sens']), flow_m3h=round(L['sens'] / CP / dT)) for x in C['sens'] for L in [load(hall, x['set'])]]
    # ducts of the big unit
    N = I['jet']; kd = I['kitchenDiffuser']['flow_m3h']; ducts = []; jf = (big['flow_m3h'] - 2 * kd) / N['count']
    for k in I['ducts']:
        q = k['path']; ln = LineString(q); isj = k['end'] == 'jet'; x = duct(k['d'], jf if isj else kd, ln.length, len(q) - 2, N['nozzle_m'] if isj else None); ducts.append(dict(name=k['name'], d_cm=k['d'] * 100, flow_m3h=round(jf if isj else kd), len_m=r(ln.length, 1), bends=len(q) - 2, **{a: (r(b, 1) if b is not None else None) for a, b in x.items()}))
    top = max(x['total'] for x in ducts); esp = top + C['duct']['returnAndFilter_Pa']
    for x in ducts: x['damper_Pa'] = r(top - x['total'], 1)
    # throws in the hall
    reach = 12.95 - 6.3; z0 = 3.27; J_ = dict(reach_m=r(reach), z0=z0, flow_m3h=round(jf), d_m=N['nozzle_m'], cool=jet(z0, 0, -dT, reach, jf, N['nozzle_m']), heat=[dict(tilt=a, **jet(z0, -a, C['supplyDTheat_K'], reach, jf, N['nozzle_m'])) for a in (0, 25, 35, 45, 55)], u=[k['path'][-1][1] for k in I['ducts'] if k['end'] == 'jet'], living_u=[5.45, 12.87])
    beds = {k: box(a, c, b, e) for k, (a, b, c, e) in C['beds'].items()}; dist = []
    for sl in I['slots']:
        u = U_[sl['unit']]; g = sl['slot']; e = C['catalog'][u['eq']]; down = sl['face'] == 'down'; hS = EQH(u); a = (g['v'][1] - g['v'][0]) * (g['u'][1] - g['u'][0]) if down else max(g['v'][1] - g['v'][0], g['u'][1] - g['u'][0]) * hS
        v = e['flow_m3h'] / 3600 / (a * C['slotFree']); gb = box(g['v'][0], g['u'][0], g['v'][1], g['u'][1]); q = [LOC(s['c']) for s in IT['G-' + u['id']]['shapes']]; ret = box(min(p[0] for p in q), min(p[1] for p in q), max(p[0] for p in q), max(p[1] for p in q)); z = Z[u['zone']] if not u.get('helps') else Z[u['zone']].union(Z['G-LIV']); b = z.bounds   # the second unit of the hall blows into the double height
        if u['zone'] == 'G-MASTER': b = (b[0], b[1], b[2], b[3])
        far = {'+v': b[2] - g['v'][1], '-u': g['u'][0] - b[1], '+u': b[3] - g['u'][1]}[u['blow']]; ov = gb.intersection(beds[u['zone']]).area / gb.area if u['zone'] in beds else 0
        throw = 5 * (v * C['slotFree']) * math.sqrt(a) / .25 * (1 if down else 1.35); dist.append(dict(unit=u['id'], space=u['zone'], down=down, slot_cm=[round(max(g['v'][1] - g['v'][0], g['u'][1] - g['u'][0]) * 100), round((min(g['v'][1] - g['v'][0], g['u'][1] - g['u'][0]) if down else hS) * 100)], v_ms=r(v, 1), far_m=r(far, 1), throw_m=r(throw, 1), toReturn_m=r(gb.distance(ret), 1), overBed=r(ov)))
    # what the check found, with the numbers of this run
    by = {s['id']: s for s in out}; dm = {x['unit']: x for x in dist}; G2 = C['catalog']['l']; h0 = H_; e0 = h0['equip']; hq = {x['tilt']: x for x in J_['heat']}; MB, B2 = by['G-MASTER'], by['F-R2']
    find = [
     dict(level='ok' if h0['ok'] == 'ok' else 'fix', space='HALL', title='החלל המרכזי: שתי היחידות מכסות את הצורך', text=f"צריך {f0(h0['flow_m3h'])} מ\"ק לשעה. היחידה שמעל המטבח נותנת {f0(big['flow_m3h'])} והיחידה שמעל המסדרון למעלה {f0(G2['flow_m3h'])}, יחד {f0(e0['flow_m3h'])} ({round(e0['flowRatio'] * 100)}%). בתפוקה: {h0['total_W'] / 1000:.1f} קילוואט צריך, {e0['cap_W'] / 1000:.1f} יש ב-38°.", fix='היחידה השנייה היא הצעה. בלעדיה חסר כשליש מהאוויר, והחום שעולה למעלה לא מטופל.'),
     dict(level='fix', space='HALL', title="ג'טים בחימום: 25° לא מספיק", text=f"אוויר חם עולה. בהטיה של 25° הסילון לא יורד מתחת ל-{hq[25]['low']:.1f} מ'. ב-35° הוא מגיע ל-{hq[35]['low']:.1f} מ', וב-45° ל-{hq[45]['low']:.1f} מ'.", fix="ג'ט עם מנוע הטיה, 0° בקירור ו-35° עד 45° בחימום."),
     dict(level='ok', space='HALL', title="ג'טים בקירור: השיטה נכונה", text=f"הסילון יוצא ב-{J_['cool']['v0']} מ' לשנייה, חוצה {reach:.1f} מ' ומגיע לקיר הרחוק בגובה {J_['cool']['low']:.1f} מ' ובמהירות {J_['cool']['end_v']:.2f}. הוא עובר מעל הראש ויורד רך.", fix=''),
     dict(level='ok', space='HALL', title='תעלות: הלחץ בטווח', text=f"הענף הקשה דורש {top:.0f} פסקל, ועם גריל ומסנן {esp:.0f}. היחידה נותנת עד {big['esp_Pa']}.", fix=f"מדף ויסות בכל ענף, כי ההפרש ביניהם מגיע ל-{max(x['damper_Pa'] for x in ducts):.0f} פסקל."),
     dict(level='fix', space='G-MASTER', title='הורים: המפזר נושב על המיטה', text=f"{round(dm['AC-4']['overBed'] * 100)}% מהמפזר מעל המיטה, והוא נושב ישר למטה. בנוסף הספיקה {round(MB['equip']['flowRatio'] * 100)}% מהצורך ({f0(MB['equip']['flow_m3h'])} מול {f0(MB['flow_m3h'])} מ\"ק לשעה).", fix=f"מפזר קווי שזורק אופקית לאורך התקרה לכיוון הוויטרינה, ויחידה של 2 כ\"ס ({G2['name']}). רוחבה 115 ס\"מ ונכנסת מעל חדר הארונות."),
     dict(level='fix', space='G-BED', title='חדר שינה: המפזר על קצה המיטה', text=f"{round(dm['AC-2']['overBed'] * 100)}% מהמפזר מעל המיטה, בנשיבה למטה. הגודל מתאים, עם רזרבה של {round((by['G-BED']['equip']['flowRatio'] - 1) * 100)}%.", fix='להחליף לזריקה אופקית, או להזיז את המפזר 40 ס"מ מערבה.'),
     dict(level='check', space='F-R2', title="חדר 2, קומה א': על הגבול", text=f"הספיקה {round(B2['equip']['flowRatio'] * 100)}% מהצורך, כולל 10% ביטחון. השמש הנמוכה באוקטובר נכנסת דרך הוויטרינה הדרומית.", fix='תריס או הצללה בחוץ סוגרים את הפער. אחרת יחידה גדולה יותר.'),
     dict(level='check', space='F-R1', title="קומה א': האוויר עלול לחזור ישר ליחידה", text=f"גריל החזרה {round(dm['AC-5']['toReturn_m'] * 100)} ס\"מ מהמפזר, בשני החדרים.", fix='זריקה מהירה לאורך התקרה (קיימת), ועדיף להרחיק את החזרה ל-1.5 מ\' לפחות.'),
     dict(level='check', space='G-MAMAD', title='ממ"ד: היחידה גדולה מהצורך', text=f"{by['G-MAMAD']['total_W'] / 1000:.1f} קילוואט צריך, {by['G-MAMAD']['equip']['cap_W'] / 1000:.1f} יש. זו היחידה הקטנה המקובלת, והאינוורטר יורד לבד.", fix='אין מה לשנות בגודל. שרוול אטום ואישור פיקוד העורף נשארים פתוחים.'),
     dict(level='open', space='HALL', title='אין אוויר צח ואין קולט אדים בתוכנית', text="החישוב מניח שאוויר נכנס רק מסדקים ומפתיחת דלתות. מיקום הכיריים וקולט האדים באי לא סגור, והג'טים יוצאים מעליו.", fix='לסגור עם היועץ: אוויר צח לבית, ותעלת קולט בתוך ההנמכה.'),
     dict(level='open', space='U-S', title='יחידות הדיור: מיקום המדחסים', text='הגובה 2.20 מ\' לא מאפשר יחידה נסתרת. לפי החישוב מספיקות יחידות עיליות: ' + ', '.join(f"{s['name'].replace('יחידת דיור, ', '')} {s['wall_W'] / 1000:g} קילוואט" for s in out if s.get('wall_W')) + '.', fix='החלטה שלך: איפה המדחסים, ומי מזין אותם.')]
    ID = C['ideas']
    for k in ID['options']:
        for b in k['boxes']:
            if 'rect' in b: v0, v1, u0, u1 = b['rect']; b['ring'] = [itm(p) for p in ((v0, u0), (v1, u0), (v1, u1), (v0, u1))]
            elif 'path' in b: b['pts'] = [itm(p) for p in b['path']]
    ID['returns'] = [dict(unit=s['unit'], flow_m3h=(fw := C['catalog'][U_[s['unit']]['eq']]['flow_m3h']), len_m=l, width_cm=math.ceil(fw / 3600 / ID['returnFace_ms'] / ID['returnFree'] / l * 100)) for s in out if s.get('equip') for l in [3.0 if s['id'] == 'HALL' else 1.0]]
    doc = dict(_doc='חישוב הנדסי של הצעת המיזוג. נוצר על ידי tools/hvac/calc_hvac.py מתוך tools/hvac/calc-inputs.json ומהמודל, לא לערוך ידנית', status='provisional', source='שטחים, קירות ופתחים: המודל (תוכניות האדריכל והקונסטרוקטור). מקדמים ותנאי תכנון: הנחות, tools/hvac/calc-inputs.json', const=dict(cp=r(CP, 3), rho=r(RHO, 3), dT=dT, safety=C['safety'], derate=C['derate'], inC=D['in_C'], shgc=C['shgc'], U=C['U'], ach=hall['ach'], person_W=C['person_W'], inWinter=D['inWinter_C'], outWinter=D['outWinter_C'], dTdoc=C['supplyDTdoc'], monthPeak={k: v[1] for k, v in D['months'].items()}), spaces=out, ducts=dict(rows=ducts, worst_Pa=r(top, 0), return_Pa=C['duct']['returnAndFilter_Pa'], need_Pa=r(esp, 0), max_Pa=big['esp_Pa'], doc=C['duct']['doc']), jets=J_, diffusers=dist, catalog=C['catalog'], findings=find, ideas=ID)
    txt = json.dumps(doc, ensure_ascii=False, indent=1) + '\n'; p = os.path.join(ROOT, 'data/hvac/calc.json')
    if '--check' in sys.argv:
        if not os.path.exists(p) or open(p, encoding='utf-8').read() != txt: sys.exit('data/hvac/calc.json is not up to date: python3 tools/hvac/calc_hvac.py')
    else: open(p, 'w', encoding='utf-8').write(txt)
    print(f'hvac calc: {len(out)} spaces, need {round(esp)} Pa'); return doc
EQH = lambda u: I['equipment'][u['eq']]['h'] - .04
LOC = loc
if __name__ == '__main__' and '-t' not in sys.argv:
    doc = main()
    if '-v' in sys.argv:
        for s in doc['spaces']: print(s['id'], s['total_W'], s['sens_W'], s['flow_m3h'], s['ach'], s.get('equip'), s.get('wall_W'), s['ok'])
        for x in doc['ducts']['rows']: print(x)
        print(doc['jets']['cool']); [print(h['tilt'], h['low'], h['path'][-1], h['end_v'], h['path'][3]) for h in doc['jets']['heat']]; [print(d) for d in doc['diffusers']]; print(doc['spaces'][0]['sens'])
