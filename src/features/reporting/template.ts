import { esc, fmtDate, fmtDateTime, phaseLabel } from './format';
import type { CompteRenduData } from './types';

const STYLE = `
  @page { size: A4; margin: 18mm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #191c1d; font-size: 11pt; line-height: 1.45; }
  h1 { font-size: 16pt; margin: 0 0 2mm; color: #00513f; letter-spacing: .5px; }
  h2 { font-size: 11pt; margin: 7mm 0 2mm; text-transform: uppercase; letter-spacing: 1px;
       border-bottom: 1px solid #bec9c3; padding-bottom: 1mm; color: #3e4944; }
  .head { border-bottom: 2px solid #00513f; padding-bottom: 3mm; margin-bottom: 4mm; }
  .sub { color: #3e4944; font-size: 9pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 2mm; }
  th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .5px;
       color: #3e4944; border-bottom: 1px solid #bec9c3; padding: 1.5mm 2mm; }
  td { padding: 1.5mm 2mm; border-bottom: 1px solid #edeeef; }
  .mono, td:nth-child(n+2) { font-family: 'Courier New', monospace; }
  .grid { display: flex; flex-wrap: wrap; gap: 4mm 10mm; }
  .f { min-width: 45mm; }
  .f b { display: block; font-size: 8.5pt; color: #3e4944; text-transform: uppercase;
         letter-spacing: .5px; font-weight: normal; }
  .allergy { color: #ba1a1a; font-weight: bold; }
  .sign { margin-top: 10mm; border-top: 1px solid #bec9c3; padding-top: 3mm; font-size: 9.5pt; }
  ul { margin: 2mm 0; padding-left: 5mm; }
`;

const row = (cells: string[]) => '<tr>' + cells.map((c) => `<td>${c}</td>`).join('') + '</tr>';
const field = (label: string, value: string) => `<div class="f"><b>${label}</b>${value}</div>`;

/**
 * Renders the operative report.
 *
 * A pure function of its arguments, deliberately. An operative report is a
 * legal document: the same case must produce the same text every time, and no
 * sentence may appear that was not derived from something recorded. Nothing
 * here reads a clock, a locale, or a random source, so the output is
 * reproducible years later and can be diffed against an earlier copy.
 *
 * This is also why it is a template rather than a language model. A
 * hallucinated sentence in an operative record is a legal liability, and "the
 * model wrote it" is not a defence anyone would accept.
 */
export function renderCompteRendu(
  data: CompteRenduData,
  signedBy: string,
  signedAt: string,
): string {
  const { intervention: i, patient: p, acte, equipe } = data;

  const plateaux = data.plateaux.length
    ? data.plateaux
        .map((b) => row([esc(b.code), esc(b.libelle), fmtDate(b.sterilise_le), esc(b.lot ?? '—')]))
        .join('')
    : row(['—', 'Aucun plateau enregistré', '—', '—']);

  const consommables = data.consommables.length
    ? data.consommables
        .map((c) =>
          row([
            esc(c.libelle),
            String(c.initial),
            c.restant === null ? '—' : String(c.restant),
            c.utilise === null ? '—' : String(c.utilise),
          ]),
        )
        .join('')
    : row(['Aucun consommable déclaré', '—', '—', '—']);

  // Incidents are listed explicitly rather than summarised. "Rien à signaler"
  // has to be a recorded fact, never inferred from an absence of rows.
  const fromChecklists = data.checklists.flatMap((c) => {
    const flags: string[] = [];
    if (c.probleme) flags.push('Problème signalé');
    if (c.alerte_chirurgien) flags.push('Alerte chirurgien');
    if (c.acte_annule) flags.push('Acte annulé');
    return flags.map(
      (f) =>
        `<li>${esc(phaseLabel(c.phase))} — ${esc(f)}` +
        (c.commentaire ? ` : ${esc(c.commentaire)}` : '') +
        '</li>',
    );
  });
  const fromAlerts = data.alertes.map(
    (a) => `<li>${fmtDateTime(a.le)} — ${esc(a.severite)} : ${esc(a.message)}</li>`,
  );
  const incidents = [...fromChecklists, ...fromAlerts];

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><style>${STYLE}</style></head><body>

<div class="head">
  <h1>Compte-rendu opératoire</h1>
  <div class="sub">BlocNova · ${esc(acte.specialite ?? 'Bloc opératoire')} · Réf. ${esc(i.id.slice(0, 8))}</div>
</div>

<h2>Patient</h2>
<div class="grid">
  ${field('Nom', `${esc(p.nom.toUpperCase())} ${esc(p.prenom)}`)}
  ${field('Dossier', `<span class="mono">${esc(p.mrn)}</span>`)}
  ${field('Naissance', `<span class="mono">${fmtDate(p.date_naissance)}</span>`)}
  ${field('Score ASA', `<span class="mono">${i.score_asa ?? '—'}</span>`)}
  ${field(
    'Allergies',
    p.allergies.length
      ? `<span class="allergy">${p.allergies.map(esc).join(' · ')}</span>`
      : 'Aucune connue',
  )}
</div>

<h2>Intervention</h2>
<div class="grid">
  ${field('Acte', `${esc(acte.libelle)} <span class="mono">(${esc(acte.code)})</span>`)}
  ${field('Salle', esc(data.salle ?? '—'))}
  ${field('Début', `<span class="mono">${fmtDateTime(i.debut)}</span>`)}
  ${field('Fin', `<span class="mono">${fmtDateTime(i.fin)}</span>`)}
  ${field('Durée', `<span class="mono">${i.duree_min === null ? '—' : i.duree_min + ' min'}</span>`)}
  ${field('Caractère', i.urgence ? 'Urgence' : 'Programmée')}
  ${field('Position', esc(i.position ?? '—'))}
</div>

<h2>Équipe</h2>
<div class="grid">
  ${field('Chirurgien', esc(equipe.chirurgien ?? '—'))}
  ${field('Instrumentiste', esc(equipe.instrumentiste ?? '—'))}
  ${field('Panseur', esc(equipe.panseur ?? '—'))}
  ${field('Anesthésiste', esc(equipe.anesthesiste ?? '—'))}
</div>

<h2>Traçabilité des plateaux</h2>
<table><thead><tr><th>Code</th><th>Plateau</th><th>Stérilisé le</th><th>Lot</th></tr></thead>
<tbody>${plateaux}</tbody></table>

<h2>Comptage des consommables</h2>
<table><thead><tr><th>Consommable</th><th>Ouvert</th><th>Restant</th><th>Utilisé</th></tr></thead>
<tbody>${consommables}</tbody></table>

<h2>Incidents</h2>
${incidents.length ? `<ul>${incidents.join('')}</ul>` : '<p>Aucun incident consigné.</p>'}

<div class="sign">
  Validé par <b>${esc(signedBy)}</b> le <span class="mono">${fmtDateTime(signedAt)}</span>.<br>
  <span class="sub">Document généré à partir des données enregistrées pendant l'intervention.
  Aucun élément n'a été saisi après coup.</span>
</div>
</body></html>`;
}
