// A page to print or show the jury: one QR for the site (PC, iPhone), one for the Android
// APK, and the demonstration accounts. The QR codes are drawn here (toqr), nothing is sent
// to a QR service.
//   APK_URL=<EAS artifact link> node scripts/demo/jury-acces.mjs   → output/jury-acces.html
import fs from 'node:fs';
import { toQR } from 'toqr';

const SITE = process.env.SITE_URL ?? 'https://blocnova.vercel.app';
const APK = process.env.APK_URL;
if (!APK) throw new Error('APK_URL manquant (lien de l’APK du profil preview)');

function svg(texte) {
  const cases = toQR(texte);
  const cote = Math.sqrt(cases.length);
  const q = 4;
  let carres = '';
  for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) if (cases[y * cote + x]) carres += `M${x + q} ${y + q}h1v1h-1z`;
  return `<svg viewBox="0 0 ${cote + 2 * q} ${cote + 2 * q}" width="260" height="260" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${carres}" fill="#0b1f3c"/></svg>`;
}

const comptes = [
  ['BN-10001', 'Chef de service'], ['BN-10002', 'Surveillante'], ['BN-10003', 'Chirurgien'],
  ['BN-10004', 'Instrumentiste'], ['BN-10005', 'Panseur'], ['BN-10006', 'Agent de stérilisation'],
  ['BN-10013', 'Résident'],
];

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>BlocNova — essayer l'application</title>
<style>
body{font-family:Segoe UI,Roboto,Arial,sans-serif;color:#0b1f3c;margin:32px;max-width:900px}
h1{margin:0 0 4px}p{margin:4px 0 16px;color:#3d4a60}
.qr{display:flex;gap:40px;flex-wrap:wrap;margin:24px 0}.qr div{text-align:center}
.qr b{display:block;font-size:20px;margin:8px 0 2px}.qr small{color:#3d4a60}
table{border-collapse:collapse;margin-top:8px}td{padding:6px 14px;border-bottom:1px solid #e2ecf5}
td:first-child{font-family:Consolas,monospace;font-size:17px}code{font-size:18px;background:#eef2f8;padding:2px 8px;border-radius:6px}
</style></head><body>
<h1>BlocNova — essayer l'application</h1>
<p>Gestion du bloc opératoire : programme, comptages, stérilisation, traçabilité, alertes en direct.</p>
<div class="qr">
  <div>${svg(SITE)}<b>PC et iPhone</b><small>${SITE}</small><br><small>iPhone : Partager → « Sur l'écran d'accueil »</small></div>
  <div>${svg(APK)}<b>Android</b><small>Télécharger puis installer l'APK</small><br><small>(autoriser l'installation si Android le demande)</small></div>
</div>
<h2>Comptes de démonstration</h2>
<p>Mot de passe pour tous : <code>BlocNova2026!</code> — données fictives, aucun patient réel.</p>
<table>${comptes.map(([m, r]) => `<tr><td>${m}</td><td>${r}</td></tr>`).join('')}</table>
</body></html>`;

fs.mkdirSync('output', { recursive: true });
fs.writeFileSync('output/jury-acces.html', page);
console.log('output/jury-acces.html écrit');
