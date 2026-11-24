import { contenuEtiquette, lireEtiquette, matriceQr, svgQr } from '../qr';

describe('Texte des étiquettes', () => {
  const secret = 'a3'.repeat(32);

  it("met le secret après le # de l'adresse, jamais dans le chemin", () => {
    expect(contenuEtiquette(secret, 'https://blocnova.vercel.app/')).toBe(`https://blocnova.vercel.app/b#${secret}`);
    expect(contenuEtiquette(secret, null)).toBe(secret);
  });

  it('relit les étiquettes nouvelles et celles déjà imprimées', () => {
    expect(lireEtiquette(`https://blocnova.vercel.app/b#${secret}`)).toBe(secret);
    expect(lireEtiquette(`  ${secret.toUpperCase()}\n`)).toBe(secret);
    expect(lireEtiquette(`#${secret}`)).toBe(secret);
  });

  it("ne prend pour un secret ni un code de boîte, ni une autre adresse", () => {
    expect(lireEtiquette('TRAY-1601-GEN')).toBeNull();
    expect(lireEtiquette('INS-PIN-KOC')).toBeNull();
    expect(lireEtiquette('https://example.com/page#section')).toBeNull();
    expect(lireEtiquette(secret.slice(1))).toBeNull();
    expect(lireEtiquette('')).toBeNull();
  });
});

describe('QR des étiquettes', () => {
  const secret = 'a3'.repeat(32); // un secret de boîte : 64 caractères hexadécimaux

  it('code le secret entier dans un carré de modules', () => {
    const { cote, cases } = matriceQr(secret);
    expect(cote * cote).toBe(cases.length);
    expect(cote).toBeGreaterThanOrEqual(21);
    // Les trois repères d'angle : un module noir en haut à gauche, en haut à droite, en bas à gauche.
    expect([cases[0], cases[cote - 1], cases[(cote - 1) * cote]]).toEqual([1, 1, 1]);
  });

  it('rend un SVG imprimable avec sa marge blanche', () => {
    const svg = svgQr(secret, 400);
    const { cote } = matriceQr(secret);
    expect(svg).toContain(`viewBox="0 0 ${cote + 8} ${cote + 8}"`);
    expect(svg).toContain('M4 4h1v1h-1z'); // le premier module noir, décalé de la marge
  });
});
