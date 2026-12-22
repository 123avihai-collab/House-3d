#!/usr/bin/env python3
"""Display outlines of the cast slabs: each slab minus the beams, walls and columns that pass through its depth.

Avihai 11.12.2026: "בתוך הקורות, הרצפה ... חודרת, אבל לא צריך לראות את זה" – on site the slab is cast together with the
beam, but in the model the beam shows its full section and the slab stops at the beam / wall / column faces, so no slab
band shows inside or through a beam or a wall. Display only: the slab's area_m2, thickness and quantities stay as
extracted from the sheets (data/structure/floor-*.json, framing.json); this file only gives the mesh outline.

Input : data/structure/floor-ground.json, floor-first.json, floor-roof.json, framing.json
Output: data/structure/slab-display.json  {slabs: {<slab id>: [{ringITM, holesITM}, ...]}, cut: {<slab id>: [element ids]}}
"""
import json, math, os
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding='utf-8'))
MIN_OVERLAP = 0.01    # an element whose height range overlaps the slab's depth by more than 1 cm passes through it
SLIVER = 0.02         # strips narrower than 2 x 2 cm left between two cuts are dropped (drawing tolerance)


def poly(ring, holes=None):
    return Polygon(ring, holes or []).buffer(0)


def beam_rect(b):
    (E1, N1), (E2, N2) = b['axisITM']
    L = math.hypot(E2 - E1, N2 - N1); ux, uy = (E2 - E1) / L, (N2 - N1) / L; hw = b['width_m'] / 2
    return Polygon([(E1 - uy * hw, N1 + ux * hw), (E2 - uy * hw, N2 + ux * hw), (E2 + uy * hw, N2 - ux * hw), (E1 + uy * hw, N1 - ux * hw)])


def main():
    floors = {f: J(f'data/structure/floor-{f}.json') for f in ('ground', 'first', 'roof')}
    fr = J('data/structure/framing.json')
    elems = []   # (id, polygon, bottomRel, topRel)
    vert = []    # walls and columns: (id, kind, polygon, bottomRel, topRel) – for the bands where they meet through a slab
    for f, F in floors.items():
        for w in F['walls']:
            elems.append((f"{f}:{w['id']}", poly(w['footprintITM'], w.get('holesITM')), w['bottomRel'], w['topRel']))
            vert.append((f"{f}:{w['id']}", 'wall', elems[-1][1], w['bottomRel'], w['topRel']))
        for c in F['columns']:
            elems.append((f"{f}:{c['id']}", poly(c['footprintITM']), c['bottomRel'], c['topRel']))
            vert.append((f"{f}:{c['id']}", 'column', elems[-1][1], c['bottomRel'], c['topRel']))
        for b in (F.get('ceiling') or {}).get('beams', []):
            if b.get('axisITM'):
                elems.append((f"{f}:{b['id']}", beam_rect(b), b['bottomRel'], b['topRel']))
    for b in fr['groundBeams']:
        if b.get('axisITM'):
            elems.append((f"found:{b['id']}", beam_rect(b), b['bottomRel'], b['topRel']))
    for w in fr['basementWalls']:
        elems.append((f"basement:{w['id']}", poly(w['footprintITM'], w.get('holesITM')), w['bottomRel'], w['topRel']))
        vert.append((f"basement:{w['id']}", 'wall', elems[-1][1], w['bottomRel'], w['topRel']))
    for c in floors['ground'].get('basementWallCaps') or []:
        vert.append((f"cap:{c.get('wall')}", 'wall', poly(c['footprintITM'], c.get('holesITM')), c['bottomRel'], c['topRel']))
        elems.append((f"cap:{c.get('wall')}",) + vert[-1][2:])
    # the double pile cap and the concrete under / over the openings of the basement walls pass through the slab too (22.12.2026)
    for c in fr['pileCaps']:
        elems.append((f"found:{c['id']}", poly(c['ringITM']), c['bottomRel'], c['topRel']))
    for w in fr['basementWalls']:
        for x in w.get('infill') or []:
            elems.append((f"basement:{w['id']}", poly(x['ringITM']), x['bottomRel'], x['topRel']))

    slabs = []   # (id, polygon, bottomRel, topRel)
    for f, F in floors.items():
        for s in F.get('slab') or []:
            slabs.append((s['id'], poly(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel']))
        for s in (F.get('ceiling') or {}).get('slab', []):
            slabs.append((s['id'], poly(s['footprintITM'], s.get('holesITM')), s['bottomRel'], s['topRel']))
    for s in fr['slabs']:
        slabs.append((s['id'], poly(s['outlineITM'], s.get('holesITM')), s['top'] - s['thickness_m'], s['top']))

    out, cut, bands = {}, {}, {}
    r3 = lambda xy: [[round(x, 3), round(y, 3)] for x, y in xy][:-1]
    for sid, P, b, t in slabs:
        hit = [(eid, g) for eid, g, eb, et in elems if min(t, et) - max(b, eb) > MIN_OVERLAP and g.intersection(P).area > 1e-4]
        # where a wall / column stops at the slab underside and another starts on its top, the slab edge would show as a
        # grey band across the wall face (Avihai 11.12.2026, screenshot of model 7): draw that piece in the wall's material
        below = [(eid, k, g) for eid, k, g, eb, et in vert if abs(et - b) <= MIN_OVERLAP and g.intersection(P).area > 1e-4]
        above = [(eid, k, g) for eid, k, g, eb, et in vert if abs(eb - t) <= MIN_OVERLAP and g.intersection(P).area > 1e-4]
        bl = []
        if below and above:
            ua = unary_union([g for _, _, g in above])
            for eid, k, g in below:
                piece = g.intersection(ua).intersection(P)
                piece = piece.buffer(-0.01, join_style=2).buffer(0.01, join_style=2).intersection(P)
                for q in (piece.geoms if hasattr(piece, 'geoms') else [piece]):
                    if isinstance(q, Polygon) and q.area > 0.003:
                        bl.append((eid, k, q))
        if bl:
            bands[sid] = [{'el': eid, 'kind': k, 'ringITM': r3(q.exterior.coords), 'holesITM': [r3(h.coords) for h in q.interiors]} for eid, k, q in bl]
            hit = hit + [(eid, q) for eid, k, q in bl]
        if not hit:
            continue
        rest = P.difference(unary_union([g for _, g in hit]))
        rest = rest.buffer(-SLIVER, join_style=2).buffer(SLIVER, join_style=2).intersection(P)   # drop slivers, never grow past the slab
        parts = [g for g in (rest.geoms if hasattr(rest, 'geoms') else [rest]) if isinstance(g, Polygon) and g.area > 0.01]
        out[sid] = [{'ringITM': r3(g.exterior.coords), 'holesITM': [r3(h.coords) for h in g.interiors]} for g in parts]
        cut[sid] = sorted({eid for eid, g in hit})
        print(f"{sid}: {P.area:.2f} -> {sum(g.area for g in parts):.2f} m2 shown, {len(parts)} pieces, cut by {len(cut[sid])}, wall bands {len(bands.get(sid, []))}")
    json.dump({'_doc': 'Display outlines only (slab minus the beams / walls / columns through its depth) – quantities stay in the floor files. tools/derive_slab_display.py',
               'source': 'derived from data/structure/floor-*.json and framing.json (K-11, K-21, K-31, K-41, K-400)',
               'slabs': out, 'cut': cut,
               '_bandsDoc': 'bands: the slab piece where a wall / column below meets a wall / column on top – drawn in the wall / column material so the wall face reads continuous (display only)',
               'bands': bands}, open(os.path.join(ROOT, 'data/structure/slab-display.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
