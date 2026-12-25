#!/usr/bin/env python3
"""Is the source of each 3D Builds design in the repository the one that the registry says came into the model? (data/config/systems.json; the live version is compared by hand, CLAUDE.md 8)"""
import hashlib, json, os, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); D = json.load(open(os.path.join(R, 'data/config/systems.json'))); L = {l['id'] for g in json.load(open(os.path.join(R, 'data/config/layers.json')))['groups'] for l in g['layers']}; bad = []
SRC = {'kitchen': 'tools/kitchen/3d', 'bath': 'tools/plumbing/fixtures-3d', 'hvac': 'tools/hvac/units-3d'}
for s in D['systems']:
    if not s['link'].startswith('https://claude.ai/artifact/'): bad.append(f"{s['id']}: link")
    bad += [f"{s['id']}: no layer {l}" for l in s['layers'] if l not in L]
    if s['id'] in SRC and hashlib.sha256(open(os.path.join(R, SRC[s['id']], 'main.asm.txt'), 'rb').read()).hexdigest() != s['synced']['main']: bad.append(f"{s['id']}: the source here is not the synced version")
print('systems', 'ok' if not bad else bad); sys.exit(bool(bad))
