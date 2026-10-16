"""Drawings next to the hospital's own photos: do they get in the way?

Mendeley protocol A (k photos learned per instrument, the rest recognised), each test
instrument under its catalogue code, plus one print per catalogue drawing for all the
others. Right = the first proposal is the photo's own instrument. A drawing's score can
be lowered by `delta` so that a learned photo wins a near tie.
usage: python eval_mixte.py <train data dir> <model dir> [k]
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).parent))
from evaluer import JOC, empreintes  # noqa: E402
from eval_dessins import dessin  # noqa: E402
from graphe import Graphe, empreinte  # noqa: E402

ICI = Path(__file__).parent
CODE = {'Episiotomy Scissors': 'INS-CIS-EPI', 'Forceps': 'INS-PIN-ANA', 'Hemostat': 'INS-PIN-HAL', 'Mayo': 'INS-CIS-MAY',
        'Scalpel': 'INS-MAN-BIS', 'Stitch Scissors': 'HTX-IC036', 'Syringe': 'SERINGUE'}

if __name__ == '__main__':
    data, modele = Path(sys.argv[1]), sys.argv[2]
    k = int(sys.argv[3]) if len(sys.argv) > 3 else 10
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    codes = sorted(json.loads((ICI / 'dessins.json').read_text(encoding='utf-8')))
    g = Graphe(modele).eval().to(dev)
    with torch.no_grad():
        D = np.concatenate([empreinte(g, torch.from_numpy(np.stack([dessin(ICI / 'dessins' / f'{c}.png', 'gris') for c in codes[i:i + 64]])).to(dev)).cpu().numpy()
                            for i in range(0, len(codes), 64)])
    del g
    ix = json.loads((data / 'index.json').read_text())
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['cls'] in JOC]
    V = empreintes(data, modele, joc, dev)
    y = np.array([JOC.index(r['cls']) for r in joc])
    num = np.array([r['num'] for r in joc])
    pool, q = np.zeros(len(joc), bool), np.zeros(len(joc), bool)
    for c in range(len(JOC)):
        i = np.where(y == c)[0]
        i = i[np.argsort(num[i])]
        pool[i[:len(i) // 2]] = True
        q[i[len(i) // 2:]] = True
    tous = sorted(set(codes) | set(CODE.values()))
    cible = np.array([tous.index(CODE[JOC[c]]) for c in y[q]])
    dl = np.array([tous.index(c) for c in codes])
    print(f'{modele}, {k} photos learned per test instrument, {len(codes)} drawings')
    for delta in (None, 0.0, 0.05, 0.1, 0.2):
        t1 = []
        for d in range(10):
            rr = np.random.default_rng(d)
            pi = np.concatenate([rr.choice(np.where(pool & (y == c))[0], k, replace=False) for c in range(len(JOC))])
            best = np.full((q.sum(), len(tous)), -np.inf)
            s = V[q] @ V[pi].T
            for c in range(len(JOC)):
                best[:, tous.index(CODE[JOC[c]])] = s[:, y[pi] == c].max(1)
            if delta is not None:
                sd = V[q] @ D.T - delta
                for j, col in enumerate(dl):
                    best[:, col] = np.maximum(best[:, col], sd[:, j])
            t1.append((best.argmax(1) == cible).mean())
        nom = 'photos only' if delta is None else f'+ drawings, score - {delta:.2f}'
        print(f'  {nom:28s} right first {np.mean(t1):.1%}')
