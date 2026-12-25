#!/usr/bin/env python3
"""The sanitary ware as meshes for the model: data/plumbing/fixture-bodies.json.
Input: the export of the 3D Builds design (its text sources: tools/plumbing/fixtures-3d/) – run: python3 tools/plumbing/pack_fixtures.py <built.json>
Millimetres in, metres out (int16 of 0.1 mm). Axes of every group: x along the wall, y into the wall (0 = face of the blocks), z up (0 = finished floor)."""
import base64, json, struct, sys, os
R = os.path.join(os.path.dirname(__file__), '..', '..')
OFFSET = {'wc': 0, 'shower_corner': 2000, 'shower_long': 3600, 'bath': 5200, 'vanity_vessel': 7600, 'vanity_inset': 9100, 'small_vessel': 10400, 'small_inset': 11300}   # mm along x in the design, one group beside the other
GROUP = {'vv': 'vanity_vessel', 'vi': 'vanity_inset', 'gv': 'small_vessel', 'gi': 'small_inset', 'sc': 'shower_corner', 'sl': 'shower_long', 'end': 'shower_long', 'bt': 'bath'}
# left out: caps of the building time, and pipe ends that the model draws to the real points (data/plumbing/fixtures.json pipes)
SKIP = {'drain_cap', 'flush_cap', 'wc_drain', 'sc_cold', 'sc_hot', 'sl_cold', 'sl_hot', 'bt_cold', 'bt_hot'}
src = json.load(open(sys.argv[1])); parts = []
for b in src['bodies']:
    pid = b['id'].split('#')[1]
    if pid in SKIP: continue
    g = GROUP.get(pid.split('_')[0], 'wc'); s, m = src['shapes'][b['shape']], list(b['matrix'])
    P = struct.unpack(f"<{len(base64.b64decode(s['positions'])) // 4}f", base64.b64decode(s['positions'])); N = struct.unpack(f"<{len(P)}f", base64.b64decode(s['normals'])); I = struct.unpack(f"<{len(base64.b64decode(s['indices'])) // 4}I", base64.b64decode(s['indices']))
    assert m[:12] == [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], 'only moved bodies are expected'
    m[12] -= OFFSET[g]; pos = [round((v + m[12 + i % 3]) * 10) for i, v in enumerate(P)]; assert max(map(abs, pos)) < 32768 and len(P) // 3 < 65536
    lo, hi = [[f(pos[i::3]) / 10000 for i in range(3)] for f in (min, max)]
    parts.append({'id': pid, 'group': g, 'name': b['path'][-1], 'color': b['color'], 'metal': b['material'] in ('Galvanized steel', '304 stainless', '360 brass'), 'glass': b['material'] == 'Glass', 'min_m': lo, 'max_m': hi,
                  'pos': base64.b64encode(struct.pack(f'<{len(pos)}h', *pos)).decode(), 'nrm': base64.b64encode(struct.pack(f'<{len(N)}b', *(round(max(-1, min(1, n)) * 127) for n in N))).decode(), 'idx': base64.b64encode(struct.pack(f'<{len(I)}H', *I)).decode()})
json.dump({'_doc': 'מתקן אסלה סמויה, אסלה, כיור, מקלחונים ואמבטיה: גופים תלת-ממדיים. נבנו ב-3D Builds (המקור: tools/plumbing/fixtures-3d/), נארזו ב-tools/plumbing/pack_fixtures.py. לא לערוך ידנית.',
           'source': 'מתקן: Geberit Kombifix 110.302.00.5, מידות קטלוג (42×108×12). שאר הכלים: מתאר לפי האדריכל, הצורה להמחשה', 'status': 'provisional', 'unit_m': 0.0001, 'parts': parts}, open(os.path.join(R, 'data/plumbing/fixture-bodies.json'), 'w'), ensure_ascii=False)
print(len(parts), 'parts', sum(len(base64.b64decode(p['idx'])) // 6 for p in parts), 'triangles'); print({g: [p['id'] for p in parts if p['group'] == g] for g in OFFSET})
