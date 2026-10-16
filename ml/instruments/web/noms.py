"""A search name in English for each of the 570 instruments.

Holtex articles: the catalogue prints the English name right under the French one (read
by OCR). Common instruments: the eponym plus the English word for the kind of instrument.
Out: noms.json {code: {"fr": libelle, "en": search name}}.
"""
import json
import os
import re
import unicodedata
from pathlib import Path

H = Path(os.environ.get('BLOCNOVA_HOLTEX', Path(__file__).parents[1] / 'catalogue'))
ICI = Path(os.environ.get('BLOCNOVA_WEB', Path(__file__).parent / 'travail'))
LIB = dict(l.split('|', 1) for l in (H / 'instruments.txt').read_text(encoding='utf-8').splitlines() if '|' in l)
OCR = json.loads((H / 'ocr.json').read_text(encoding='utf-8'))
DES = json.loads((H / 'dessins.json').read_text(encoding='utf-8'))

TYPES = [  # French kind -> English kind, longest first
    ('manche de bistouri', 'scalpel handle'), ('porte-aiguille', 'needle holder'), ('pince a champ', 'towel clamp'),
    ('pince hemostatique', 'hemostatic forceps'), ('pince a dissection', 'dissecting forceps'), ('pince a disseq', 'dissecting forceps'),
    ('ciseaux', 'scissors'), ('ecarteur', 'retractor'), ('pince', 'forceps'), ('clamp', 'clamp'), ('canule', 'cannula'),
    ('curette', 'curette'), ('rugine', 'raspatory'), ('valve', 'retractor'), ('speculum', 'speculum'), ('davier', 'bone holding forceps'),
    ('osteotome', 'osteotome'), ('gouge', 'gouge'), ('maillet', 'mallet'), ('marteau', 'hammer'), ('sonde', 'probe'),
    ('dilatateur', 'dilator'), ('trocart', 'trocar'), ('aiguille', 'needle'), ('crochet', 'hook'), ('bougie', 'bougie'),
    ('rape', 'rasp'), ('scie', 'saw'), ('stylet', 'stylet'), ('spatule', 'spatula'), ('miroir', 'mirror'), ('bistouri', 'scalpel'),
]
VIDES = {'de', 'd', 'du', 'des', 'la', 'le', 'les', 'a', 'pour', 'et', 'en', 'avec', 'sans', 'n'}


def plat(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def anglais_ocr(code):
    """The OCR line just under the article's French name, on its page."""
    d = DES.get(code)
    if not d or not d.get('nom_lu'):
        return None
    lignes = OCR[str(d['page'])]
    for b, t, _ in lignes:
        if t.strip() == d['nom_lu'].strip():
            x0, y0 = min(p[0] for p in b), sum(p[1] for p in b) / 4
            dessous = [(sum(p[1] for p in bb) / 4 - y0, tt) for bb, tt, _ in lignes
                       if 0 < sum(p[1] for p in bb) / 4 - y0 < 30 and abs(min(p[0] for p in bb) - x0) < 25]
            if dessous:
                en = min(dessous)[1]
                return re.sub(r'([a-z])([A-Z])', r'\1 \2', en).strip()  # "KocherForceps" -> "Kocher Forceps"
    return None


def anglais_regle(libelle):
    p = plat(libelle.lower())
    genre = next((en for fr, en in TYPES if p.startswith(fr)), None)
    eponymes = [m for m in re.findall(r"[A-Z][\w\-]+", plat(libelle)) if m.lower() not in VIDES][1:]  # skip the leading kind word
    if not genre:
        return None
    return ' '.join(eponymes + [genre]) if eponymes else genre


if __name__ == '__main__':
    out = {}
    for code, lib in sorted(LIB.items()):
        en = anglais_ocr(code) or anglais_regle(lib)
        out[code] = {'fr': lib, 'en': en}
    ICI.mkdir(parents=True, exist_ok=True)
    (ICI / 'noms.json').write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding='utf-8')
    sans = [c for c, v in out.items() if not v['en']]
    print(len(out), 'instruments,', len(out) - len(sans), 'with an English search name')
    for c in list(out)[:5] + ['INS-PIN-KOC', 'INS-CIS-MET', 'HTX-IP469', 'HTX-IE341', 'INS-ECA-RIC']:
        print(c, out[c])
