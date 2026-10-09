import { decouper, type Zone } from '../decoupage';

/** Une photo de synthèse : un champ vert, plus ou moins éclairé, et des pièces d'acier. */
function photo(l: number, h: number, eclairage: (x: number, y: number) => number = () => 1) {
  const rgba = new Uint8ClampedArray(l * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      const k = eclairage(x, y);
      const i = 4 * (y * l + x);
      rgba[i] = 40 * k;
      rgba[i + 1] = 130 * k;
      rgba[i + 2] = 90 * k;
      rgba[i + 3] = 255;
    }
  }
  const acier = (z: Zone) => {
    for (let y = z.y; y < z.y + z.h; y++) {
      for (let x = z.x; x < z.x + z.w; x++) {
        const i = 4 * (y * l + x);
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 175;
      }
    }
  };
  return { rgba, l, h, acier };
}

const contient = (z: Zone, x: number, y: number) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h;

describe('decouper', () => {
  it('ne trouve rien sur un champ vide', () => {
    const p = photo(160, 120);
    expect(decouper(p.rgba, p.l, p.h)).toEqual([]);
  });

  it('trouve chaque instrument étalé, dans l’ordre de lecture', () => {
    const p = photo(240, 180);
    p.acier({ x: 140, y: 30, w: 70, h: 6 }); // en haut à droite
    p.acier({ x: 20, y: 30, w: 80, h: 5 }); // en haut à gauche
    p.acier({ x: 60, y: 130, w: 120, h: 6 }); // en bas
    const zones = decouper(p.rgba, p.l, p.h);
    expect(zones).toHaveLength(3);
    expect(contient(zones[0]!, 50, 32)).toBe(true);
    expect(contient(zones[1]!, 170, 32)).toBe(true);
    expect(contient(zones[2]!, 100, 132)).toBe(true);
  });

  it('garde une pince d’un seul tenant : anneaux, tige fine et mors', () => {
    const p = photo(200, 150);
    p.acier({ x: 40, y: 60, w: 14, h: 14 }); // anneau
    p.acier({ x: 54, y: 66, w: 90, h: 2 }); // tige de deux pixels
    p.acier({ x: 144, y: 63, w: 16, h: 8 }); // mors
    const zones = decouper(p.rgba, p.l, p.h);
    expect(zones).toHaveLength(1);
    expect(contient(zones[0]!, 45, 65)).toBe(true);
    expect(contient(zones[0]!, 155, 66)).toBe(true);
  });

  it('ne prend pas un éclairage inégal du champ pour un instrument', () => {
    const p = photo(200, 150, (x) => 0.55 + (0.45 * x) / 200);
    p.acier({ x: 70, y: 70, w: 70, h: 6 });
    const zones = decouper(p.rgba, p.l, p.h);
    expect(zones).toHaveLength(1);
    expect(zones[0]!.w).toBeLessThan(110);
  });

  it('écarte une bande qui traverse la photo (le bord d’un autre champ)', () => {
    const p = photo(200, 150);
    p.acier({ x: 0, y: 0, w: 200, h: 10 });
    p.acier({ x: 60, y: 80, w: 80, h: 6 });
    const zones = decouper(p.rgba, p.l, p.h);
    expect(zones).toHaveLength(1);
    expect(contient(zones[0]!, 100, 82)).toBe(true);
  });
});
