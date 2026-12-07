#!/usr/bin/env python3
"""Raise the model number before every publish (shown in the top bar, js/ui/ui.js).

  python3 tools/bump_version.py "מה השתנה בגרסה הזאת"

Writes data/config/version.json: model += 1, date/time now (Asia/Jerusalem),
the note, and adds the entry at the top of "history". Commit the file with the change.
"""
import json
import os
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, 'data', 'config', 'version.json')


def main():
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        sys.exit('usage: bump_version.py "<note>"')
    with open(PATH, encoding='utf-8') as f:
        v = json.load(f)
    now = datetime.now(ZoneInfo('Asia/Jerusalem'))
    entry = {'model': v['model'] + 1, 'date': now.strftime('%d.%m.%Y'), 'time': now.strftime('%H:%M'), 'note': sys.argv[1].strip()}
    v.update(entry)
    v['history'] = [entry] + v.get('history', [])
    with open(PATH, 'w', encoding='utf-8') as f:
        json.dump(v, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f"model {entry['model']} · {entry['date']} {entry['time']} · {entry['note']}")


if __name__ == '__main__':
    main()
