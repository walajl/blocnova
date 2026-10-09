import { matriceQr, svgQr } from '../qr';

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
