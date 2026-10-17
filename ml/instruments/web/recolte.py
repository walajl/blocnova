"""Free-licence photos of each instrument: Wikimedia Commons and Openverse (Flickr and
others), licences that allow commercial use only (CC0, public domain, CC BY, CC BY-SA).
A result is kept only if its title, tags or description name the instrument's eponym
(or its English name when it has none). Out: candidats.json {code: [{url, ...}]}.
Resumable; polite (one request a second, a User-Agent naming the project).
"""
import json
import os
import re
import subprocess
import time
import unicodedata
import urllib.parse
from pathlib import Path

ICI = Path(os.environ.get('BLOCNOVA_WEB', Path(__file__).parent / 'travail'))  # photos and lists, never committed
NOMS = json.loads((ICI / 'noms.json').read_text(encoding='utf-8'))
UA = 'BlocNovaReferenceBuilder/1.0 (https://github.com/walajl/blocnova)'
LIBRES = re.compile(r'^(cc0|pdm|public domain|cc by(-sa)?( \d\.\d)?|by|by-sa|cc-by(-sa)?(-\d\.\d)?)$', re.I)
VIDES = {'de', 'd', 'du', 'des', 'la', 'le', 'les', 'a', 'pour', 'et', 'en', 'avec', 'sans', 'n', 'us', 'of', 'the', 'with', 'and', 'for'}
GENRES = {'forceps', 'scissors', 'retractor', 'clamp', 'holder', 'needle', 'cannula', 'curette', 'speculum', 'osteotome', 'gouge',
          'mallet', 'hammer', 'probe', 'dilator', 'trocar', 'hook', 'bougie', 'rasp', 'saw', 'stylet', 'spatula', 'mirror', 'scalpel',
          'handle', 'raspatory', 'elevator', 'chisel', 'knife', 'clip', 'tweezers', 'pliers', 'rongeur', 'depressor', 'loop', 'blade'}


def plat(s):
    return ''.join(c for c in unicodedata.normalize('NFD', (s or '').lower()) if unicodedata.category(c) != 'Mn')


def requete(code):
    """(query, words a result must name): the eponym and the kind of instrument in English."""
    from noms import TYPES
    fr = ''.join(c for c in unicodedata.normalize('NFD', NOMS[code]['fr']) if unicodedata.category(c) != 'Mn')
    bas = fr.lower()
    genre = next(((f, e) for f, e in TYPES if bas.startswith(f)), None)
    reste = fr[len(genre[0]):] if genre else fr.split(' ', 1)[-1]
    mots = [w for w in re.split(r"[\s'’()]+", reste) if w and plat(w) not in VIDES]
    eponymes = [w for w in mots if w[0].isupper()]
    en = NOMS[code]['en'] or ''
    if eponymes:
        return ' '.join(eponymes + ([genre[1]] if genre else [])), [plat(e) for e in eponymes]
    if en and any(w in GENRES for w in plat(en).split()) and re.fullmatch(r"[A-Za-z \-']+", en):
        m = [w for w in plat(en).split() if w not in VIDES]
        return en, [max(m, key=len)]
    if genre and mots:
        return ' '.join(mots + [genre[1]]), [plat(max(mots, key=len))]
    return None, []


def get(url):
    r = subprocess.run(['curl', '-sSL', '-A', UA, '--max-time', '40', url], capture_output=True)
    time.sleep(1.0)
    try:
        return json.loads(r.stdout or b'{}')
    except ValueError:  # an HTML error or rate-limit page instead of JSON
        return {}


def commons(q):
    u = ('https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=40'
         '&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=640&gsrsearch=' + urllib.parse.quote(q))
    out = []
    for p in (get(u).get('query') or {}).get('pages', {}).values():
        ii = (p.get('imageinfo') or [{}])[0]
        m = ii.get('extmetadata') or {}
        lic = (m.get('LicenseShortName') or {}).get('value', '')
        if ii.get('mime') not in ('image/jpeg', 'image/png') or not LIBRES.match(lic.strip()):
            continue
        out.append({'src': 'commons', 'url': ii.get('thumburl'), 'page': ii.get('descriptionurl'), 'titre': p.get('title', ''),
                    'texte': re.sub('<[^>]+>', ' ', (m.get('ImageDescription') or {}).get('value', ''))[:400],
                    'auteur': re.sub('<[^>]+>', '', (m.get('Artist') or {}).get('value', ''))[:120], 'licence': lic})
    return out


def openverse(q):
    # Anonymous: 20 searches a minute, 200 a day. One retry after a minute, then stop.
    u = 'https://api.openverse.org/v1/images/?page_size=20&q=' + urllib.parse.quote(q)
    d = get(u)
    if 'results' not in d:
        time.sleep(65)
        d = get(u)
        if 'results' not in d:
            return None
    time.sleep(2.2)
    out = []
    for r in d['results']:
        lic = (r.get('license') or '').lower()
        if lic not in ('cc0', 'pdm', 'by', 'by-sa') or r.get('source') == 'wikimedia':
            continue
        out.append({'src': 'openverse:' + str(r.get('source')), 'url': r.get('url'), 'page': r.get('foreign_landing_url'),
                    'titre': r.get('title') or '', 'texte': ' '.join(t.get('name', '') for t in r.get('tags') or [])[:400],
                    'auteur': r.get('creator') or '', 'licence': f"{lic} {r.get('license_version') or ''}".strip()})
    return out


if __name__ == '__main__':
    f = ICI / 'candidats.json'
    res = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    ov_ok = True
    # The 108 common instruments first: Openverse's daily quota may not reach the rest.
    for i, code in enumerate(sorted(NOMS, key=lambda c: (not c.startswith('INS-'), c))):
        if code in res and ('ov' in res[code] or not ov_ok):
            continue
        q, cles = requete(code)
        if not q:
            res[code] = {'q': None, 'photos': [], 'ov': True}
            continue
        photos = res.get(code, {}).get('photos') or commons(q)
        ov = openverse(q) if ov_ok else None
        if ov is None:
            ov_ok = False
        else:
            photos += ov
        garde = [p for p in photos if any(c in plat(p['titre'] + ' ' + p['texte']) for c in cles)]
        res[code] = {'q': q, 'photos': garde, **({'ov': True} if ov is not None else {})}
        if i % 20 == 0:
            f.write_text(json.dumps(res, ensure_ascii=False), encoding='utf-8')
            print(i, code, q, len(garde), 'openverse ok' if ov_ok else 'openverse paused', flush=True)
    f.write_text(json.dumps(res, ensure_ascii=False), encoding='utf-8')
    n = [len(v['photos']) for v in res.values()]
    print('done:', sum(n), 'photos;', sum(x > 0 for x in n), 'instruments with at least one,', sum(x >= 5 for x in n), 'with 5+,',
          sum(x >= 20 for x in n), 'with 20+')
