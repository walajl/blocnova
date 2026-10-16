"""Crops every labelled instrument out of the downloaded sets, straight from the zips.

Out: crops/<ds>/<n>.jpg (the box plus a 12 % margin, longest side <= 256 px) and
index.json [{f, ds, split, cls, src, box}] where box is the instrument's own box in
crop pixels (training picks a margin around it, evaluation uses the app's 6 %).
Mendeley SURGICAL TOOLS (CC BY-ND) is kept whole and only ever used to test.
usage: python preparer.py <kaggle dir> <multiview dir> <out dir>
"""
import io
import json
import re
import sys
import zipfile
from pathlib import Path

from PIL import Image

K, MV, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
PARTS = sys.argv[4].split(',') if len(sys.argv) > 4 else ['pratap', 'scrub', 'lavado', 'multiview', 'jocelyn']
MARGE, COTE = 0.12, 256
index = json.loads((OUT / 'index.json').read_text()) if len(sys.argv) > 4 and (OUT / 'index.json').exists() else []


def garder(ds, split, cls, src, im, box):
    """box = x0, y0, x1, y1 in image pixels."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    if max(w, h) < 24:
        return
    m = MARGE * max(w, h)
    c = [max(0, round(x0 - m)), max(0, round(y0 - m)), min(im.width, round(x1 + m)), min(im.height, round(y1 + m))]
    crop = im.crop(c)
    e = min(1.0, COTE / max(crop.size))
    if e < 1:
        crop = crop.resize((max(1, round(crop.width * e)), max(1, round(crop.height * e))), Image.LANCZOS)
    d = OUT / 'crops' / ds
    d.mkdir(parents=True, exist_ok=True)
    f = d / f'{len(index)}.jpg'
    crop.save(f, quality=90)
    index.append({'f': str(f.relative_to(OUT)).replace('\\', '/'), 'ds': ds, 'split': split, 'cls': cls, 'src': src,
                  'box': [round((x0 - c[0]) * e, 1), round((y0 - c[1]) * e, 1), round((x1 - c[0]) * e, 1), round((y1 - c[1]) * e, 1)]})


def yolo_zip(ds, zpath, root, names, skip=(), every=1, split_of=None):
    z = zipfile.ZipFile(zpath)
    noms = set(z.namelist())
    labels = sorted(n for n in noms if n.startswith(root) and '/labels/' in n and n.endswith('.txt'))
    for i, ln in enumerate(labels):
        split = ln[len(root):].split('/')[0]
        split = 'test' if split in ('valid', 'test') else 'train'
        if split == 'train' and i % every:
            continue
        stem = ln.rsplit('/', 1)[1][:-4]
        img = next((ln.replace('/labels/', '/images/')[:-4] + x for x in ('.jpg', '.jpeg', '.png')
                    if ln.replace('/labels/', '/images/')[:-4] + x in noms), None)
        if not img:
            continue
        im = None
        for line in z.read(ln).decode().splitlines():
            v = line.split()
            if len(v) < 5 or (len(v) > 5 and len(v) % 2 == 0):
                continue
            cls = names[int(v[0])]
            if cls in skip:
                continue
            im = im or Image.open(io.BytesIO(z.read(img))).convert('RGB')
            if len(v) == 5:
                cx, cy, w, h = (float(a) for a in v[1:])
            else:  # a polygon outline: its bounding box
                xs, ys = [float(a) for a in v[1::2]], [float(a) for a in v[2::2]]
                cx, cy, w, h = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys)
            src = re.sub(r'_(jpg|jpeg|png)\.rf\..*$', '', stem)
            garder(ds, split_of(src) if split_of else split, cls, f'{ds}/{src}', im,
                   ((cx - w / 2) * im.width, (cy - h / 2) * im.height, (cx + w / 2) * im.width, (cy + h / 2) * im.height))
    print(ds, len(index), flush=True)


if __name__ == '__main__':
    # Roboflow deva-9h2aw/surgical-jhjsm, CC BY 4.0 (Kaggle deeppratap).
    if 'pratap' in PARTS: yolo_zip('pratap', K / 'deeppratap_surgical-tool-detection.zip', '',
             ['Army_navy', 'Bulldog', 'Castroviejo', 'Forceps', 'Frazier', 'Hemostat', 'Iris', 'Mayo_metz', 'Needle',
              'Potts', 'Richardson', 'Scalpel', 'Towel_clip', 'Weitlaner', 'Yankauer'])
    # Roboflow robotia/ur5_scrub_nurse, CC BY 4.0: one robot table, many near-identical frames.
    if 'scrub' in PARTS: yolo_zip('scrub', K / 'jphajp_ur5e-srube-nurse-surgical-instruments.zip', 'UR5_Scrub_Nurse.v9-v7_migrate-dataset.yolov8/',
             ['bisturi', 'mano', 'no_objeto', 'pinzas', 'tijeras_curvas', 'tijeras_rectas'], skip=('mano', 'no_objeto'), every=3)
    # D. Lavado, Labeled Surgical Tools and Images, ODbL. Every 5th photo kept for testing.
    z = zipfile.ZipFile(K / 'dilavado_labeled-surgical-tools.zip')
    lav = ['Scalpel', 'Straight Dissection Clamp', 'Straight Mayo Scissor', 'Curved Mayo Scissor']
    for ln in sorted(n for n in z.namelist() if 'lavado' in PARTS and n.startswith('Surgical-Dataset/Labels/label object names/') and n.endswith('.txt')):
        stem = ln.rsplit('/', 1)[1][:-4]
        img = f'Surgical-Dataset/Images/All/images/{stem}.jpg'
        try:
            data = z.read(img)
        except KeyError:
            continue
        im = Image.open(io.BytesIO(data)).convert('RGB')
        num = int(re.sub(r'\D', '', stem) or 0)
        for line in z.read(ln).decode().splitlines():
            v = line.split()
            if len(v) != 5:
                continue
            cx, cy, w, h = (float(a) for a in v[1:])
            garder('lavado', 'test' if num % 5 == 0 else 'train', lav[int(v[0])], f'lavado/{stem}', im,
                   ((cx - w / 2) * im.width, (cy - h / 2) * im.height, (cx + w / 2) * im.width, (cy + h / 2) * im.height))
    print('lavado', len(index), flush=True)
    # joonhaim, Surgical Tool Recognition Full Multiview, MIT (photos downloaded at 1024 px).
    mvi = MV / 'index.json'
    if 'multiview' in PARTS and mvi.exists():
        for r in json.loads(mvi.read_text()):
            f = MV / f"{r['stem']}.jpg"
            if not f.exists():
                continue
            im = Image.open(f).convert('RGB')
            if len(r['boxes']) != 1:
                continue
            # One instrument per photo: the whole photo is kept (longest side 512), so that
            # training can also show it small in a wide shot, as a hospital photo may.
            e = 512 / max(im.size)
            im = im.resize((round(im.width * e), round(im.height * e)), Image.LANCZOS)
            x, y, w, h = (v * e for v in r['boxes'][0])
            d = OUT / 'crops' / 'multiview'
            d.mkdir(parents=True, exist_ok=True)
            fo = d / f'{len(index)}.jpg'
            im.save(fo, quality=90)
            index.append({'f': str(fo.relative_to(OUT)).replace('\\', '/'), 'ds': 'multiview', 'split': 'test' if r['split'] == 'test' else 'train',
                          'cls': r['cls'][0], 'src': f"multiview/{r['stem']}", 'box': [round(x, 1), round(y, 1), round(x + w, 1), round(y + h, 1)], 'contexte': True})
        print('multiview', len(index), flush=True)
    # Mendeley SURGICAL TOOLS (S. Reddy), CC BY-ND 4.0: test only, whole photos, longest side 512.
    z = zipfile.ZipFile(K / 'jocelyndumlao_surgical-tools.zip')
    d = OUT / 'crops' / 'jocelyn'
    d.mkdir(parents=True, exist_ok=True)
    for n in sorted(z.namelist()) if 'jocelyn' in PARTS else []:
        p = n.split('/')
        if len(p) != 4 or not p[3]:
            continue
        im = Image.open(io.BytesIO(z.read(n))).convert('RGB')
        im.thumbnail((512, 512), Image.LANCZOS)
        f = d / f'{len(index)}.jpg'
        im.save(f, quality=92)
        num = int(re.match(r'\d+', p[3]).group()) if re.match(r'\d+', p[3]) else 0
        index.append({'f': str(f.relative_to(OUT)).replace('\\', '/'), 'ds': 'jocelyn', 'split': 'test', 'cls': p[2],
                      'src': f'jocelyn/{p[3]}', 'num': num, 'box': [0, 0, im.width, im.height]})
    print('jocelyn', len(index), flush=True)
    (OUT / 'index.json').write_text(json.dumps(index))
