#!/usr/bin/env python3
"""Is the source of each 3D Builds design in the repository the one that the registry says came into the model? (data/config/systems.json; the live version is compared by hand, CLAUDE.md 8)"""
import hashlib, json, os, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); D = json.load(open(os.path.join(R, 'data/config/systems.json'))); L = {l['id'] for g in json.load(open(os.path.join(R, 'data/config/layers.json')))['groups'] for l in g['layers']}; bad = []
SRC = {'kitchen': 'tools/kitchen/3d', 'bath': 'tools/plumbing/fixtures-3d', 'hvac': 'tools/hvac/units-3d', 'facade': 'tools/facade/3d', 'poolpergola': 'tools/design/pergola-3d', 'tvwall': 'tools/design/tvwall-3d', 'poolcover': 'tools/design/poolcover-3d', 'gratings': 'tools/design/gratings-3d', 'furniture': 'tools/design/furniture-3d', 'closets': 'tools/design/closets-3d', 'gates': 'tools/design/carport-3d'}
for s in D['systems']:
    if not s['link'].startswith('https://claude.ai/artifact/'): bad.append(f"{s['id']}: link")
    bad += [f"{s['id']}: no layer {l}" for l in s['layers'] if l not in L]
    if s['id'] in SRC and hashlib.sha256(open(os.path.join(R, SRC[s['id']], 'main.asm.txt'), 'rb').read()).hexdigest() != s['synced']['main']: bad.append(f"{s['id']}: the source here is not the synced version")
AR = {a['id'] for a in D['areas']}; LINK = ('https://claude.ai/artifact/', 'https://claude.ai/code/session_')
for s in D['systems'] + D['topics']:   # the 3D Builds centre: a known place and state for every topic, and what is missing for every one that is not finished
    if s['area'] not in AR or s['state'] not in ('in', 'old', 'none') or s['work'] not in ('build', 'done', 'todo') or bool(s['missing']) != (s['work'] != 'done'): bad.append(f"{s['id']}: area / state / work / missing")
    if (s['synced'] is None) if s['state'] in ('in', 'old') and 'link' in s else False: bad.append(f"{s['id']}: in the model without a version")
    bad += [f"{s['id']}: {x['link']}" for x in s.get('also', []) + ([s['chat']] if 'chat' in s else []) if not x['link'].startswith(LINK)]
print('systems', 'ok' if not bad else bad); sys.exit(bool(bad))
