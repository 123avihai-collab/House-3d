#!/usr/bin/env python3
"""Skeleton of the model against the structural sheets, sheet by sheet (K-11, K-21, K-31, K-41, K-400).

Independent of the extraction: nothing here is used to build the model.
  1. dims    – every dimension string of the DXF (its two witness points, on faces the engineer dimensioned): is there a
               model face at each witness point, and what does the model measure between them.
  2. tags    – section and level of every beam, column and slab tag, on the geometry sheet AND on the rebar sheets
               (K-x1 / K-x2 / K-x3), against the model.
  3. edges   – every face of every model element: is there a drawn line of the sheets under it.
  4. drawn   – every wall / column / slab line of the DXF that no model face lies on.
Output: docs/verification/sheet-check.json (+ printed). Run: python3 tools/sheet_check.py
"""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pymupdf
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, LineString, Point, MultiLineString
from shapely.ops import unary_union
from shapely.strtree import STRtree
import extract_framing as F
import extract_floor as FL
import extract_rebar as RB

ROOT = F.ROOT
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
r1 = lambda v: round(float(v), 1)
FACE = 1.0      # cm – a face within this distance of a witness point / drawn line is "on" it
FR, FG, FF, FT = (J(f'data/structure/{n}.json') for n in ('framing', 'floor-ground', 'floor-first', 'floor-roof'))
PM = J('data/structure/perimeter.json')
T21 = FR['placement']['k21dxf']['translation_pt']
TDXF = {'K-11': FR['placement']['k11dxf']['translation_pt'], 'K-21': T21, 'K-31': T21, 'K-41': T21}
DXF = {'K-11': 'k-11', 'K-21': 'k-21', 'K-31': 'k-31', 'K-41': 'k-41'}
G, S = F.G, F.S_CM
th = G['theta_rad']


def itm2sheet(E, N):
    dx, dy = E - G['tx'], N - G['ty']
    return ((dx * math.cos(th) + dy * math.sin(th)) * F.PT, -(-dx * math.sin(th) + dy * math.cos(th)) * F.PT)


def itm2cm(E, N):
    """ITM -> the K-21 DXF frame, cm (all sheets are compared in this one frame)"""
    x, y = itm2sheet(E, N)
    return ((x - T21[0]) / S, -(y - T21[1]) / S)


def pt2cm(x, y, t):
    return ((x + t[0] - T21[0]) / S, -(y + t[1] - T21[1]) / S)


def poly(ring, holes=None):
    return Polygon([itm2cm(*p) for p in ring], [[itm2cm(*p) for p in h] for h in (holes or [])]).buffer(0)


def beam_poly(b):
    a, c = (itm2cm(*p) for p in b['axisITM'])
    return LineString([a, c]).buffer(b['width_m'] * 50, cap_style=2)


def wall_poly(w):
    if w.get('partsITM'): return unary_union([poly(p['ringITM'], p['holesITM']) for p in w['partsITM']])
    return poly(w['footprintITM'], w.get('holesITM'))


def elements(sheet):
    """(kind, id, polygon in cm, record) of the elements the sheet draws"""
    o = []
    walls = lambda D, k='wall': [(k, w['id'] + (f" ({w['tag']})" if w.get('tag') else ''), wall_poly(w), w) for w in D]
    cols = lambda D: [('column', c['id'], poly(c['footprintITM']), c) for c in D]
    beams = lambda D: [('beam', b['id'], beam_poly(b), b) for b in D if b.get('axisITM')]
    slabs = lambda D: [('slab', s['id'], poly(s.get('footprintITM') or s['outlineITM'], s.get('holesITM')), s) for s in D]
    if sheet == 'K-11':
        o += walls(FR['basementWalls']) + slabs(FR['slabs']) + beams([b for b in FR['groundBeams'] if b['sheet'] == 'K-11'])
    if sheet == 'K-21':
        o += walls(FG['walls']) + cols(FG['columns']) + slabs(FG['slab']) + beams([b for b in FR['groundBeams'] if b['sheet'] == 'K-21'])
    if sheet == 'K-31':
        o += walls(FF['walls']) + cols(FF['columns']) + slabs(FG['ceiling']['slab']) + beams(FG['ceiling']['beams'])
    if sheet == 'K-41':
        o += walls(FT['walls']) + slabs(FF['ceiling']['slab']) + beams(FT['ceiling']['beams'])
    return [e for e in o if not e[2].is_empty]


def lines_of(p):
    out = []
    for q in getattr(p, 'geoms', [p]):
        for r in [q.exterior, *q.interiors]:
            c = list(r.simplify(0.3).coords)
            out += [(c[i], c[i + 1]) for i in range(len(c) - 1) if math.dist(c[i], c[i + 1]) > 1]
    return out


BELOW = {'K-11': [], 'K-21': ['K-11'], 'K-31': ['K-21'], 'K-41': ['K-31']}


def site_polys():
    """what K-21 also dimensions: plot walls and footings, pool, gutter, channel, machine room"""
    out = [(w['id'], poly(w['ringITM'], w.get('holesITM'))) for k in ('walls', 'footings') for w in PM[k] if w.get('ringITM')]
    P = J('data/structure/pool.json')
    for k in ('pool', 'gutter', 'channel', 'tank'):
        for f, v in P[k].items():
            if f.endswith('ITM') and v: out += [(f'{k}.{f}', poly(r)) for r in (v if isinstance(v[0][0], list) else [v])]
    return out


def dims(sheet, msp, off, faces):
    """witness points against model faces: square faces by their coordinate, skew faces (plot walls, pool) where the
    dimension line itself crosses them"""
    ax = {0: np.array(sorted({round(l[0][0], 2) for l in faces if abs(l[0][0] - l[1][0]) < 0.5})),
          1: np.array(sorted({round(l[0][1], 2) for l in faces if abs(l[0][1] - l[1][1]) < 0.5}))}
    skew = [l for l in faces if min(abs(l[0][0] - l[1][0]), abs(l[0][1] - l[1][1])) >= 0.5]
    skew_ends = [sorted({round(p[k], 2) for l in skew for p in l}) for k in (0, 1)]      # corners of the skew plot walls are dimensioned too
    rows = []
    for e in msp.query('DIMENSION'):
        a, b, L = e.dxf.get('defpoint2'), e.dxf.get('defpoint3'), e.dxf.get('actual_measurement')
        if a is None or b is None or L is None or L < 1.5: continue      # radius / leader / slope-mark dimensions
        k = 0 if abs(abs(a[0] - b[0]) - L) < 0.6 else 1 if abs(abs(a[1] - b[1]) - L) < 0.6 else None
        text = ''.join(t.plain_text() for t in e.virtual_entities() if t.dxftype() == 'MTEXT').strip()
        if k is None: rows.append({'text': text, 'L_cm': r1(L), 'kind': 'skew'}); continue
        w, m = [], []
        for v in (a, b):
            q, lev = v[k] + off[k], v[1 - k] + off[1 - k]; w.append(q); cand = list(ax[k]) + skew_ends[k]
            for p0, p1 in skew:
                # the witness point sits up to 12 cm off the dimension line (Revit export)
                for lv in (lev, lev + 12, lev - 12):
                    s0, s1 = p0[1 - k] - lv, p1[1 - k] - lv
                    if s0 * s1 < 0: cand.append(p0[k] + (p1[k] - p0[k]) * s0 / (s0 - s1))
            cand = np.array(cand); m.append(float(cand[np.abs(cand - q).argmin()]))
        rows.append({'text': text, 'L_cm': r1(L), 'axis': 'xy'[k], 'at_cm': [r1(w[0]), r1(w[1])], 'line_cm': r1((a[1 - k] + b[1 - k]) / 2 + off[1 - k]),
                     'miss_cm': [r1(m[i] - w[i]) for i in (0, 1)], 'model_cm': r1(abs(m[1] - m[0])), 'dev_cm': r1(abs(m[1] - m[0]) - L)})
    return rows


def sheet_lines(path, t, tol=6):
    p = pymupdf.open(os.path.join(ROOT, path))[0]; out = []
    for d in p.get_drawings():
        for it in d['items']:
            if it[0] == 'l':
                a, b = it[1], it[2]
                if math.dist(a, b) > 1.5: out.append((pt2cm(a.x, a.y, t), pt2cm(b.x, b.y, t)))
            elif it[0] == 're':
                R = it[1]; c = [(R.x0, R.y0), (R.x1, R.y0), (R.x1, R.y1), (R.x0, R.y1)]
                out += [(pt2cm(*c[i], t), pt2cm(*c[(i + 1) % 4], t)) for i in range(4)]
    return out


def coverage(lines, cover, tol=FACE):
    """share of each line that lies (parallel, within tol) on a line of `cover`; returns the uncovered pieces"""
    segs = [LineString(l) for l in cover]; tree = STRtree(segs); res = []
    for l in lines:
        g = LineString(l); ang = math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]); hit = []
        for i in tree.query(g.buffer(tol)):
            c = cover[i]; a2 = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])
            if abs(math.sin(a2 - ang)) < 0.02: hit.append(segs[i].buffer(tol, cap_style=2))
        rest = g.difference(unary_union(hit)) if hit else g
        res.append((l, g.length, rest.length, rest))
    return res


def nearest_offset(l, cover_tree, segs, cover, reach=40):
    """perpendicular distance from the middle of an uncovered piece to the nearest parallel drawn line"""
    m = LineString(l).interpolate(0.5, normalized=True); ang = math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]); best = None
    for i in cover_tree.query(m.buffer(reach)):
        c = cover[i]
        if abs(math.sin(math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]) - ang)) > 0.02: continue
        d = segs[i].distance(m)
        if d <= reach and (best is None or d < best): best = d
    return best


def tag_rows():
    """section + level tags of all twelve sheets"""
    P = RB.J('data/structure/rebar.json')['placement']
    model = {b['id']: b for b in FR['groundBeams'] + FG['ceiling']['beams'] + FT['ceiling']['beams']}
    rows = []
    for rs, cfg in RB.SHEETS.items():
        for sheet, path in ((cfg['geom'], RB.GEOM_PDF[cfg['geom']]), (rs, cfg['pdf']), (rs[:-1] + '3', cfg['mesh'])):
            tags = {}
            for t in FL.beam_tags_all(path, (0, 0)):
                if t['numbered']: tags.setdefault(t['id'], set()).add((t['w_cm'], t['h_cm'], t['top']))
            for i, vals in tags.items():
                b = model.get(i)
                m = (round(b['width_m'] * 100), round(b['depth_m'] * 100), b['topRel']) if b else None
                rows.append({'sheet': sheet, 'id': i, 'tag': sorted(vals), 'model': m, 'ok': vals == {m}})
            want = {b['id'] for b in model.values() if (b.get('sheet') or ('K-31' if b in FG['ceiling']['beams'] else 'K-41')) == cfg['geom'] and re.match(r'^B-\d+$', b['id'])}
            for i in sorted(want - set(tags)): rows.append({'sheet': sheet, 'id': i, 'tag': None, 'model': 'במודל', 'ok': False})
    return rows


def main():
    P = J('data/structure/rebar.json')['placement']; out = {'_doc': 'Generated by tools/sheet_check.py – do not edit by hand.', 'sheets': {}}
    PER = site_polys()
    for sheet in ('K-11', 'K-21', 'K-31', 'K-41'):
        msp = F.read_dxf(f'sources/structure/{DXF[sheet]}.dxf'); t = TDXF[sheet]
        off = ((t[0] - T21[0]) / S, -(t[1] - T21[1]) / S)
        own = elements(sheet); below = [e for s in BELOW[sheet] for e in elements(s)]
        faces = [l for e in own + below for l in lines_of(e[2])] + [l for _, q in PER for l in lines_of(q)]
        D = dims(sheet, msp, off, faces)
        rs = {'K-11': 'K-12', 'K-21': 'K-22', 'K-31': 'K-32', 'K-41': 'K-42'}[sheet]
        gt = RB.geom_translation(sheet); rt = [gt[i] + P[rs]['translation_pt'][i] for i in (0, 1)]
        drawn = sheet_lines(RB.GEOM_PDF[sheet], gt) + sheet_lines(RB.SHEETS[rs]['pdf'], rt)
        dl = {}
        for e in msp.query('LINE'):
            if e.dxf.layer in ('IfcWall', 'IfcColumn', 'IfcSlab'):
                dl.setdefault(e.dxf.layer, []).append(((e.dxf.start[0] + off[0], e.dxf.start[1] + off[1]), (e.dxf.end[0] + off[0], e.dxf.end[1] + off[1])))
        drawn += [l for v in dl.values() for l in v]
        segs = [LineString(l) for l in drawn]; tree = STRtree(segs); E = []
        for kind, i, q, rec in own:
            cov = coverage(lines_of(q), drawn); tot = sum(c[1] for c in cov); miss = []
            for l, L, rest, g in cov:
                for piece in getattr(g, 'geoms', [g]):
                    if piece.length < 8: continue
                    c = list(piece.coords); d = nearest_offset(c, tree, segs, drawn)
                    miss.append({'len_cm': r1(piece.length), 'mid_cm': [r1(v) for v in piece.interpolate(.5, normalized=True).coords[0]], 'nearestLine_cm': None if d is None else r1(d),
                                 'dir': 'x' if abs(c[0][1] - c[-1][1]) < 1 else 'y' if abs(c[0][0] - c[-1][0]) < 1 else 'skew'})
            E.append({'kind': kind, 'id': i, 'status': rec.get('status'), 'onLine': round(1 - sum(c[2] for c in cov) / tot, 3), 'off': miss})
        U = []
        for layer, ls in dl.items():
            for l, L, rest, g in coverage(ls, faces):
                if rest > 15: U.append({'layer': layer, 'len_cm': r1(rest), 'line_cm': [[r1(v) for v in p] for p in l]})
        out['sheets'][sheet] = {'dims': D, 'elements': E, 'drawnNotInModel': U}
        ok = [d for d in D if d.get('miss_cm') and max(map(abs, d['miss_cm'])) <= FACE]
        print(f"## {sheet}: dims {len(ok)}/{len(D)} on model faces")
        for d in D:
            if d not in ok: print('   dim', d)
        for e in E:
            if e['off']: print('   el', e['kind'], e['id'], e['status'], e['onLine'], [(m['len_cm'], m['dir'], m['nearestLine_cm'], m['mid_cm']) for m in e['off']])
        print('   drawn, no model face:', len(U), round(sum(u['len_cm'] for u in U) / 100, 1), 'm')
    out['tags'] = tag_rows()
    print('## tags', sum(r['ok'] for r in out['tags']), '/', len(out['tags']))
    for r in out['tags']:
        if not r['ok']: print('  ', r)
    json.dump(out, open(os.path.join(ROOT, 'docs/verification/sheet-check.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
