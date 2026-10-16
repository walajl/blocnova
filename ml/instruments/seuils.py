"""Where to put the app's thresholds for a model (confiance(): 'probable' / 'incertaine' /
'inconnue'), measured on the Mendeley protocol A: k prints learned per instrument, one
instrument left unlearned each draw so that its photos show what an unknown looks like.
usage: python seuils.py <data dir> <model dir> [k] [dataset: jocelyn | iq — one the model never trained on]"""
import json
import sys

import numpy as np

from pathlib import Path
from evaluer import JOC, empreintes

data, modele = sys.argv[1], sys.argv[2]
k = int(sys.argv[3]) if len(sys.argv) > 3 else 5
ds = sys.argv[4] if len(sys.argv) > 4 else 'jocelyn'
ix = json.load(open(f'{data}/index.json'))
joc = [r for r in ix if r['ds'] == ds and (r['cls'] in JOC if ds == 'jocelyn' else r['cls'] != 'Surgical handle')]
if ds != 'jocelyn':
    JOC = sorted({r['cls'] for r in joc})
V = empreintes(Path(data), modele, joc, 'cuda' if __import__('torch').cuda.is_available() else 'cpu')
y = np.array([JOC.index(r['cls']) for r in joc])
import re
num = np.array([r.get('num') or int(re.sub(r'\D', '', r['src'].split('/')[-1]) or 0) for r in joc])
pool, q = np.zeros(len(joc), bool), np.zeros(len(joc), bool)
for c in range(len(JOC)):
    i = np.where(y == c)[0]
    i = i[np.argsort(num[i])]
    pool[i[:len(i) // 2]] = True
    q[i[len(i) // 2:]] = True

S1, MG, OK, INC = [], [], [], []
for d in range(20):
    rr = np.random.default_rng(d)
    absent = d % len(JOC)
    appris = [c for c in range(len(JOC)) if c != absent]
    pi = np.concatenate([rr.choice(np.where(pool & (y == c))[0], k, replace=False) for c in appris])
    P, L = V[pi], y[pi]
    s = V[q] @ P.T
    best = np.stack([s[:, L == c].max(1) for c in appris], 1)
    o = np.argsort(-best, 1)
    top = np.take_along_axis(best, o[:, :2], 1)
    S1.append(top[:, 0]); MG.append(top[:, 0] - top[:, 1])
    OK.append(np.array(appris)[o[:, 0]] == y[q]); INC.append(y[q] == absent)
S1, MG, OK, INC = map(np.concatenate, (S1, MG, OK, INC))
conn = ~INC
print(f'{modele} k={k}: right first {OK[conn].mean():.1%} on learned instruments')
print('top score quantiles  right:', np.quantile(S1[conn & OK], [.1, .5, .9]).round(3),
      ' wrong:', np.quantile(S1[conn & ~OK], [.1, .5, .9]).round(3), ' unknown:', np.quantile(S1[INC], [.1, .5, .9]).round(3))
for sp in np.arange(0.40, 0.96, 0.05):
    for mg in (0.02, 0.05, 0.08):
        p = (S1 >= sp) & (MG >= mg)
        if p[conn].sum() == 0:
            continue
        print(f'probable if >= {sp:.2f} & margin >= {mg:.2f}: right {OK[conn & p].mean():.1%}, '
              f'covers {p[conn].mean():.1%} of learned, unknown called probable {p[INC].mean():.1%}')
for si in (0.2, 0.3, 0.4, 0.5, 0.6):
    u = S1 < si
    print(f'inconnue if < {si:.2f}: {u[INC].mean():.1%} of unknowns, {u[conn].mean():.1%} of learned '
          f'(of which right {OK[conn & u].mean() if (conn & u).any() else float("nan"):.1%})')
