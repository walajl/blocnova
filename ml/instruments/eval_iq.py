"""The hospital scenario on a source kept out of training: the kit photos of « Automated
Recognition of Surgical Instruments » (10 instruments laid out per photo, cropped like the
tray scan). k crops learned per instrument from the first half of the photos, the second
half recognised, best print per instrument (proposer). Also Mendeley's held-out 20 %.
usage: python eval_iq.py <data dir> <model dir> [<model dir> ...]
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import torch

from evaluer import bilan, empreintes, proposer


def protocole(V, items, titre):
    noms = sorted({r['cls'] for r in items})
    y = np.array([noms.index(r['cls']) for r in items])
    num = np.array([int(re.sub(r'\D', '', r['src'].split('/')[-1].split('_')[0]) or 0) for r in items])
    # First half of each instrument's photos learned, second half recognised.
    pool = np.zeros(len(items), bool)
    for c in range(len(noms)):
        i = np.where(y == c)[0]
        pool[i[np.argsort(num[i], kind='stable')[:len(i) // 2]]] = True
    q = ~pool
    for k in (3, 5, 10):
        t1, t3, par = [], [], [[] for _ in noms]
        for d in range(10):
            rr = np.random.default_rng(d)
            ok = [c for c in range(len(noms)) if (pool & (y == c)).sum() >= k]
            pi = np.concatenate([rr.choice(np.where(pool & (y == c))[0], k, replace=False) for c in ok])
            m = q & np.isin(y, ok)
            best = proposer(V[m], V[pi], y[pi], len(noms))
            a, b, _ = bilan(best, y[m])
            t1.append(a.mean()); t3.append(b.mean())
            for c in ok:
                par[c].append(a[y[m] == c].mean())
        print(f'  {titre} k={k:2d}  first {np.mean(t1):.1%}  top3 {np.mean(t3):.1%} | '
              + ' '.join(f'{n[:10]} {np.mean(p):.0%}' for n, p in zip(noms, par) if p))


if __name__ == '__main__':
    data = Path(sys.argv[1])
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    ix = json.loads((data / 'index.json').read_text())
    iq = [r for r in ix if r['ds'] == 'iq']
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['split'] == 'test' and r['cls'] != 'Overlapping']
    rfst = [r for r in ix if r['ds'] == 'rfst' and r['split'] == 'test']
    for modele in sys.argv[2:]:
        print('===', modele)
        protocole(empreintes(data, modele, iq, dev), iq, 'kit photos (never trained on)')
        protocole(empreintes(data, modele, joc, dev), joc, 'Mendeley held-out 20 %')
        if rfst:
            protocole(empreintes(data, modele, rfst, dev), rfst, 'Roboflow surgical-tools test split')
        # The six Roboflow sets of 17/10, together: each instrument type under its shared label.
        from entrainer import etiquette
        neufs = [dict(r, cls=etiquette(r)) for r in ix if r['ds'] in ('pls', 'stz', 'yui', 'siti', 'astra', 'rsi') and r['split'] == 'test']
        if neufs:
            protocole(empreintes(data, modele, neufs, dev), neufs, 'six Roboflow sets of 17/10, test splits')
