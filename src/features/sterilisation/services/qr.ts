import { toQR } from 'toqr';

/**
 * Le QR d'une étiquette de boîte, calculé sur l'appareil : le secret de la
 * boîte (32 octets tirés par le serveur) ne part chez aucun service tiers.
 */
export function matriceQr(texte: string): { cote: number; cases: Uint8Array } {
  const cases = toQR(texte);
  return { cote: Math.sqrt(cases.length), cases };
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
