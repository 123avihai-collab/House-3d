#!/usr/bin/env python3
"""What Avihai closed stays as he closed it (data/decisions.json).

--check            fails when a data file of a closed topic is not the one that was closed
--close ID [date]  the topic is closed (only after Avihai said so): keeps the fingerprints of its files
--open ID          the topic is open again
--accept ID "why"  a closed topic was changed because Avihai asked: new fingerprints, the reason is kept
"""
import hashlib, json, os, sys, datetime
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); F = os.path.join(R, 'data', 'decisions.json')
D = json.load(open(F, encoding='utf-8')); T = {t['id']: t for t in D['topics']}
sha = lambda p: hashlib.sha256(open(os.path.join(R, p), 'rb').read()).hexdigest()[:16]
today = lambda: datetime.date.today().strftime('%d.%m.%Y')
layers = {l['id'] for g in json.load(open(os.path.join(R, 'data/config/layers.json'), encoding='utf-8'))['groups'] for l in g['layers']}
systems = {s['id'] for s in json.load(open(os.path.join(R, 'data/config/systems.json'), encoding='utf-8'))['systems']}


def save():
    head = ' "_doc": ' + json.dumps(D['_doc'], ensure_ascii=False)
    open(F, 'w', encoding='utf-8').write('{\n' + head + ',\n "topics": [\n' + ',\n'.join('  ' + json.dumps(t, ensure_ascii=False) for t in D['topics']) + '\n ]\n}\n')


def keep(t): t['kept'] = {p: sha(p) for p in t.get('lock', [])}


def check():
    bad = []
    for t in D['topics']:
        if t['state'] not in ('closed', 'open'): bad.append(f"{t['id']}: state {t['state']}")
        bad += [f"{t['id']}: no layer {l}" for l in t.get('layers', []) if l not in layers]
        if t.get('system') and t['system'] not in systems: bad.append(f"{t['id']}: no system {t['system']}")
        if t['state'] == 'closed':
            if not t.get('date'): bad.append(f"{t['id']}: closed without a date")
            for p in t.get('lock', []):
                if t.get('kept', {}).get(p) != sha(p): bad.append(f"{t['id']}: {p} changed after Avihai closed it. Put it back, or, if Avihai asked for the change: python3 tools/decisions.py --accept {t['id']} \"why\"")
    if bad: sys.exit('decisions FAILED\n' + '\n'.join(bad))
    print(f"decisions OK: {sum(t['state'] == 'closed' for t in D['topics'])} closed, {sum(t['state'] == 'open' for t in D['topics'])} open")


a = sys.argv[1:]
if not a or a[0] == '--check': check()
else:
    t = T[a[1]]
    if a[0] == '--close': t['state'] = 'closed'; t['date'] = a[2] if len(a) > 2 else t.get('date') or today(); keep(t)
    elif a[0] == '--open': t['state'] = 'open'; t.pop('kept', None); t.pop('date', None)
    elif a[0] == '--accept': keep(t); t.setdefault('changed', []).append({'date': today(), 'why': a[2]})
    else: sys.exit(__doc__)
    save(); check()
