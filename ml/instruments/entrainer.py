"""Fine-tunes the app's MobileNetV3-Small on photos of surgical instruments.

The network keeps its graph and its 1 024-number output; only its weights learn, so
the result replaces public/models/mobilenet-v3-small as is. Training signal: a cosine
classifier with a margin (CosFace) over instrument types, the same type pooled across
datasets (a scalpel is a scalpel whatever the camera), class-balanced batches,
augmentation for what a hospital photo varies in (framing, orientation, light, colour).
The Mendeley set never enters training: it is the independent test.
usage: python entrainer.py <data dir> <model dir> <out dir> [steps]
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
from PIL import Image, ImageFilter
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
from torchvision.transforms import v2

from graphe import Graphe

# The same instrument type in several datasets: one label.
FUSION = {
    'scalpel': ['pratap/Scalpel', 'scrub/bisturi', 'lavado/Scalpel', 'multiview/scalpel'],
    'forceps': ['pratap/Forceps', 'scrub/pinzas', 'lavado/Straight Dissection Clamp', 'multiview/tweezer'],
    'hemostat': ['pratap/Hemostat', 'multiview/clamp'],
    'ciseaux droits': ['lavado/Straight Mayo Scissor', 'scrub/tijeras_rectas'],
    'ciseaux courbes': ['lavado/Curved Mayo Scissor', 'scrub/tijeras_curvas'],
}
ETIQUETTE = {src: lab for lab, srcs in FUSION.items() for src in srcs}
GELES = ('MobilenetV3/Conv/', 'MobilenetV3/expanded_conv/', 'MobilenetV3/expanded_conv_1/', 'MobilenetV3/expanded_conv_2/')


def etiquette(r):
    k = f"{r['ds']}/{r['cls']}"
    return ETIQUETTE.get(k, k)


class Photos(Dataset):
    def __init__(self, racine, items, labels, augmenter):
        self.racine, self.items, self.labels, self.aug = Path(racine), items, labels, augmenter
        self.couleur = v2.ColorJitter(0.35, 0.35, 0.35, 0.05)

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        r = self.items[i]
        im = Image.open(self.racine / r['f']).convert('RGB')
        x0, y0, x1, y1 = r['box']
        t = max(x1 - x0, y1 - y0)
        if self.aug:
            # A photo of one instrument alone: sometimes the whole shot, instrument small.
            m = random.uniform(0.0, 1.5 if r.get('contexte') and random.random() < 0.5 else 0.12) * t
            j = [random.uniform(-0.03, 0.03) * t for _ in range(4)]
            c = (x0 - m + j[0], y0 - m + j[1], x1 + m + j[2], y1 + m + j[3])
        else:
            m = 0.06 * t  # the app's margin (decoupage.ts)
            c = (x0 - m, y0 - m, x1 + m, y1 + m)
        c = (max(0, c[0]), max(0, c[1]), min(im.width, c[2]), min(im.height, c[3]))
        im = im.crop([round(v) for v in c])
        if self.aug:
            if random.random() < 0.5:
                im = im.transpose(Image.FLIP_LEFT_RIGHT)
            im = im.rotate(90 * random.randrange(4), expand=True)
            if random.random() < 0.3:
                im = im.rotate(random.uniform(-20, 20), resample=Image.BILINEAR, expand=False, fillcolor=tuple(np.asarray(im).reshape(-1, 3).mean(0).astype(int)))
        # The app stretches the zone to 224 x 224 (canvas drawImage), aspect not kept.
        im = im.resize((224, 224), Image.BICUBIC)
        if self.aug:
            im = self.couleur(im)
            if random.random() < 0.3:
                im = im.convert('L').convert('RGB')
            if random.random() < 0.2:
                im = im.filter(ImageFilter.GaussianBlur(random.uniform(0.3, 1.5)))
        x = torch.from_numpy(np.asarray(im, dtype=np.float32) / 255.0)
        return x, self.labels[i]


def geler(g):
    """Freezes the first layers (generic edges and textures, and most of the compute)."""
    consommateur = {}
    for n in g.noeuds.values():
        for e in n.get('input', []):
            consommateur.setdefault(e.split(':')[0], n['name'])
    n_geles = 0
    for nom, k in g.cle.items():
        if any(p in consommateur.get(nom, '') for p in GELES):
            g.p[k].requires_grad_(False)
            n_geles += g.p[k].numel()
    return n_geles


if __name__ == '__main__':
    data, modele, sortie = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    pas = int(sys.argv[4]) if len(sys.argv) > 4 else 3000
    sortie.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(0)
    random.seed(0)
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    torch.set_num_threads(8)

    items = [r for r in json.loads((data / 'index.json').read_text()) if r['split'] == 'train' and r['ds'] != 'jocelyn']
    noms = sorted({etiquette(r) for r in items})
    lab = [noms.index(etiquette(r)) for r in items]
    compte = np.bincount(lab)
    print(len(items), 'photos', len(noms), 'types:', ', '.join(f'{n} {c}' for n, c in zip(noms, compte)), flush=True)

    B = 48
    # Each type as often as any other, and within a type each dataset as often as any
    # other: the few hospital-like photos weigh as much as thousands of robot frames.
    par_ds = {}
    for r, l in zip(items, lab):
        par_ds[(l, r['ds'])] = par_ds.get((l, r['ds']), 0) + 1
    n_ds = {l: sum(1 for (m, _) in par_ds if m == l) for l in set(lab)}
    poids = torch.tensor([1.0 / (n_ds[l] * par_ds[(l, r['ds'])]) for r, l in zip(items, lab)], dtype=torch.double)
    flux = DataLoader(Photos(data, items, lab, True), batch_size=B, sampler=WeightedRandomSampler(poids, pas * B, replacement=True),
                      num_workers=3, persistent_workers=True, drop_last=True, pin_memory=dev == 'cuda')

    g = Graphe(modele).to(dev)
    print('frozen', geler(g), 'of', sum(p.numel() for p in g.p.values()), 'weights', flush=True)
    W = torch.nn.Parameter(torch.randn(len(noms), 1024, device=dev) * 0.01)
    entraines = [p for p in g.p.values() if p.requires_grad]
    opt = torch.optim.AdamW([{'params': entraines, 'lr': 1e-4, 'weight_decay': 1e-5}, {'params': [W], 'lr': 3e-3, 'weight_decay': 0.0}])
    base = [gr['lr'] for gr in opt.param_groups]
    S, M = 20.0, 0.25

    t0 = time.time()
    g.train()
    for step, (x, y) in enumerate(flux, 1):
        x, y = x.to(dev, non_blocking=True), y.to(dev, non_blocking=True)
        f = 1.0 if step > 200 else step / 200  # warm-up
        f *= 0.5 * (1 + math.cos(math.pi * min(step, pas) / pas))
        for gr, b in zip(opt.param_groups, base):
            gr['lr'] = b * max(f, 0.02)
        e = F.normalize(g(x), dim=1)
        cos = e @ F.normalize(W, dim=1).T
        logits = S * (cos - M * F.one_hot(y, len(noms)))
        perte = F.cross_entropy(logits, y, label_smoothing=0.1)
        opt.zero_grad(set_to_none=True)
        perte.backward()
        opt.step()
        if step % 25 == 0 or step == 1:
            juste = (cos.argmax(1) == y).float().mean().item()
            print(f'{step}/{pas} loss {perte.item():.3f} acc {juste:.2f} {(time.time() - t0) / step:.2f}s/step', flush=True)
        if step % 500 == 0 or step == pas:
            g.ecrire(sortie / 'modele')
            torch.save({'W': W.detach().cpu(), 'noms': noms, 'step': step}, sortie / 'tete.pt')
    print('done', time.time() - t0, flush=True)
