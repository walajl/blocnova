"""Adds the web photos kept after the look by eye to the training index, one label per
instrument (its catalogue code), with where each comes from. Replaces earlier web entries.
usage: python web_index.py <train data dir>"""
import json
import os
import sys
from pathlib import Path

from PIL import Image

ICI = Path(os.environ.get('BLOCNOVA_WEB', Path(__file__).parent / 'travail'))  # photos and lists, never committed

if __name__ == '__main__':
    data = Path(sys.argv[1])
    ix = [r for r in json.loads((data / 'index.json').read_text()) if r['ds'] != 'web']
    # valides.json: the photos kept by eye, kept across later re-sorts (a new model sorts
    # differently and must not drop a photo already checked).
    valides = json.loads((ICI / 'valides.json').read_text())
    tri = {}
    for v in valides:
        code, h = v.split('/')
        tri.setdefault(code, {'gardees': []})['gardees'].append(h)
    rejets = set()
    photos = json.loads((ICI / 'photos.json').read_text(encoding='utf-8'))
    d = data / 'crops' / 'web'
    d.mkdir(parents=True, exist_ok=True)
    n = 0
    for code, v in sorted(tri.items()):
        for h in v['gardees']:
            if f'{code}/{h}' in rejets:
                continue
            im = Image.open(ICI / 'photos' / code / f'{h}.jpg').convert('RGB')
            im.thumbnail((512, 512))
            f = d / f'{code}_{h}.jpg'
            im.save(f, quality=90)
            p = photos[code][h]
            ix.append({'f': str(f.relative_to(data)).replace('\\', '/'), 'ds': 'web', 'split': 'train', 'cls': code,
                       'src': f'web/{h}', 'box': [0, 0, im.width, im.height], 'page': p.get('page'), 'auteur': p.get('auteur'),
                       'licence': p.get('licence')})
            n += 1
    (data / 'index.json').write_text(json.dumps(ix))
    print(n, 'web photos added for', len({r['cls'] for r in ix if r['ds'] == 'web'}), 'instruments')
