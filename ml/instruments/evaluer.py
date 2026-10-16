"""Measures a model the way the app uses it (max cosine per instrument, proposer/confiance).

A. Hospital scenario, Mendeley SURGICAL TOOLS (never trained on): k photos per instrument
   learned from the first half of each class, the second half recognised (whole photos,
   as PhotoIA sends them). 7 instruments, 3 of them types the training never saw.
B. Out of the box: prints from the training sets (10 k-means prints per type), Mendeley
   photos recognised among all the types.
C. Held-out photos of the training sets themselves.
usage: python evaluer.py <data dir> <model dir> [<model dir> ...]
"""
import json
import random
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from entrainer import etiquette
from graphe import Graphe, empreinte

JOC = ['Episiotomy Scissors', 'Forceps', 'Hemostat', 'Mayo', 'Scalpel', 'Stitch Scissors', 'Syringe']
VERS_JOC = {'scalpel': 'Scalpel', 'forceps': 'Forceps', 'hemostat': 'Hemostat', 'ciseaux droits': 'Mayo', 'ciseaux courbes': 'Mayo'}
SEUIL_INCONNU, SEUIL_PROBABLE, MARGE = 0.3, 0.55, 0.05


def image(data, r):
    im = Image.open(data / r['f']).convert('RGB')
    if r['ds'] != 'jocelyn':
        x0, y0, x1, y1 = r['box']
        m = 0.06 * max(x1 - x0, y1 - y0)
        im = im.crop([round(max(0, x0 - m)), round(max(0, y0 - m)), round(min(im.width, x1 + m)), round(min(im.height, y1 + m))])
    return np.asarray(im.resize((224, 224), Image.BICUBIC), dtype=np.float32) / 255.0


def empreintes(data, modele, items, dev):
    # One cache per list of photos: a changed dataset recomputes, never reuses.
    import hashlib
    cle = hashlib.md5('|'.join(r['f'] for r in items).encode()).hexdigest()[:12]
    cache = Path(modele) / f'eval_cache4_{cle}.npy'
    if cache.exists():
        return np.load(cache)
    g = Graphe(modele).eval().to(dev)
    out = []
    with torch.no_grad():
        for i in range(0, len(items), 64):
            x = torch.from_numpy(np.stack([image(data, r) for r in items[i:i + 64]])).to(dev)
            out.append(empreinte(g, x).cpu().numpy())
    v = np.concatenate(out)
    np.save(cache, v)
    return v


def kmeans(x, k, it=30):
    rng = np.random.default_rng(0)
    if len(x) <= k:
        return x
    c = x[rng.choice(len(x), k, replace=False)]
    for _ in range(it):
        a = (x @ c.T).argmax(1)
        c = np.stack([x[a == j].mean(0) if (a == j).any() else c[j] for j in range(k)])
        c /= np.linalg.norm(c, axis=1, keepdims=True)
    return c


def proposer(q, P, lab, n_lab):
    """Best print per instrument, instruments sorted by it (reconnaissance.ts)."""
    s = q @ P.T
    best = np.full((len(q), n_lab), -np.inf)
    for j in range(n_lab):
        m = lab == j
        if m.any():
            best[:, j] = s[:, m].max(1)
    return best


def bilan(best, y):
    o = np.argsort(-best, 1)
    top1 = o[:, 0] == y
    top3 = (o[:, :3] == y[:, None]).any(1)
    s = np.take_along_axis(best, o[:, :2], 1)
    prob = (s[:, 0] >= SEUIL_PROBABLE) & (s[:, 0] - s[:, 1] >= MARGE)
    return top1, top3, prob


if __name__ == '__main__':
    data = Path(sys.argv[1])
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    ix = json.loads((data / 'index.json').read_text())
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['cls'] in JOC]
    rng = random.Random(0)
    ref = []
    par = {}
    for r in ix:
        if r['ds'] != 'jocelyn' and r['split'] == 'train':
            par.setdefault(etiquette(r), []).append(r)
    for k in sorted(par):
        ref += rng.sample(par[k], min(300, len(par[k])))
    test = [r for r in ix if r['ds'] != 'jocelyn' and r['split'] == 'test']
    items = joc + ref + test

    for modele in sys.argv[2:]:
        V = empreintes(data, modele, items, dev)
        vj, vr, vt = V[:len(joc)], V[len(joc):len(joc) + len(ref)], V[len(joc) + len(ref):]
        print(f'\n=== {modele}')

        # A. learned from the hospital's own photos
        yj = np.array([JOC.index(r['cls']) for r in joc])
        num = np.array([r.get('num', 0) for r in joc])
        pool, quest = np.zeros(len(joc), bool), np.zeros(len(joc), bool)
        for c in range(len(JOC)):
            idx = np.where(yj == c)[0]
            idx = idx[np.argsort(num[idx])]
            pool[idx[:len(idx) // 2]] = True
            quest[idx[len(idx) // 2:]] = True
        for k in (1, 3, 5, 10, 20):
            t1, t3, pr, pc = [], [], [], [[] for _ in JOC]
            for d in range(10):
                rr = np.random.default_rng(d)
                pi = np.concatenate([rr.choice(np.where(pool & (yj == c))[0], k, replace=False) for c in range(len(JOC))])
                best = proposer(vj[quest], vj[pi], yj[pi], len(JOC))
                a, b, p = bilan(best, yj[quest])
                t1.append(a.mean()); t3.append(b.mean()); pr.append((a[p].mean() if p.any() else np.nan, p.mean()))
                for c in range(len(JOC)):
                    pc[c].append(a[yj[quest] == c].mean())
            pr = np.array(pr)
            print(f'A k={k:2d}  top1 {np.mean(t1):.1%}  top3 {np.mean(t3):.1%}  probable: {np.nanmean(pr[:, 0]):.1%} right, on {pr[:, 1].mean():.1%} of photos | '
                  + ' '.join(f'{JOC[c][:8]} {np.mean(pc[c]):.0%}' for c in range(len(JOC))))

        # B. out of the box: prints from the training sets, all types in competition
        noms = sorted(par)
        yr = np.array([noms.index(etiquette(r)) for r in ref])
        P, L = [], []
        for j in range(len(noms)):
            c = kmeans(vr[yr == j], 10)
            P.append(c); L += [j] * len(c)
        P, L = np.concatenate(P), np.array(L)
        best = proposer(vj, P, L, len(noms))
        pred = best.argmax(1)
        lig = []
        for cls in ('Mayo', 'Scalpel', 'Forceps', 'Hemostat'):
            m = np.array([r['cls'] == cls for r in joc])
            ok = np.array([VERS_JOC.get(noms[p]) == cls for p in pred[m]])
            o = np.argsort(-best[m], 1)[:, :3]
            ok3 = np.array([any(VERS_JOC.get(noms[p]) == cls for p in row) for row in o])
            lig.append(f'{cls} {ok.mean():.0%} (top3 {ok3.mean():.0%})')
        print('B out of the box on Mendeley:', ', '.join(lig))

        # C. held-out photos of the training sets
        yt = np.array([noms.index(etiquette(r)) if etiquette(r) in noms else -1 for r in test])
        best = proposer(vt, P, L, len(noms))
        a, _, _ = bilan(best, yt)
        par_ds = {}
        for r, ok in zip(test, a):
            par_ds.setdefault(r['ds'], []).append(ok)
        print('C held-out, same sets:', ', '.join(f'{d} {np.mean(v):.0%} ({len(v)})' for d, v in sorted(par_ds.items())))
