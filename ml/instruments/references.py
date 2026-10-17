"""Reference prints for a model: per-photo embeddings in the format build_reference_sql.py
reads ({"refs": [{code, source, v}]}), from the training photos of the datasets whose
licence allows it (never Mendeley, CC BY-ND), and how that reference set does on photos
held out: each instrument, with all the reference instruments in competition. An
instrument right first under 50 % of the time is left out (a confident wrong name is
worse than "not recognised").
usage: python references.py <data dir> <commons dir> <model dir> <out.json>
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

from evaluer import image, kmeans
from graphe import Graphe, empreinte

SOURCES = {
    'lavado': 'Labeled Surgical Tools and Images (Lavado, Kaggle dilavado/labeled-surgical-tools), ODbL 1.0',
    'multiview': 'Surgical Tool Recognition Full Multiview (joonhaim, Hugging Face), MIT',
    'rfst': 'Surgical Tools Dataset (Roboflow surgical-tools/surgical-tools-dataset v2), CC BY 4.0',
    'iq': 'Automated Recognition of Surgical Instruments (Kaggle pepechuycg), CC BY-SA 4.0',
    'sbs': 'surgical tools (Roboflow shibashis/surgical-tools-8pne2 v1), CC BY 4.0',
    'pls': 'plastic surgery instruments (Roboflow surgical-instruments/plastic-surgery-instruments v18), CC BY 4.0',
    'stz': 'Surgical tools (Roboflow surgical-tools-zm293/surgical-tools-isqzi v1), CC BY 4.0',
    'yui': 'instruments (Roboflow yui-o9ay7/instruments-ovmfr v4), CC BY 4.0',
    'siti': 'Identify Surgical Instruments (Roboflow surgical-instrument-tracker-and-identifier-siti v1), CC BY 4.0',
    'astra': 'ASTRA Surgical Instruments (Roboflow astra-juyrg/astra-surgical-instruments-erspj v12), CC BY 4.0',
    'rsi': 'surgical-instruments-rsi (Roboflow s-workspace-wmaw6/surgical-instruments-rsi v6), CC BY 4.0',
}
CODES = {
    ('lavado', 'Straight Mayo Scissor'): 'INS-CIS-MAY', ('lavado', 'Curved Mayo Scissor'): 'INS-CIS-MAY',
    ('lavado', 'Scalpel'): 'INS-MAN-BIS', ('lavado', 'Straight Dissection Clamp'): 'INS-PIN-ANA',
    ('multiview', 'scalpel'): 'INS-MAN-BIS', ('multiview', 'tweezer'): 'INS-PIN-ANA', ('multiview', 'needle_holder'): 'INS-POR-AIG',
    ('rfst', '7 Metzenbaum Scissors'): 'INS-CIS-MET', ('rfst', '9 Metzenbaum Scissors'): 'INS-CIS-MET',
    ('rfst', '8 Babcock Tissue Forceps'): 'INS-PIN-BAB', ('rfst', 'Babcock Tissue Forceps'): 'INS-PIN-BAB',
    ('rfst', '8 Mayo Needle Holder'): 'HTX-IP294', ('rfst', 'Mayo Needle Holder'): 'HTX-IP294',
    ('rfst', 'Allis Tissue Forceps'): 'INS-PIN-ALL', ('rfst', 'Crile Artery Forceps'): 'INS-PIN-CRI',
    ('rfst', 'Curved Mayo Scissors'): 'INS-CIS-MAY', ('rfst', 'DeBakey Dissector'): 'INS-PIN-DBK',
    ('rfst', 'Lahey Forceps'): 'HTX-IP469', ('rfst', 'No.3 BP Handle'): 'INS-MAN-BI3', ('rfst', 'No.4 BP Handle'): 'INS-MAN-BIS',
    ('rfst', 'Sponge Forceps'): 'INS-PIN-FOE',
    ('iq', 'Straight Kelly'): 'INS-PIN-KEL', ('iq', 'Curved Mosquito'): 'INS-PIN-HAL', ('iq', 'Crile Wood'): 'INS-POR-CRW',
    ('iq', 'Grooved director'): 'INS-SON-CAN', ('iq', 'Surgical probe'): 'INS-STY-BOU', ('iq', 'Straight Dissection Clamp'): 'INS-PIN-ANA',
    ('iq', 'Straight Mayo Scissor'): 'INS-CIS-MAY', ('iq', 'Curved Mayo Scissor'): 'INS-CIS-MAY',
    ('iq', 'Scalpel no4'): 'INS-MAN-BIS', ('iq', 'Surgical handle'): 'INS-MAN-BIS',
    ('sbs', 'Alm retractor'): 'HTX-IE111', ('sbs', 'Army navy retractor'): 'HTX-IE341', ('sbs', 'Balfour abdominal retractor'): 'INS-ECA-BAL',
    ('sbs', 'Fergusson mouth gag'): 'HTX-I007', ('sbs', 'Rampley sponge holding forceps'): 'HTX-IP456-6', ('sbs', 'Rib Raspatory'): 'INS-RUG-DOY',
    ('sbs', 'backhaus towel clamp'): 'INS-PIN-BAC', ('sbs', 'bulldog clamp'): 'INS-CLA-BUL', ('sbs', 'davidson scapula retractor'): 'INS-DAV-ECA',
    ('sbs', 'devers abdominalretractor'): 'INS-ECA-DEA', ('sbs', 'senn miller retractor'): 'INS-ECA-SEN', ('sbs', 'Epissiontomy scissor'): 'INS-CIS-EPI',
    ('sbs', 'curved mayo scissor'): 'INS-CIS-MAY', ('sbs', 'straight mayo scissor'): 'INS-CIS-MAY', ('sbs', 'mosquito forceps curved'): 'INS-PIN-HAL',
    ('sbs', 'scalpel handle'): 'INS-MAN-BIS', ('sbs', 'scalpel n-4'): 'INS-MAN-BIS', ('sbs', 'straight dissection clamp'): 'INS-PIN-ANA',
}
from types_instruments import T  # noqa: E402

CODES.update({k: code for k, (_, code) in T.items() if code and k[0] in SOURCES})
JOC = {'Mayo': 'INS-CIS-MAY', 'Scalpel': 'INS-MAN-BIS', 'Forceps': 'INS-PIN-ANA', 'Hemostat': None}


def plein(f):
    return np.asarray(Image.open(f).convert('RGB').resize((224, 224), Image.BICUBIC), dtype=np.float32) / 255.0


if __name__ == '__main__':
    data, commons, modele, sortie = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
    ix = json.loads((data / 'index.json').read_text())
    photos, tests = [], []  # (code, source, array-maker)
    for r in ix:
        k = (r['ds'], r['cls'])
        if k not in CODES:
            continue
        if r['split'] == 'train':
            photos.append((CODES[k], SOURCES[r['ds']], lambda r=r: image(data, r)))
        else:
            tests.append((CODES[k], r['ds'], lambda r=r: image(data, r)))
    for c in json.loads((commons.parent / 'commons_refs.json').read_text(encoding='utf-8')):
        f = commons / (hashlib.md5(c['file'].encode()).hexdigest()[:16] + '.jpg')
        photos.append((c['code'], c['source'], lambda f=f: plein(f)))
    for r in ix:  # web photos kept by eye: one print each, with their own attribution
        if r['ds'] == 'web':
            photos.append((r['cls'], f"{r.get('page')}, {r.get('auteur')}, {r.get('licence')}", lambda r=r: image(data, r)))
    joc = [r for r in ix if r['ds'] == 'jocelyn' and r['split'] == 'test' and JOC.get(r['cls'])]

    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    g = Graphe(modele).eval().to(dev)

    def emb(makers):
        out = []
        with torch.no_grad():
            for i in range(0, len(makers), 64):
                out.append(empreinte(g, torch.from_numpy(np.stack([m() for m in makers[i:i + 64]])).to(dev)).cpu().numpy())
        return np.concatenate(out)

    V = emb([p[2] for p in photos])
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

    def mesure(items, etiquettes, titre):
        # Only instruments that have prints: a test photo of one without can't be right.
        garde_t = [i for i, e in enumerate(etiquettes) if e in codes]
        items, etiquettes = [items[i] for i in garde_t], [etiquettes[i] for i in garde_t]
        Q = emb([t[2] for t in items])
        s = Q @ P.T
        best = np.stack([s[:, L == c].max(1) for c in codes], 1)
        o = np.argsort(-best, 1)
        y = np.array([codes.index(e) for e in etiquettes])
        res = {}
        for code in sorted(set(etiquettes)):
            m = np.array([e == code for e in etiquettes])
            res[code] = (np.mean(o[m, 0] == y[m]), np.mean((o[m, :3] == y[m, None]).any(1)), int(m.sum()))
        print(titre)
        for code, (a, b, n) in res.items():
            print(f'  {code:12s} first {a:4.0%}  top3 {b:4.0%}  ({n} photos)')
        return res

    tenus = mesure(tests, [t[0] for t in tests], 'Held-out photos of the same datasets (all reference instruments in competition):')
    mesure([(JOC[r['cls']], 'jocelyn', lambda r=r: image(data, r)) for r in joc], [JOC[r['cls']] for r in joc],
           'Mendeley held-out photos (another source):')
    # Under 50 %, or measured on fewer than 10 photos (too few to say).
    faibles = {c for c, (a, _, n) in tenus.items() if a < 0.5 or n < 10}
    # An instrument ships a reference only once measured: on held-out photos above, or as one
    # of the Commons instruments measured in 1.2 (leave-one-out, 50 % and more).
    commons = {c['code'] for c in json.loads((commons.parent / 'commons_refs.json').read_text(encoding='utf-8'))}
    mesures = (set(tenus) | commons) - faibles
    garde = [(p, v) for p, v in zip(photos, V) if p[0] in mesures]
    json.dump({'refs': [{'code': p[0], 'source': p[1], 'v': [round(float(x), 5) for x in v]} for p, v in garde]},
              open(sortie, 'w', encoding='utf-8'))
    print(len(codes), 'instruments with photos;', 'left out (under 50 %, under 10 test photos, or never measured):', sorted(str(c) for c in set(codes) - mesures),
          '; written:', len({p[0] for p, _ in garde}), 'instruments')
