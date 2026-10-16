"""Can a catalogue drawing stand in for photos of its instrument?

Prints: one per drawing (dessins.json), computed like the app's (4 views, length 1).
Queries: Mendeley SURGICAL TOOLS photos (never trained on), whole photos.
A query is right when the first drawing proposed is one of its family (e.g. any pair of
Mayo scissors for a Mayo photo); also the top 3 / 5 / 10, against chance.
usage: python eval_dessins.py <train data dir> <model dir> [couleur|gris]
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import torch
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from evaluer import JOC, empreintes  # noqa: E402
from graphe import Graphe, empreinte  # noqa: E402

ICI = Path(__file__).parent
FAMILLES = {
    'Mayo': r'^ciseaux.*mayo',
    'Scalpel': r'^manche.*bistouri',
    'Forceps': r'^pince (a |de )?dissect|^pince anatomique|^pince a disseq|^pince a griffes',
    'Hemostat': r'^pince.*(hemostat|kelly|halsted|crile|pean|kocher|rochester|mosquito|moustique)',
    'Episiotomy Scissors': r'episiotom',
    'Stitch Scissors': r'^ciseaux.*(a fils|spencer|ligature)',
}


def plat(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn')


def dessin(f, mode):
    im = Image.open(f).convert('L' if mode == 'gris' else 'RGB').convert('RGB')
    return np.asarray(im.resize((224, 224), Image.BICUBIC), dtype=np.float32) / 255.0


if __name__ == '__main__':
    data, modele = Path(sys.argv[1]), sys.argv[2]
    mode = sys.argv[3] if len(sys.argv) > 3 else 'gris'
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    lib = dict(l.split('|', 1) for l in (ICI / 'instruments.txt').read_text(encoding='utf-8').splitlines() if '|' in l)
    codes = sorted(json.loads((ICI / 'dessins.json').read_text(encoding='utf-8')))
    g = Graphe(modele).eval().to(dev)
    D = []
    with torch.no_grad():
        for i in range(0, len(codes), 64):
            x = torch.from_numpy(np.stack([dessin(ICI / 'dessins' / f'{c}.png', mode) for c in codes[i:i + 64]])).to(dev)
            D.append(empreinte(g, x).cpu().numpy())
    D = np.concatenate(D)
    ix = json.loads((data / 'index.json').read_text())
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['cls'] in JOC]
    Q = empreintes(data, modele, joc, dev)
    s = Q @ D.T
    ordre = np.argsort(-s, 1)
    print(f'{modele} ({mode}): {len(codes)} drawings')
    for cls, rx in FAMILLES.items():
        fam = np.array([bool(re.search(rx, plat(lib[c]))) for c in codes])
        m = np.array([r['cls'] == cls for r in joc])
        if not fam.any():
            print(f'  {cls:20s} no drawing in its family')
            continue
        hit = fam[ordre[m]]
        rang = hit.argmax(1) + 1
        print(f'  {cls:20s} family of {fam.sum():2d}: first {hit[:, 0].mean():5.1%}  top3 {hit[:, :3].any(1).mean():5.1%}  '
              f'top5 {hit[:, :5].any(1).mean():5.1%}  top10 {hit[:, :10].any(1).mean():5.1%}  '
              f'(chance first {fam.mean():.1%}, top10 {1 - (1 - fam.mean()) ** 10:.0%})  median rank {int(np.median(rang))}')
