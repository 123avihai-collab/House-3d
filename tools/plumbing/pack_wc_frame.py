#!/usr/bin/env python3
"""The concealed WC frame as a mesh for the model: data/plumbing/wc-frame.json.
Input: the export of the 3D Builds design (its text sources: tools/plumbing/wc-frame/) – run: python3 tools/plumbing/pack_wc_frame.py <built.json>
Millimetres in, metres out (int16 of 0.1 mm). Axes: x along the wall (0 = axis of the toilet), y into the wall (0 = face of the blocks), z up (0 = finished floor)."""
import base64, json, struct, sys, os
R = os.path.join(os.path.dirname(__file__), '..', '..')
src = json.load(open(sys.argv[1])); parts = []
for b in src['bodies']:
    s, m = src['shapes'][b['shape']], b['matrix']
    P = struct.unpack(f"<{len(base64.b64decode(s['positions'])) // 4}f", base64.b64decode(s['positions'])); N = struct.unpack(f"<{len(P)}f", base64.b64decode(s['normals'])); I = struct.unpack(f"<{len(base64.b64decode(s['indices'])) // 4}I", base64.b64decode(s['indices']))
    assert m[:12] == [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], 'only moved bodies are expected'
    pos = [round((v + m[12 + i % 3]) * 10) for i, v in enumerate(P)]; assert max(map(abs, pos)) < 32768 and len(P) // 3 < 65536
    lo, hi = [[f(pos[i::3]) / 10000 for i in range(3)] for f in (min, max)]
    parts.append({'id': b['id'].split('#')[1], 'name': b['path'][-1], 'color': b['color'], 'metal': b['material'] in ('Galvanized steel', '304 stainless', '360 brass'), 'min_m': lo, 'max_m': hi,
                  'pos': base64.b64encode(struct.pack(f'<{len(pos)}h', *pos)).decode(), 'nrm': base64.b64encode(struct.pack(f'<{len(N)}b', *(round(max(-1, min(1, n)) * 127) for n in N))).decode(), 'idx': base64.b64encode(struct.pack(f'<{len(I)}H', *I)).decode()})
json.dump({'_doc': 'מתקן אסלה סמויה, גוף תלת-ממדי. נבנה ב-3D Builds (המקור: tools/plumbing/wc-frame/), נארז ב-tools/plumbing/pack_wc_frame.py. לא לערוך ידנית. מידות החלק ומה מהן אומת: data/plumbing/fixtures.json product.',
           'source': 'Geberit Kombifix 110.302.00.5 – מידות קטלוג (42×108×12); הפרטים הפנימיים להמחשה', 'status': 'provisional', 'unit_m': 0.0001, 'parts': parts}, open(os.path.join(R, 'data/plumbing/wc-frame.json'), 'w'), ensure_ascii=False)
print(len(parts), 'parts', [(p['id'], p['min_m'], p['max_m']) for p in parts])
