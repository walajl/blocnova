"""Experiment: the photo training of ml/instruments/entrainer.py, plus every catalogue
drawing as its own instrument, so that photos and drawings of one instrument meet.

pont.json links photo classes to the instrument whose drawing they show
({"pratap/Iris": "INS-CIS-IRI", ...}): those photos and that drawing share one label.
Half of each batch is photos, half drawings dressed up as photos (grey, on a drape
colour, light and blur varied).
usage: python entrainer_dessins.py <data dir> <model dir> <out dir> <steps> <pont.json> [photo labels left out, comma-separated]
"""
import json
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFilter, ImageOps
from torch.utils.data import DataLoader, WeightedRandomSampler

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from entrainer import Photos, etiquette, geler  # noqa: E402
from graphe import Graphe  # noqa: E402

ICI = Path(__file__).parent
FONDS = [(62, 122, 96), (70, 110, 150), (40, 90, 130), (150, 150, 150), (120, 125, 130), (228, 228, 228), (45, 45, 50)]


class AvecDessins(Photos):
    def __getitem__(self, i):
        r = self.items[i]
        if not r.get('dessin'):
            return super().__getitem__(i)
        im = Image.open(r['f']).convert('RGB')
        if random.random() < 0.8:
            im = im.convert('L').convert('RGB')
        bord = int(random.uniform(0, 0.15) * max(im.size))
        im = ImageOps.expand(im, bord, fill=(255, 255, 255))
        if random.random() < 0.5:
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        im = im.rotate(90 * random.randrange(4), expand=True).resize((224, 224), Image.BICUBIC)
        a = np.asarray(im, dtype=np.float32)
        if random.random() < 0.7:  # the drape or tray instead of the white page
            fond = np.array(random.choice(FONDS), np.float32) + np.random.normal(0, 8, (224, 224, 3))
            blanc = (a.min(2) > 225)[..., None]
            a = np.where(blanc, fond, a)
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        im = self.couleur(im)
        if random.random() < 0.4:
            im = im.filter(ImageFilter.GaussianBlur(random.uniform(0.3, 1.8)))
        return torch.from_numpy(np.asarray(im, dtype=np.float32) / 255.0), self.labels[i]


if __name__ == '__main__':
    data, modele, sortie, pas, pont = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]), int(sys.argv[4]), json.loads(Path(sys.argv[5]).read_text())
    sortie.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(0)
    random.seed(0)
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'

    sans = set(sys.argv[6].split(',')) if len(sys.argv) > 6 else set()
    photos = [r for r in json.loads((data / 'index.json').read_text()) if r['split'] == 'train' and r['ds'] != 'jocelyn' and etiquette(r) not in sans]
    dessins = []
    for code in sorted(json.loads((ICI / 'dessins.json').read_text(encoding='utf-8'))):
        f = ICI / 'dessins' / f'{code}.png'
        w, h = Image.open(f).size
        dessins.append({'f': str(f), 'ds': 'holtex', 'cls': code, 'box': [0, 0, w, h], 'dessin': True})
    lab_de = lambda r: 'code:' + r['cls'] if r.get('dessin') else ('code:' + pont[f"{r['ds']}/{r['cls']}"] if f"{r['ds']}/{r['cls']}" in pont else etiquette(r))
    items = photos + dessins
    noms = sorted({lab_de(r) for r in items})
    lab = [noms.index(lab_de(r)) for r in items]
    lies = sorted({lab_de(r) for r in photos if lab_de(r).startswith('code:')})
    print(len(photos), 'photos,', len(dessins), 'drawings,', len(noms), 'labels; photos linked to a drawing:', lies, flush=True)

    # Half photos (balanced by type then dataset, as entrainer.py), half drawings.
    par = {}
    for r, l in zip(photos, lab):
        par[(l, r['ds'])] = par.get((l, r['ds']), 0) + 1
    n_ds = {l: sum(1 for (m, _) in par if m == l) for l in set(lab[:len(photos)])}
    wp = np.array([1.0 / (n_ds[l] * par[(l, r['ds'])]) for r, l in zip(photos, lab)])
    poids = torch.tensor(np.concatenate([0.5 * wp / wp.sum(), np.full(len(dessins), 0.5 / len(dessins))]), dtype=torch.double)
    B = 48
    flux = DataLoader(AvecDessins(data, items, lab, True), batch_size=B, sampler=WeightedRandomSampler(poids, pas * B, replacement=True),
                      num_workers=2, persistent_workers=True, drop_last=True, pin_memory=dev == 'cuda')

    g = Graphe(modele).to(dev)
    geler(g)
    W = torch.nn.Parameter(torch.randn(len(noms), 1024, device=dev) * 0.01)
    opt = torch.optim.AdamW([{'params': [p for p in g.p.values() if p.requires_grad], 'lr': 1e-4, 'weight_decay': 1e-5},
                             {'params': [W], 'lr': 3e-3, 'weight_decay': 0.0}])
    base = [gr['lr'] for gr in opt.param_groups]
    S, M = 20.0, 0.25
    t0 = time.time()
    g.train()
    for step, (x, y) in enumerate(flux, 1):
        x, y = x.to(dev, non_blocking=True), y.to(dev, non_blocking=True)
        f = (1.0 if step > 200 else step / 200) * 0.5 * (1 + math.cos(math.pi * min(step, pas) / pas))
        for gr, b in zip(opt.param_groups, base):
            gr['lr'] = b * max(f, 0.02)
        cos = F.normalize(g(x), dim=1) @ F.normalize(W, dim=1).T
        perte = F.cross_entropy(S * (cos - M * F.one_hot(y, len(noms))), y, label_smoothing=0.1)
        opt.zero_grad(set_to_none=True)
        perte.backward()
        opt.step()
        if step % 50 == 0 or step == 1:
            print(f'{step}/{pas} loss {perte.item():.3f} acc {(cos.argmax(1) == y).float().mean().item():.2f} {(time.time() - t0) / step:.2f}s/step', flush=True)
        if step % 500 == 0 or step == pas:
            g.ecrire(sortie / 'modele')
    print('done', time.time() - t0, flush=True)
