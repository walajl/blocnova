"""Reference prints for a model: per-photo embeddings in the format build_reference_sql.py
reads ({"refs": [{code, source, v}]}), and how that reference set does on the Mendeley
photos (whole photos, the 10 instruments in competition).
usage: python references.py <data dir> <commons dir> <model dir> <out.json>
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from evaluer import image, kmeans
from graphe import Graphe, empreinte

LAVADO = 'Labeled Surgical Tools and Images (Lavado, Kaggle dilavado/labeled-surgical-tools), ODbL 1.0'
MULTIVIEW = 'Surgical Tool Recognition Full Multiview (joonhaim, Hugging Face), MIT'
CODES = {
    ('lavado', 'Straight Mayo Scissor'): 'INS-CIS-MAY', ('lavado', 'Curved Mayo Scissor'): 'INS-CIS-MAY',
    ('lavado', 'Scalpel'): 'INS-MAN-BIS', ('lavado', 'Straight Dissection Clamp'): 'INS-PIN-ANA',
    ('multiview', 'scalpel'): 'INS-MAN-BIS', ('multiview', 'tweezer'): 'INS-PIN-ANA', ('multiview', 'needle_holder'): 'INS-POR-AIG',
}
JOC = {'Mayo': 'INS-CIS-MAY', 'Scalpel': 'INS-MAN-BIS', 'Forceps': 'INS-PIN-ANA'}


def plein(f):
    return np.asarray(Image.open(f).convert('RGB').resize((224, 224), Image.BICUBIC), dtype=np.float32) / 255.0


if __name__ == '__main__':
    data, commons, modele, sortie = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
    ix = json.loads((data / 'index.json').read_text())
    photos = []  # (code, source, array-maker)
    for r in ix:
        k = (r['ds'], r['cls'])
        if r['split'] == 'train' and k in CODES:
            photos.append((CODES[k], LAVADO if r['ds'] == 'lavado' else MULTIVIEW, lambda r=r: image(data, r)))
    for c in json.loads((commons.parent / 'commons_refs.json').read_text(encoding='utf-8')):
        f = commons / (hashlib.md5(c['file'].encode()).hexdigest()[:16] + '.jpg')
        photos.append((c['code'], c['source'], lambda f=f: plein(f)))
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['cls'] in JOC]

    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    g = Graphe(modele).eval().to(dev)
    def emb(makers):
        out = []
        with torch.no_grad():
            for i in range(0, len(makers), 64):
                out.append(empreinte(g, torch.from_numpy(np.stack([m() for m in makers[i:i + 64]])).to(dev)).cpu().numpy())
        return np.concatenate(out)

    V = emb([p[2] for p in photos])
    json.dump({'refs': [{'code': p[0], 'source': p[1], 'v': [round(float(x), 5) for x in v]} for p, v in zip(photos, V)]},
              open(sortie, 'w', encoding='utf-8'))

    # The reference set as the SQL builder makes it: 10 k-means prints per dataset group,
    # one print per Commons photo.
    groupes = {}
    for p, v in zip(photos, V):
        groupes.setdefault((p[0], p[1]), []).append(v)
    P, L = [], []
    for (code, src), vs in groupes.items():
        x = np.array(vs)
        c = kmeans(x, 10) if len(x) > 10 else x
        P.append(c); L += [code] * len(c)
    P, L = np.concatenate(P), np.array(L)
    codes = sorted(set(L))
    Q = emb([lambda r=r: image(data, r) for r in joc])
    s = Q @ P.T
    best = np.stack([s[:, L == c].max(1) for c in codes], 1)
    o = np.argsort(-best, 1)
    y = np.array([codes.index(JOC[r['cls']]) for r in joc])
    for cls, code in JOC.items():
        m = np.array([r['cls'] == cls for r in joc])
        print(f'{modele} reference set on Mendeley {cls}: first {np.mean(o[m, 0] == y[m]):.0%}, top 3 {np.mean((o[m, :3] == y[m, None]).any(1)):.0%}')
    print(len(P), 'prints for', len(codes), 'instruments')
