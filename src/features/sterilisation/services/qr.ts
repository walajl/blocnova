import { toQR } from 'toqr';

/**
 * Le QR d'une étiquette de boîte, calculé sur l'appareil : le secret de la
 * boîte (32 octets tirés par le serveur) ne part chez aucun service tiers.
 */
export function matriceQr(texte: string): { cote: number; cases: Uint8Array } {
  const cases = toQR(texte);
  return { cote: Math.sqrt(cases.length), cases };
}

/** Le secret d'une boîte : 32 octets tirés par le serveur, en hexadécimal. */
const SECRET = /^[0-9a-f]{64}$/;

/**
 * Le texte d'une étiquette : une adresse plutôt que le secret seul, pour que
 * l'appareil photo d'un téléphone ouvre la fiche de la boîte au lieu d'afficher
 * 64 caractères. Le secret suit le « # », la seule partie d'une adresse qu'un
 * navigateur n'envoie jamais au serveur : il ne finit dans aucun journal.
 * Sans adresse connue (application installée sans URL de site), le secret seul.
 */
export function contenuEtiquette(secret: string, origine: string | null): string {
  return origine ? `${origine.replace(/\/+$/, '')}/b#${secret}` : secret;
}

/**
 * Le secret lu sur une étiquette, qu'elle porte l'adresse (depuis 1.6.1) ou le
 * secret seul (celles déjà imprimées). Tout autre texte n'en est pas un : null.
 */
export function lireEtiquette(texte: string): string | null {
  const brut = texte.trim();
  const secret = brut.slice(brut.lastIndexOf('#') + 1).toLowerCase();
  return SECRET.test(secret) ? secret : null;
}

/** Le même QR en SVG, avec sa marge blanche de quatre modules, pour l'impression. */
export function svgQr(texte: string, taille: number): string {
  const { cote, cases } = matriceQr(texte);
  const total = cote + 8;
  let chemin = '';
  for (let y = 0; y < cote; y++) {
    for (let x = 0; x < cote; x++) if (cases[y * cote + x]) chemin += `M${x + 4} ${y + 4}h1v1h-1z`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${taille}" height="${taille}" ` +
    `viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="#fff"/><path d="${chemin}" fill="#000"/></svg>`
  );
}
