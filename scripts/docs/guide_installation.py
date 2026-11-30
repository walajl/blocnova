"""Guide d'installation : deploy/GUIDE_INSTALLATION.md -> HTML mis en page -> PDF (Chrome).

Le Markdown reste la source (lisible sur le dépôt) ; ce script n'ajoute que la mise en
page, la couverture, la table des matières et le schéma du réseau.

    F:/blocnova-ia/.venv/Scripts/python.exe scripts/docs/guide_installation.py

Sortie : output/pdf/Guide_Installation_BlocNova.{html,pdf}. Demande `markdown` (pip) et
Google Chrome (impression par --print-to-pdf ; numéros de page par @page, Chrome >= 131).
"""
import html
import re
import subprocess
from pathlib import Path

import markdown

RACINE = Path(__file__).resolve().parents[2]
SOURCE = RACINE / "deploy" / "GUIDE_INSTALLATION.md"
SORTIE = RACINE / "output" / "pdf" / "Guide_Installation_BlocNova"
POLICES = RACINE / "node_modules" / "@expo-google-fonts" / "inter"
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
VERSION = "2.5.0"

SCHEMA = """
<figure class="schema">
<svg viewBox="0 0 760 300" role="img" aria-label="Le serveur au centre du réseau de l'hôpital, relié aux PC par câble ou Wi-Fi et aux téléphones par Wi-Fi ; internet seulement le jour de l'installation.">
  <rect x="8" y="8" width="744" height="230" rx="16" fill="#f1f6fa" stroke="#c9d8e8"/>
  <text x="28" y="34" class="cap">Réseau local de l'hôpital</text>
  <g transform="translate(300,70)">
    <rect width="160" height="120" rx="12" fill="#0b3b60"/>
    <text x="80" y="34" class="w b" text-anchor="middle">Serveur BlocNova</text>
    <text x="80" y="58" class="w s" text-anchor="middle">base de données</text>
    <text x="80" y="76" class="w s" text-anchor="middle">application, alertes</text>
    <text x="80" y="94" class="w s" text-anchor="middle">sauvegardes (2e disque)</text>
  </g>
  <g transform="translate(40,80)">
    <rect width="170" height="100" rx="12" fill="#fff" stroke="#144aa6" stroke-width="2"/>
    <text x="85" y="40" class="b" text-anchor="middle">PC du bloc</text>
    <text x="85" y="62" class="s" text-anchor="middle">Chrome ou Edge</text>
    <text x="85" y="80" class="s" text-anchor="middle">https://192.168.1.50</text>
  </g>
  <g transform="translate(550,80)">
    <rect width="170" height="100" rx="12" fill="#fff" stroke="#144aa6" stroke-width="2"/>
    <text x="85" y="40" class="b" text-anchor="middle">Téléphones</text>
    <text x="85" y="62" class="s" text-anchor="middle">application BlocNova</text>
    <text x="85" y="80" class="s" text-anchor="middle">Wi-Fi de l'hôpital</text>
  </g>
  <line x1="210" y1="130" x2="300" y2="130" stroke="#144aa6" stroke-width="3"/>
  <text x="255" y="120" class="s" text-anchor="middle">câble / Wi-Fi</text>
  <line x1="460" y1="130" x2="550" y2="130" stroke="#144aa6" stroke-width="3" stroke-dasharray="7 5"/>
  <text x="505" y="120" class="s" text-anchor="middle">Wi-Fi</text>
  <line x1="380" y1="238" x2="380" y2="268" stroke="#8a97ab" stroke-width="2" stroke-dasharray="4 4"/>
  <text x="380" y="288" class="s g" text-anchor="middle">Internet : seulement le jour de l'installation</text>
</svg>
</figure>
"""


def police(nom: str, fichier: str, poids: int) -> str:
    url = (POLICES / fichier / f"Inter_{fichier}.ttf").as_uri()
    return f"@font-face{{font-family:Inter;src:url('{url}');font-weight:{poids}}}"


CSS = (
    police("Inter", "400Regular", 400)
    + police("Inter", "600SemiBold", 600)
    + police("Inter", "700Bold", 700)
    + """
:root{--navy:#0b3b60;--bleu:#144aa6;--texte:#1b2433;--doux:#3d4a60;--trait:#d9e3ee;--fond:#f1f6fa}
@page{size:A4;margin:20mm 18mm 18mm 18mm;
  @bottom-left{content:"BlocNova · Guide d'installation";font:8pt Inter;color:#3d4a60}
  @bottom-right{content:counter(page) " / " counter(pages);font:8pt Inter;color:#3d4a60}}
@page couverture{margin:0;@bottom-left{content:none}@bottom-right{content:none}}
*{box-sizing:border-box}
body{font-family:Inter,sans-serif;font-size:10pt;line-height:1.55;color:var(--texte);margin:0;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.couverture{page:couverture;height:297mm;display:flex;flex-direction:column;justify-content:space-between;
  background:linear-gradient(160deg,#0b3b60 0%,#0f4c81 100%);color:#fff;padding:32mm 22mm 24mm}
.couverture .marque{font-size:13pt;letter-spacing:.18em;text-transform:uppercase;color:#e3edf9}
.couverture h1{font-size:34pt;line-height:1.15;margin:18mm 0 6mm;color:#fff;border:0}
.couverture .sous{font-size:13pt;color:#e3edf9;max-width:130mm}
.couverture ul{list-style:none;padding:0;margin:0;font-size:10.5pt;color:#e3edf9}
.couverture li{padding:2.2mm 0;border-top:1px solid rgba(255,255,255,.25)}
.couverture .pied{font-size:9pt;color:#e3edf9}
.sommaire{break-after:page}
.sommaire h2{margin-top:0}
.sommaire ol{padding:0;list-style:none;counter-reset:n;columns:1}
.sommaire li{display:flex;align-items:baseline;padding:1.7mm 0;border-bottom:1px solid var(--trait)}
.sommaire a{color:var(--texte);text-decoration:none;flex:1}
h1{display:none}
h2{font-size:16pt;color:var(--navy);margin:9mm 0 3mm;padding-bottom:2mm;border-bottom:2px solid var(--bleu);
  break-after:avoid}
h2.etape{break-before:page}
h3{font-size:11.5pt;color:var(--navy);margin:6mm 0 2mm;break-after:avoid}
p{margin:0 0 3mm}
strong{font-weight:600}
a{color:var(--bleu)}
code{font-family:Consolas,"Courier New",monospace;font-size:9pt;background:var(--fond);border:1px solid var(--trait);
  border-radius:4px;padding:0 1.2mm}
pre{background:#0f1b2d;color:#e6edf6;border-radius:8px;padding:3.5mm 4mm;margin:2mm 0 4mm;white-space:pre-wrap;
  word-break:break-word;break-inside:avoid;font-size:8.6pt;line-height:1.5}
pre code{background:none;border:0;padding:0;color:inherit;font-size:inherit}
table{width:100%;border-collapse:collapse;margin:2mm 0 5mm;font-size:9pt;break-inside:auto}
thead{display:table-header-group}
tr{break-inside:avoid}
th{background:var(--navy);color:#fff;text-align:left;font-weight:600;padding:2mm 2.5mm}
td{padding:2mm 2.5mm;border-bottom:1px solid var(--trait);vertical-align:top}
tbody tr:nth-child(even) td{background:#f7fafd}
blockquote{margin:3mm 0 5mm;padding:3mm 4mm;background:#eaf2fb;border-left:4px solid var(--bleu);border-radius:0 8px 8px 0;
  break-inside:avoid}
blockquote p{margin:0}
blockquote.attention{background:#fdf1e7;border-left-color:#a4400b}
ul,ol{margin:0 0 3mm;padding-left:6mm;break-inside:avoid}
li{margin:1mm 0}
li.case{list-style:none;margin-left:-6mm}
li.case::before{content:"☐";display:inline-block;width:6mm;color:var(--bleu);font-size:11pt}
.schema{margin:2mm 0 5mm;break-inside:avoid}
.schema svg{width:100%;height:auto;font-family:Inter,sans-serif}
.schema .cap{font-size:12px;fill:#3d4a60;font-weight:600;letter-spacing:.04em}
.schema .b{font-size:15px;font-weight:700;fill:#0b3b60}
.schema .s{font-size:12px;fill:#3d4a60}
.schema .w{fill:#fff}
.schema .g{fill:#5b6678}
"""
)


def preparer(md: str) -> str:
    """Python-Markdown veut une ligne vide avant une liste ; le Markdown de GitHub non."""
    lignes, sortie = md.splitlines(), []
    for i, ligne in enumerate(lignes):
        debut_liste = re.match(r"^(- |\d+\. )", ligne)
        precedente = sortie[-1] if sortie else ""
        if debut_liste and precedente.strip() and not re.match(r"^(\s*- |\s*\d+\. |\s+\S)", precedente):
            sortie.append("")
        sortie.append(ligne)
    return "\n".join(sortie)


def construire() -> str:
    md = SOURCE.read_text(encoding="utf-8")
    corps = markdown.markdown(preparer(md), extensions=["tables", "fenced_code", "toc"], output_format="html5")
    corps = corps.replace("<p><!-- schema --></p>", SCHEMA).replace("<!-- schema -->", SCHEMA)
    corps = re.sub(r"<li>\[ \]\s*", '<li class="case">', corps)
    corps = re.sub(r"<blockquote>\s*<p><strong>Attention", '<blockquote class="attention"><p><strong>Attention', corps)
    # Les grandes parties commencent sur une nouvelle page ; les étapes se suivent.
    corps = re.sub(r'<h2 id="([^"]+)">((?:Étape 1.|Étape 6.|Étape 9.|Au quotidien|Annexe A)[^<]*)</h2>',
                   r'<h2 class="etape" id="\1">\2</h2>', corps)
    titres = re.findall(r'<h2[^>]*id="([^"]+)"[^>]*>([^<]+)</h2>', corps)
    sommaire = "".join(f'<li><a href="#{i}">{t}</a></li>' for i, t in titres)
    return f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>BlocNova · Guide d'installation</title>
<style>{CSS}</style></head><body>
<section class="couverture">
  <div><div class="marque">BlocNova</div>
  <h1 style="display:block">Guide d'installation<br>à l'hôpital</h1>
  <p class="sous">De la machine vide au premier patient : serveur, réseau, PC, téléphones,
  comptes, sauvegardes et entretien sur dix ans.</p></div>
  <ul><li>Fonctionne sur le réseau local, sans internet</li>
  <li>Aucune donnée patient ne sort de l'hôpital</li>
  <li>Aucun abonnement, aucune licence</li></ul>
  <div class="pied">Version {VERSION} · Service informatique de l'établissement</div>
</section>
<section class="sommaire"><h2>Sommaire</h2><ol>{sommaire}</ol></section>
{corps}
</body></html>"""


def main() -> None:
    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    page = SORTIE.with_suffix(".html")
    page.write_text(construire(), encoding="utf-8")
    pdf = SORTIE.with_suffix(".pdf")
    subprocess.run([str(CHROME), "--headless", "--disable-gpu", "--no-pdf-header-footer",
                    "--allow-file-access-from-files", f"--print-to-pdf={pdf}", page.as_uri()],
                   check=True, capture_output=True)
    print(pdf, pdf.stat().st_size, "octets")


if __name__ == "__main__":
    main()
