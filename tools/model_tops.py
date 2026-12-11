#!/usr/bin/env python3
"""Second overnight check (Avihai 11.12.2026 call: "check every element's start, end, supports and what's underneath"):
what sits on TOP of each wall / column, and the vertical gap or overlap to it. Read-only, writes docs/verification/model-tops.json.
A wall or column whose top meets nothing (gap > 2 cm to the element above, or nothing above at all) is listed."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model_audit import load, ROOT
from shapely.ops import unary_union
TOL = 0.02
E = load(); out = []
nm = lambda e: f"{e['name'] or e['id']} [{e['floor']}:{e['id']}]"
for e in [x for x in E if x['kind'] in ('wall', 'column')]:
    if e['floor'] == 'roof' and e['top'] >= 7.99: continue   # parapets / roof walls: the top is the roof edge
    above = [s for s in E if s is not e and s['kind'] in ('wall', 'column', 'beam', 'slab') and s['top'] > e['top'] + TOL and s['poly'].intersection(e['poly']).area > 0.1 * e['poly'].area]
    meet = [s for s in above if abs(s['bot'] - e['top']) <= TOL or s['bot'] < e['top'] - TOL]
    cover = unary_union([s['poly'] for s in meet]).intersection(e['poly']).area / e['poly'].area if meet else 0
    gaps = sorted({round(s['bot'] - e['top'], 2) for s in above if s['bot'] > e['top'] + TOL})
    if cover < 0.6:
        out.append(dict(el=nm(e), kind=e['kind'], top=e['top'], covered=round(cover, 2), meets=sorted({nm(s) for s in meet}), gapsToAbove=gaps[:4],
                        nextAbove=sorted({f"{nm(s)} bot {s['bot']}" for s in above if s['bot'] > e['top'] + TOL})[:4]))
json.dump(out, open(os.path.join(ROOT, 'docs/verification/model-tops.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for o in out: print(json.dumps(o, ensure_ascii=False))
