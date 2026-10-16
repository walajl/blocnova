"""SQL that loads each instrument's catalogue drawing into public.instrument_dessins.

In: dessins/<code>.png and dessins.json (dessins.py), minus exclus.json (drawings found
wrong or partial when checked by eye: a misleading picture is worse than none).
Out: an SQL file to run against the hospital's database. The drawings are Holtex's: the file is written outside the
repository and never committed. It replaces every drawing in the table.
usage: python dessins_sql.py <out.sql>
"""
import base64
import io
import json
import sys
from pathlib import Path

from PIL import Image

ICI = Path(__file__).parent
COTE = 320  # longest side: sharp enough beside a name, about 10 KB


if __name__ == '__main__':
    index = json.loads((ICI / 'dessins.json').read_text(encoding='utf-8'))
    exclus = set(json.loads((ICI / 'exclus.json').read_text()))
    lignes = ['begin;', 'delete from public.instrument_dessins;']
    for code, v in sorted(index.items()):
        if code in exclus:
            continue
        im = Image.open(ICI / 'dessins' / f'{code}.png').convert('RGB')
        im.thumbnail((COTE, COTE), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=82, optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode()
        source = f"Catalogue Holtex « Instruments de Chirurgie », page {v['page'] + 1}"
        lignes.append(
            "insert into public.instrument_dessins (instrument_id, mime, contenu, source)\n"
            f"select id, 'image/jpeg', '{b64}', '{source}' from public.instruments where code = '{code}'\n"
            "on conflict (instrument_id) do update set contenu = excluded.contenu, source = excluded.source;")
    lignes.append('commit;')
    Path(sys.argv[1]).write_text('\n'.join(lignes) + '\n', encoding='utf-8')
    print(len(index) - len(exclus & set(index)), 'drawings ->', sys.argv[1])
