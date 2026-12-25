#!/usr/bin/env python3
"""ח1ב – לוח לכל יחידת דיור במרתף, מוזן ישירות מהפילר ולא מהלוח של הבית (אביחי 24.12.2026: "כדי שאם החשמל של כל הבית קופץ, הם לא נדפקים").
התוואי: ארון החשמל בפילר -> תא המשיכה -> תעלה ברצועה המערבית -> לאורך קיר המרתף, בתוך היציקה -> גב הלוח.
קלט: tools/electrical/units-inputs.json + data/ (גיאומטריה) + data/electrical/supply.json (הלוח הראשי).
פלט: data/electrical/units.json.  הרצה: python3 tools/electrical/propose_units.py"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propose_supply as PS   # the way out of the pillar and the obstacles (imported: it writes nothing)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
L = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
I = L('tools/electrical/units-inputs.json'); H0 = L('data/site/origin.json')['H0']
fg = L('data/structure/floor-ground.json'); fr = L('data/structure/framing.json'); bs = L('data/structure/basement.json')
op = {o['id']: o for o in L('data/architecture/openings.json')['openings']}
fx = L('tools/plumbing/proposal-inputs.json')['unitFixtures']; sup = L('data/electrical/supply.json')
r3 = lambda v: round(v, 3)
def inside(p, ring):
    c = False
    for i in range(len(ring)):
        a, b = ring[i], ring[(i+1) % len(ring)]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]): c = not c
    return c
edges = lambda r: [(r[i], r[(i+1) % len(r)]) for i in range(len(r))]
def seg_pt(a, b, p):
    d = (b[0]-a[0], b[1]-a[1]); l2 = d[0]**2+d[1]**2
    t = max(0, min(1, ((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1])/l2)) if l2 else 0
    return math.hypot(p[0]-a[0]-t*d[0], p[1]-a[1]-t*d[1])
def seg_x(a, b, c, d):
    r = (b[0]-a[0], b[1]-a[1]); s = (d[0]-c[0], d[1]-c[1]); den = r[0]*s[1]-r[1]*s[0]
    if abs(den) < 1e-12: return False
    t = ((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/den; u = ((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/den
    return 0 < t < 1 and 0 < u < 1
def offset_ring(ring, d):   # outward offset of a polygon by d (miter, convex-ish rings) – used for obstacle buffers
    n = len(ring); area = sum(ring[i][0]*ring[(i+1) % n][1]-ring[(i+1) % n][0]*ring[i][1] for i in range(n))/2
    sgn = 1 if area > 0 else -1; out = []
    for i in range(n):
        p0, p1, p2 = ring[i-1], ring[i], ring[(i+1) % n]
        def nrm(a, b):
            dx, dy = b[0]-a[0], b[1]-a[1]; l = math.hypot(dx, dy) or 1; return (sgn*dy/l, -sgn*dx/l)
        n1, n2 = nrm(p0, p1), nrm(p1, p2); m = (n1[0]+n2[0], n1[1]+n2[1]); ml = math.hypot(*m) or 1
        cos = max(0.3, (n1[0]*n2[0]+n1[1]*n2[1]+1)/2)**0.5
        out.append((p1[0]+m[0]/ml*d/cos, p1[1]+m[1]/ml*d/cos))
    return out

floorU = H0-2.60; soffit = H0+next(q for q in fg['slab'] if q['id'] == 'GS1')['bottomRel']
SF = sup['feeder']['pts3d']; PIT = sup['pullPit']['centreITM']   # the approved route of the house feeder (10.11.2026), not searched again
W = I['way']; O_, U_, V_ = (179590, 576235), (0.374379, 0.927276), (0.927276, -0.374379)   # the house axes, as in points.json
loc = lambda p: ((p[0]-O_[0])*V_[0]+(p[1]-O_[1])*V_[1], (p[0]-O_[0])*U_[0]+(p[1]-O_[1])*U_[1])
itm = lambda v, u: (O_[0]+v*V_[0]+u*U_[0], O_[1]+v*V_[1]+u*U_[1])

P = I['panel']
units = []; checks = []
def chk(kind, ref, v, need, note=''): checks.append({'kind': kind, 'ref': ref, 'clear_m': r3(v), 'required_m': need, 'ok': v >= need-1e-6, 'note': note})
for k, U in enumerate(I['units']):
    o = op[U['door']]; c = o['centerITM']; ax = o['axisITM']
    cen = (sum(p[1] for p in fx[U['id']])/len(fx[U['id']]), sum(p[2] for p in fx[U['id']])/len(fx[U['id']]))
    nrm = (-ax[1], ax[0])
    if (cen[0]-c[0])*nrm[0]+(cen[1]-c[1])*nrm[1] < 0: nrm = (-nrm[0], -nrm[1])
    # wall inner face: walk from the opening centre towards the unit until leaving the basement wall footprint
    walls = [w['footprintITM'] for w in fr['basementWalls']]
    holes = [w.get('holesITM') or [] for w in fr['basementWalls']]
    def in_wall(q): return any(inside(q, w) and not any(inside(q, h) for h in hs) for w, hs in zip(walls, holes))
    wallEdges = [e for w, hs in zip(walls, holes) for r in [w]+hs for e in edges(r)]
    # candidate spots: on the inner faces of the basement walls (the room outline = the holes of the wall footprint), near the door,
    # the whole panel width on one straight face, clear of every opening, on this unit's side
    other = [u_ for u_ in I['units'] if u_['id'] != U['id']][0]
    cenO = (sum(p[1] for p in fx[other['id']])/len(fx[other['id']]), sum(p[2] for p in fx[other['id']])/len(fx[other['id']]))
    unitOps = [x for x in op.values() if x['floor'] == 'unit']
    faces = [e for hs in holes for h in hs for e in edges(h)]
    best = None; hw = P['width_m']/2
    for f0, f1 in faces:
        Lf = math.dist(f0, f1)
        if Lf < P['width_m']+0.1: continue
        fu_ = ((f1[0]-f0[0])/Lf, (f1[1]-f0[1])/Lf); fn = (-fu_[1], fu_[0])
        mid_ = ((f0[0]+f1[0])/2+fn[0]*0.05, (f0[1]+f1[1])/2+fn[1]*0.05)
        if in_wall(mid_): fn = (-fn[0], -fn[1])        # normal into the room
        k_ = 0.05+hw
        while k_ <= Lf-0.05-hw:
            pc_ = (f0[0]+fu_[0]*k_, f0[1]+fu_[1]*k_)
            dd = math.dist(pc_, c)
            if 0.5 <= dd <= 2.2:
                clear = min((abs((x['centerITM'][0]-pc_[0])*fu_[0]+(x['centerITM'][1]-pc_[1])*fu_[1])-x['width_m']/2-hw
                             for x in unitOps if seg_pt(f0, f1, x['centerITM']) < 0.45), default=9)
                room = (pc_[0]+fn[0]*0.3, pc_[1]+fn[1]*0.3)
                vis = lambda q: not any(seg_x(room, q, a_, b_) for a_, b_ in wallEdges)
                dm = min((math.dist(room, (f_[1], f_[2])) for f_ in fx[U['id']] if vis((f_[1], f_[2]))), default=99)
                do = min((math.dist(room, (f_[1], f_[2])) for f_ in fx[other['id']] if vis((f_[1], f_[2]))), default=99)
                mine = dm < 99 and dm < do          # the room of this unit's fixtures (seen without crossing a concrete wall)
                indoor = (room[0]-c[0])*nrm[0]+(room[1]-c[1])*nrm[1] > 0.2          # behind the door, not on the open stairs outside it
                if clear >= P['gapFromOpening_m'] and indoor and mine and inside(room, bs['outlineITM']) and not in_wall(room):
                    sc = dd
                    if not best or sc < best[0]: best = (sc, pc_, fu_, fn, clear)
            k_ += 0.05
    if not best: raise SystemExit(f"no wall spot for {U['panelId']}")
    _, pc, ax, nrm, clearOp = best
    sgn = 1; t = 0; okWall = okRoom = True
    chk('opening', f"{U['panelId']} – מרחק מפתח קרוב", clearOp, P['gapFromOpening_m'], f"מרחק הלוח מפתח {U['door']}: {math.dist(pc, c):.2f} מ' (מרכז למרכז)")
    chk('panelWall', f"{U['panelId']} – על קיר המרתף לכל רוחבו", 1 if okWall else -1, 0, 'הלוח כולו על קיר (לא חורג מפינה או מפתח)')
    chk('panelRoom', f"{U['panelId']} – בתוך היחידה", 1 if okRoom else -1, 0, 'צד הלוח הרחוק בתוך המרתף')
    # ---- the feeder: pillar -> pit -> trench along the west side -> inside the cast basement wall -> the back of the panel
    F = I['feeder']; r = F['conduitD_mm']/2000; off = W['pitchInTrench_m']*(k+W['besideMain']); zc = H0+W['centreRel']; zw = H0+W['inWallRel']-(1-k)*W['pitchInWall_m']   # the outer one goes in above the inner one
   
    pv, pu = loc(pc); uw = W['wallAxis_u']; vs = W['strip_v']-off
    q = PS.laneTop(2+k)+[(vs, PS.laneU[2+k], zc), (vs, uw, zc), (vs, uw, zw), (W['wallOuter_v'], uw, zw)]   # straight to the pit, one turn north, straight along the strip, up and into the wall
    inWall = [(W['wallOuter_v'], uw, zw)]
    if abs(pu-uw) < 0.3: inWall += [(pv, uw, zw), (pv, pu, zw)]          # the panel is on this wall
    else: inWall += [(W['crossWallAxis_v'], uw, zw), (W['crossWallAxis_v'], pu, zw), (pv, pu, zw)]
    d3 = lambda t: sum(math.dist(t[i], t[i+1]) for i in range(len(t)-1)); to3 = lambda t: [[*(r3(x) for x in itm(a_, b_)), r3(z_)] for a_, b_, z_ in t]
    plan = [itm(a_, b_) for a_, b_, z_ in q[2:5]]; top_ = zc+r
    for kind, ref, val, need in PS.path_checks(plan):
        if kind == 'basement' or (kind in ('pile', 'chamber') and val > 1.0): continue
        chk('unitFeeder', f"FD-{U['id'].upper()} – {ref}", val+PS.halfB-r, need, 'מרחק אופקי')
    segs = [(plan[i], plan[i+1]) for i in range(len(plan)-1)]
    for g in PS.beams:
        ax_ = g['axisITM']
        if any(PS.seg_x(s_[0], s_[1], ax_[i], ax_[i+1]) for s_ in segs for i in range(len(ax_)-1)): chk('unitFeeder', f"FD-{U['id'].upper()} – {g['id']}", H0+g['bottomRel']-top_, 0.1, 'מתחת לתחתית הקורה')
    for f_ in PS.perim['footings']:
        if any(PS.seg_x(s_[0], s_[1], a_, b_) for s_ in segs for a_, b_ in edges(f_['ringITM'])) or any(inside(p_, f_['ringITM']) for p_ in plan): chk('unitFeeder', f"FD-{U['id'].upper()} – {f_['id']}", H0+f_['bottomRel']-top_, 0.1, 'מתחת לתחתית יסוד החומה')
    for r_ in PS.net['runs']:
        if r_.get('ILup') is None or r_['floor'] not in ('site', 'ground', 'unit'): continue
        pp = r_['pts']; tot_ = sum(math.dist(pp[i], pp[i+1]) for i in range(len(pp)-1)); run_ = 0
        for i in range(len(pp)-1):
            for s_ in segs:
                x_ = PS.seg_x(pp[i], pp[i+1], s_[0], s_[1])
                if x_:
                    il = r_['ILup']+(r_['ILdown']-r_['ILup'])*(run_+x_[0]*math.dist(pp[i], pp[i+1]))/tot_
                    gap = max(il-top_, zc-r-(il+r_['D_mm']/1000)); chk('unitFeeder', f"FD-{U['id'].upper()} – צינור {r_['id']}", gap, 0.1, f"ø{r_['D_mm']}, תחתית {il:.2f}. הקו עובר {'מתחת' if il > top_ else 'מעל'}")
            run_ += math.dist(pp[i], pp[i+1])
    for w_ in fr['basementWalls']: pass
    mids = [((a_[0]+b_[0])/2, (a_[1]+b_[1])/2) for a_, b_ in zip(inWall, inWall[1:])]
    chk('unitFeeder', f"FD-{U['id'].upper()} – בתוך קיר המרתף", 1 if all(in_wall(itm(*m_)) for m_ in mids[:-1]) else -1, 0, 'הקטע הזה מונח בזיון הקיר לפני היציקה')
    top = floorU+P['bottomAboveFloor_m']+P['height_m']; tot = d3(q)+d3(inWall)
    chk('unitFeeder', f"FD-{U['id'].upper()} – יציאה בגב הלוח", min(zw-r-(top-P['height_m']), top-zw-r), 0.02, 'הצינור יוצא מהקיר מאחורי הלוח, ולא רואים אותו')
    units.append({'id': U['id'], 'name': U['name'], 'door': U['door'], 'doorKind': o['kind'], 'doorName': o['name'], 'doorSill_rel': o['sillRel'], 'warning': U.get('warning'),
      'panel': {'id': U['panelId'], 'name': f"לוח {U['name']}", 'centreITM': [r3(pc[0]), r3(pc[1])], 'faceITM': [r3(pc[0]), r3(pc[1])], 'alongITM': [r3(ax[0]), r3(ax[1])], 'normalITM': [r3(nrm[0]), r3(nrm[1])],
                'width_m': P['width_m'], 'height_m': P['height_m'], 'depth_m': P['depth_m'], 'bottomAbs': r3(floorU+P['bottomAboveFloor_m']), 'topAbs': r3(top), 'modules': P['modules'],
                'fromDoor_m': r3(math.dist(pc, c)), 'status': 'provisional', 'note': P['note'], 'source': f"בתוך היחידה, ליד פתח {U['door']} (data/architecture/openings.json); מידות: הנחת תכנון"},
      'feeder': {'id': f"FD-{U['id'].upper()}", 'from': 'PIL', 'to': U['panelId'], 'protection': F['protection'], 'cable': F['cable'], 'conduit': F['conduit'], 'conduitD_mm': F['conduitD_mm'],
                 'ground3d': to3(q), 'wall3d': to3(inWall), 'wallLength_m': r3(d3(inWall)), 'length_m': r3(tot), 'cableLength_m': r3(tot+2.0), 'status': 'provisional', 'source': 'tools/electrical/propose_units.py'},
      'meter': {'id': U['meterId'], 'type': I['subMeter']['type'], 'where': I['subMeter']['where'], 'modules': I['subMeter']['modules']}})
for kind, ref, val, need in PS.path_checks(PS.path2):   # the pair of the house (its middle line) against the plans as they are now
    if kind not in ('pile', 'chamber') or val < 1.0: chk('mainFeeder', f'קו הבית – {ref}', val, need, 'התוואי מול הנתונים של היום')
half = W['pitchInTrench_m']*len(units)/2+0.1; vm = W['strip_v']-W['pitchInTrench_m']*(W['besideMain']+0.5); pu_ = loc(PIT)[1]
import numpy as np
def dense(t): return np.array([[a[i]+(b[i]-a[i])*j/m for i in range(3)] for a, b in zip(t, t[1:]) for m in [max(1, int(math.dist(a, b)/0.02))] for j in range(m+1)])
ALL = [('הבית', 0.075, sup['feeder']['lanes3d'][0]), ('שמור', 0.075, sup['feeder']['lanes3d'][1])]+[(u['name'], u['feeder']['conduitD_mm']/1000, u['feeder']['ground3d']+u['feeder']['wall3d'][1:]) for u in units]
for i, (n1, d1, p1) in enumerate(ALL):   # no conduit on another, all the way (Avihai 25.12.2026)
    for n2, d2, p2 in ALL[i+1:]:
        a_, b_ = dense(p1), dense(p2); m_ = min(float(np.sqrt(((b_-x)**2).sum(1)).min()) for x in a_)-d1/2-d2/2; chk('lanes', f'רווח בין הצינורות: {n1} / {n2}', m_, PS.LN['minGap_m'], 'לכל האורך, גם בכיפופים')
trench = [{'from': [r3(x) for x in itm(vm, pu_)], 'to': [r3(x) for x in itm(vm, W['wallAxis_u'])]}, {'from': [r3(x) for x in itm(vm, W['wallAxis_u'])], 'to': [r3(x) for x in itm(W['wallOuter_v']-W['riserOffset_m'], W['wallAxis_u'])]}]
gs5 = next(q for q in fg['slab'] if q['id'] == 'GS5')
trench = {'segments': trench, 'width_m': r3(2*half), 'bottomAbs': r3(H0+W['centreRel']-0.12), 'topAbs': r3(H0+gs5['bottomRel']-0.30), 'note': W['note']}
out = {'_doc': 'ח1ב – לוחות יחידות הדיור במרתף. נוצר ע"י tools/electrical/propose_units.py – לא לערוך ידנית. הצעת תכנון (provisional).',
       'status': 'proposal', 'source': 'tools/electrical/propose_units.py + tools/electrical/units-inputs.json', 'decision': I['decision'],
       'units': units, 'trench': trench, 'sleeve': I['sleeve'], 'subMeter': I['subMeter'], 'steps': I['steps'],
       'levels': {'unitFloorAbs': r3(floorU), 'source': 'רצפת המרתף ‎-2.60'},
       'checks': checks, 'summary': {'checks': len(checks), 'failed': sum(1 for c in checks if not c['ok'])}}
json.dump(out, open(os.path.join(ROOT, 'data/electrical/units.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(out['summary'])
for u in units: print(u['panel']['id'], [r3(x) for x in loc(u['panel']['centreITM'])], u['panel']['fromDoor_m'], 'wall', u['feeder']['wallLength_m'], 'total', u['feeder']['length_m'])
for c in checks:
    if not c['ok'] or c['clear_m'] < 0.5: print('  ', 'OK' if c['ok'] else 'XX', c['ref'], c['clear_m'])
