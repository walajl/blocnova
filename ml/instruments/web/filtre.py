"""First sort of the web photos, before a look by eye.

Each photo's print (the app's model, 4 views) is compared with the instrument photos of
the training sets (class means): a photo that resembles none of them (a person, a
painting, a diagram, a logo) is set aside. Near-identical photos of one instrument are
kept once. Out: tri.json {code: {gardees: [...], ecartees: [...]}} and sheets tri_<n>.png.
usage: python filtre.py <train data dir> <model dir> [threshold]
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from entrainer import etiquette  # noqa: E402
from evaluer import empreintes, image  # noqa: E402
from graphe import Graphe, empreinte  # noqa: E402

ICI = Path(os.environ.get('BLOCNOVA_WEB', Path(__file__).parent / 'travail'))  # photos and lists, never committed

if __name__ == '__main__':
    data, modele = Path(sys.argv[1]), sys.argv[2]
    seuil = float(sys.argv[3]) if len(sys.argv) > 3 else 0.35
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    ix = json.loads((data / 'index.json').read_text())
    ref = [r for r in ix if r['split'] == 'train' and r['ds'] not in ('jocelyn',)][::4]
    V = empreintes(data, modele, ref, dev)
    noms = sorted({etiquette(r) for r in ref})
    lab = np.array([noms.index(etiquette(r)) for r in ref])
    C = np.stack([V[lab == j].mean(0) for j in range(len(noms))])
    C /= np.linalg.norm(C, axis=1, keepdims=True)

    photos = json.loads((ICI / 'photos.json').read_text(encoding='utf-8'))
    # The search names a surname (Poirier, Bowman, Mathieu): the photo's own text must
    # also say it is an instrument.
    import re, unicodedata
    MOTS = re.compile(r'forcep|scissor|retractor|clamp|needle.?holder|specul|curette|osteotom|rongeur|chisel|scalpel|surgical|surgery|'
                      r'instrument|pince|ciseau|ecarteur|chirurg|bistouri|tenacul|dilat|cannul|trocar|elevator|raspator|gouge|mallet|'
                      r'tweezer|hemostat|haemostat|probe|depressor|clip|saw|hook|osteo|medical|medecin|medicin')
    plat = lambda t: ''.join(c for c in unicodedata.normalize('NFD', (t or '').lower()) if unicodedata.category(c) != 'Mn')
    photos = {c: {h: p for h, p in ph.items() if MOTS.search(plat(p.get('titre', '') + ' ' + p.get('texte', '')))} for c, ph in photos.items()}
    photos = {c: ph for c, ph in photos.items() if ph}
    # Nearest training photo, not class mean: a real instrument photo has a close neighbour.
    Vn = V
    g = Graphe(modele).eval().to(dev)
    tri, fiche = {}, []
    for code, ph in sorted(photos.items()):
        hs = sorted(ph)
        x = np.stack([np.asarray(Image.open(ICI / 'photos' / code / f'{h}.jpg').convert('RGB').resize((224, 224), Image.BICUBIC), np.float32) / 255 for h in hs])
        with torch.no_grad():
            E = empreinte(g, torch.from_numpy(x).to(dev)).cpu().numpy()
        proche = (E @ Vn.T).max(1)
        gardees, ecartees, vus = [], [], []
        for h, e, s in sorted(zip(hs, E, proche), key=lambda t: -t[2]):
            if s < seuil:
                ecartees.append(h)
            elif any(float(e @ v) > 0.97 for v in vus):
                ecartees.append(h)
            else:
                gardees.append(h)
                vus.append(e)
        tri[code] = {'gardees': gardees, 'ecartees': ecartees}
        fiche += [(code, h) for h in gardees]
    (ICI / 'tri.json').write_text(json.dumps(tri, ensure_ascii=False), encoding='utf-8')
    print(sum(len(v['gardees']) for v in tri.values()), 'kept,', sum(len(v['ecartees']) for v in tri.values()), 'set aside,',
          sum(1 for v in tri.values() if v['gardees']), 'instruments with at least one')

    # Sheets for the look by eye: each kept photo with its instrument's name.
    lib = json.loads((ICI / 'noms.json').read_text(encoding='utf-8'))
    f = ImageFont.truetype('arial.ttf', 10)
    T, W, N = 120, 10, 60
    for k0 in range(0, len(fiche), N):
        lot = fiche[k0:k0 + N]
        s = Image.new('RGB', (W * T, ((len(lot) + W - 1) // W) * (T + 28)), 'white')
        d = ImageDraw.Draw(s)
        for k, (code, h) in enumerate(lot):
            im = Image.open(ICI / 'photos' / code / f'{h}.jpg')
            im.thumbnail((T - 4, T - 4))
            x, y = (k % W) * T, (k // W) * (T + 28)
            s.paste(im, (x + 2, y + 2))
            d.text((x + 2, y + T), f'{k0 + k} {lib[code]["fr"][:22]}', fill='black', font=f)
            d.text((x + 2, y + T + 12), code, fill='red', font=f)
        s.save(ICI / f'tri_{k0 // N}.png')
    (ICI / 'fiche.json').write_text(json.dumps(fiche), encoding='utf-8')
