"""Multiview (joonhaim, MIT): downloads each photo with curl (the OS certificate store),
keeps a 1024 px copy, boxes rescaled, drops the 4 MB original. Resumable.
usage: python telecharger_mv.py <metadata dir> <out dir> [every]"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

B = 'https://huggingface.co/datasets/joonhaim/surgical-tool-recognition-full-multiview/resolve/main'
META, OUT = Path(sys.argv[1]), Path(sys.argv[2])
EVERY = int(sys.argv[3]) if len(sys.argv) > 3 else 1
OUT.mkdir(parents=True, exist_ok=True)


def un(split, r):
    dst = OUT / f"{r['stem']}.jpg"
    if dst.exists():
        return 'deja'
    tmp = OUT / f"{r['stem']}.part"
    url = f"{B}/{split}/{r['file_name']}"
    if subprocess.run(['curl', '-sSL', '--retry', '3', '-o', str(tmp), url]).returncode:
        return 'echec'
    im = Image.open(tmp).convert('RGB')
    im.thumbnail((1024, 1024))
    im.save(dst, quality=92)
    tmp.unlink()
    return 'ok'


if __name__ == '__main__':
    taches, index = [], []
    for split in ('test', 'validation', 'train'):
        for i, l in enumerate((META / f'{split}.jsonl').read_text().splitlines()):
            r = json.loads(l)
            if split == 'train' and i % EVERY:
                continue
            e = 1024 / max(r['width'], r['height'])
            index.append({'stem': r['stem'], 'split': split, 'boxes': [[v * e for v in b] for b in r['objects']['bbox']],
                          'cls': r['objects']['category_names']})
            taches.append((split, r))
    (OUT / 'index.json').write_text(json.dumps(index))
    with ThreadPoolExecutor(8) as ex:
        for k, s in enumerate(ex.map(lambda t: un(*t), taches)):
            if k % 50 == 0:
                print(k, len(taches), s, flush=True)
    print('fini', flush=True)
