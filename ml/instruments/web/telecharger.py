"""Downloads the harvested photos (640 px) into photos/<code>/<n>.jpg, with an index
(photos.json) of where each one comes from: page, author, licence. Resumable, polite."""
import hashlib
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ICI = Path(os.environ.get('BLOCNOVA_WEB', Path(__file__).parent / 'travail'))  # photos and lists, never committed
UA = 'BlocNovaReferenceBuilder/1.0 (https://github.com/walajl/blocnova)'


def un(t):
    code, p = t
    h = hashlib.md5(p['url'].encode()).hexdigest()[:12]
    f = ICI / 'photos' / code / f'{h}.jpg'
    if f.exists():
        return code, h, p, True
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix('.part')
    subprocess.run(['curl', '-sSL', '-A', UA, '--max-time', '60', '-o', str(tmp), p['url']])
    time.sleep(0.5)
    try:
        im = Image.open(tmp).convert('RGB')
        im.thumbnail((640, 640))
        im.save(f, quality=90)
        ok = True
    except Exception:
        ok = False
    tmp.unlink(missing_ok=True)
    return code, h, p, ok


if __name__ == '__main__':
    cand = json.loads((ICI / 'candidats.json').read_text(encoding='utf-8'))
    taches, vus = [], set()
    for code, v in sorted(cand.items()):
        for p in v['photos']:
            if p['url'] and p['url'] not in vus:
                vus.add(p['url'])
                taches.append((code, p))
    index = {}
    with ThreadPoolExecutor(3) as ex:
        for k, (code, h, p, ok) in enumerate(ex.map(un, taches)):
            if ok:
                index.setdefault(code, {})[h] = p
            if k % 100 == 0:
                print(k, len(taches), flush=True)
    (ICI / 'photos.json').write_text(json.dumps(index, ensure_ascii=False), encoding='utf-8')
    print('done:', sum(len(v) for v in index.values()), 'photos for', len(index), 'instruments')
