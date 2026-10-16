"""Cuts each instrument drawing out of the catalogue pages and names it by its Holtex code.

In: pages/pNNN.png, ocr.json (ocr.py), instruments.txt (code|libelle from the database).
Out: dessins/<code>.png and dessins.json {code: {page, bbox, partage, dist}}.
"""
import difflib
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ICI = Path(__file__).parent
OCR = json.loads((ICI / (sys.argv[1] if len(sys.argv) > 1 else 'ocr.json')).read_text(encoding='utf-8'))
LIB = dict(l.split('|', 1) for l in (ICI / 'instruments.txt').read_text(encoding='utf-8').splitlines() if '|' in l)
PAR_REF = {}
for code in LIB:
    if code.startswith('HTX-'):
        PAR_REF.setdefault(code[4:].split('-')[0], []).append(code)
# Articles merged on 15/10 into the instrument kept (fusions.json, from the 1.3.1 decisions):
# their drawing belongs to that instrument.
for ancien, garde in json.loads((ICI / 'fusions.json').read_text()).items():
    if garde in LIB and garde not in PAR_REF.setdefault(ancien[4:].split('-')[0], []):
        PAR_REF[ancien[4:].split('-')[0]].append(garde)
# A leading I is often read as 1, l or |; a 1 elsewhere is a digit.
REF = re.compile(r'^([1lI|]?[A-Z]{1,2})\s?([0-9O]{3})')


def proche(a, b):
    return len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1


def plat(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn')


def refs_de_la_page(lignes):
    """[(base ref, centre, French name above it)] for each reference line read."""
    out = []
    for b, t, s in lignes:
        m = REF.match(t.strip())
        if not m:
            continue
        pre = m.group(1).replace('1', 'I').replace('l', 'I').replace('|', 'I')
        ref = pre + m.group(2).replace('O', '0')
        if ref not in PAR_REF and not any(proche(ref, r) for r in PAR_REF):
            continue
        xs, ys = [p[0] for p in b], [p[1] for p in b]
        cx, cy = sum(xs) / 4, sum(ys) / 4
        # The French name: the nearest line above, left-aligned with the reference.
        dessus = [(cy - (sum(p[1] for p in bb) / 4), tt) for bb, tt, _ in lignes
                  if 0 < cy - sum(p[1] for p in bb) / 4 < 90 and abs(min(p[0] for p in bb) - min(xs)) < 40 and not REF.match(tt.strip())]
        nom = ' '.join(tt for _, tt in sorted(dessus, reverse=True)[:1])
        haut = [tt for bb, tt, _ in lignes
                if 0 < cy - sum(p[1] for p in bb) / 4 < 200 and abs(min(p[0] for p in bb) - min(xs)) < 40 and not REF.match(tt.strip())]
        out.append((ref, (cx, cy), nom, (min(xs), min(ys), max(xs), max(ys)), haut))
    return out


def dessins_de_la_page(img, lignes):
    a = np.asarray(img).astype(np.int16)
    h, w = a.shape[:2]
    encre = (255 - a.min(2)) > 40
    for b, _, _ in lignes:  # the text is not a drawing
        xs, ys = [p[0] for p in b], [p[1] for p in b]
        encre[max(0, int(min(ys)) - 3):int(max(ys)) + 4, max(0, int(min(xs)) - 3):int(max(xs)) + 4] = False
    encre[:int(0.065 * h)] = False  # header (logo, section title)
    encre[int(0.955 * h):] = False  # CE mark, page number
    # The page frame: rows and columns mostly inked over the page are its lines.
    for ax in (0, 1):
        pleins = np.where(encre.mean(axis=ax) > 0.45)[0]
        for k in pleins:
            if ax == 0:
                encre[:, max(0, k - 2):k + 3] = False
            else:
                encre[max(0, k - 2):k + 3, :] = False
    # Its rounded corners: a band along the inside of the frame.
    cols = np.where((255 - a.min(2) > 40).mean(axis=0) > 0.45)[0]
    rows = np.where((255 - a.min(2) > 40).mean(axis=1) > 0.45)[0]
    for k in list(cols[:1]) + list(cols[-1:]):
        encre[:, max(0, k - 25):k + 26] = False
    for k in list(rows[:1]) + list(rows[-1:]):
        encre[max(0, k - 25):k + 26, :] = False
    lab, n = ndimage.label(ndimage.binary_dilation(encre, iterations=3))
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        bw, bh = x1 - x0, y1 - y0
        if max(bw, bh) < 80 or (encre[sl] & (lab[sl] == i)).sum() < 600:
            continue
        if bw > 0.85 * w or bh > 0.85 * h:  # the page frame
            continue
        out.append((x0, y0, x1, y1))
    return out


def distance(p, r):
    x, y = p
    dx = max(r[0] - x, 0, x - r[2])
    dy = max(r[1] - y, 0, y - r[3])
    return (dx * dx + dy * dy) ** 0.5


if __name__ == '__main__':
    sortie = ICI / 'dessins'
    sortie.mkdir(exist_ok=True)
    index = {}
    for n in sorted(OCR, key=int):
        if int(n) < 6:  # cover and table of contents: small pictures, not the articles
            continue
        lignes = OCR[n]
        refs = refs_de_la_page(lignes)
        if not refs:
            continue
        img = Image.open(ICI / 'pages' / f'p{int(n):03d}.png').convert('RGB')
        dess = dessins_de_la_page(img, lignes)
        blanc = img.copy()
        from PIL import ImageDraw
        dr = ImageDraw.Draw(blanc)
        for b, _, _ in lignes:
            xs, ys = [p[0] for p in b], [p[1] for p in b]
            dr.rectangle([min(xs) - 3, min(ys) - 3, max(xs) + 3, max(ys) + 3], fill='white')
        if not dess:
            continue
        # One block per base reference (several lengths share one drawing), and its
        # instrument decided first: only an article we can name competes for a drawing.
        blocs = {}
        lignes_bloc = {}
        for ref, c, nom, box, haut in refs:
            blocs.setdefault(ref, (c, nom))
            lignes_bloc.setdefault(ref, haut)
        codes_page = {}
        for ref, (c, nom) in blocs.items():
            sim = lambda cd, nom=nom: difflib.SequenceMatcher(None, plat(LIB[cd]), plat(nom)).ratio()
            pris = set(index) | set(codes_page.values())
            exacts = [cd for cd in PAR_REF.get(ref, []) if cd not in pris]
            proches = [cd for r in PAR_REF if proche(ref, r) for cd in PAR_REF[r] if cd not in pris]
            base = [cd for cd in LIB if cd.startswith('INS-') and cd not in pris]
            if exacts:
                codes_page[ref] = max(exacts, key=sim)
            elif proches and sim(max(proches, key=sim)) >= 0.55:  # the 1.3.0 import misread one character
                codes_page[ref] = max(proches, key=sim)
            elif base:  # a common instrument never linked to Holtex: its name, on any line of the block
                meilleur = max(((difflib.SequenceMatcher(None, plat(LIB[cd]), plat(l)).ratio(), cd) for l in lignes_bloc[ref] for cd in base), default=(0, None))
                if meilleur[0] >= 0.85:
                    codes_page[ref] = meilleur[1]
        blocs = {r: v for r, v in blocs.items() if r in codes_page}
        if not blocs:
            continue
        # Each article its own drawing, the pairing of least total distance (a name sits
        # beside its drawing, left or right, so nearest-first can swap neighbours); the
        # jaw-detail insets are small and cost more.
        from scipy.optimize import linear_sum_assignment
        refs_b = list(blocs)
        aires = [(d[2] - d[0]) * (d[3] - d[1]) for d in dess]
        cout = np.array([[distance(blocs[r][0], d) + 300 * (1 - (a / max(aires)) ** 0.5) for d, a in zip(dess, aires)] for r in refs_b])
        attribue = {}
        for i, k in zip(*linear_sum_assignment(cout)):
            attribue[refs_b[i]] = (int(k), distance(blocs[refs_b[i]][0], dess[k]), False)
        for ref, (c, _) in blocs.items():
            if ref not in attribue:
                k = min(range(len(dess)), key=lambda j: distance(c, dess[j]))
                attribue[ref] = (k, distance(c, dess[k]), True)
        for ref, (k, dist, partage) in attribue.items():
            code = codes_page[ref]
            if code in index:
                continue
            x0, y0, x1, y1 = dess[k]
            m = 6
            blanc.crop((max(0, x0 - m), max(0, y0 - m), x1 + m, y1 + m)).save(sortie / f'{code}.png')
            index[code] = {'page': int(n), 'bbox': [int(x0), int(y0), int(x1), int(y1)], 'partage': partage, 'dist': round(dist), 'nom_lu': blocs[ref][1],
                           'part': round(((x1 - x0) * (y1 - y0) / max(aires)) ** 0.5, 2)}
    (ICI / 'dessins.json').write_text(json.dumps(index, ensure_ascii=False, indent=0), encoding='utf-8')
    print(len(index), 'of', len(LIB), 'instruments have a drawing;', sum(v['partage'] for v in index.values()), 'shared')
    manque = sorted(c for c in set(LIB) - set(index) if c.startswith('HTX-'))
    print('missing', len(manque), manque[:40])
