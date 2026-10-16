import {
  confiance,
  moyenneDesVues,
  cosinus,
  precisionMesuree,
  proposer,
  quatreVues,
  type Empreinte,
} from '../services/reconnaissance';

const e = (instrument_id: string, ...vecteur: number[]): Empreinte => ({ instrument_id, vecteur });

describe('cosinus', () => {
  it('vaut 1 pour deux vecteurs de même direction, quelle que soit leur longueur', () => {
    expect(cosinus([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
  });

  it('vaut 0 pour deux vecteurs orthogonaux et -1 pour deux opposés', () => {
    expect(cosinus([1, 0], [0, 1])).toBe(0);
    expect(cosinus([1, 0], [-3, 0])).toBeCloseTo(-1);
  });

  it('rend 0, et non NaN, pour une empreinte nulle ou de taille différente', () => {
    expect(cosinus([0, 0], [1, 1])).toBe(0);
    expect(cosinus([1, 1], [1, 1, 1])).toBe(0);
  });
});

describe('proposer', () => {
  const apprises = [
    e('kocher', 1, 0, 0),
    e('kocher', 0.9, 0.1, 0),
    e('mayo', 0, 1, 0),
    e('farabeuf', 0, 0, 1),
    e('gosset', 0.1, 0.1, 1),
  ];

  it('classe les instruments du plus ressemblant au moins ressemblant', () => {
    const p = proposer([1, 0.2, 0], apprises);
    expect(p.map((x) => x.instrument_id)).toEqual(['kocher', 'mayo', 'gosset']);
    expect(p[0]!.score).toBeGreaterThan(p[1]!.score);
  });

  it('note chaque instrument par sa photo la plus proche, une seule ligne par instrument', () => {
    const p = proposer([0.9, 0.1, 0], apprises, 10);
    expect(p.filter((x) => x.instrument_id === 'kocher')).toHaveLength(1);
    expect(p[0]!.score).toBeCloseTo(1);
  });

  it('ne rend rien quand rien n’a été appris', () => {
    expect(proposer([1, 0, 0], [])).toEqual([]);
  });
});

describe('confiance', () => {
  it('ne connaît pas un instrument qui ne ressemble à rien d’appris', () => {
    expect(confiance([])).toBe('inconnue');
    expect(confiance([{ instrument_id: 'a', score: 0.2 }, { instrument_id: 'b', score: 0.1 }])).toBe('inconnue');
  });

  it('est probable seulement si la première proposition se détache de la suivante', () => {
    expect(confiance([{ instrument_id: 'a', score: 0.8 }, { instrument_id: 'b', score: 0.5 }])).toBe('probable');
    expect(confiance([{ instrument_id: 'a', score: 0.8 }, { instrument_id: 'b', score: 0.78 }])).toBe('incertaine');
    expect(confiance([{ instrument_id: 'a', score: 0.45 }, { instrument_id: 'b', score: 0.1 }])).toBe('incertaine');
  });

  it('reste incertaine quand un seul instrument a été appris : il n’y a rien à départager', () => {
    expect(confiance([{ instrument_id: 'a', score: 0.95 }])).toBe('incertaine');
  });
});

describe('precisionMesuree', () => {
  it('n’est pas mesurable avec moins de deux instruments appris', () => {
    expect(precisionMesuree([])).toBeNull();
    expect(precisionMesuree([e('kocher', 1, 0), e('kocher', 0.9, 0.1)])).toBeNull();
  });

  it('n’est pas mesurable quand aucun instrument n’a deux photos', () => {
    expect(precisionMesuree([e('kocher', 1, 0), e('mayo', 0, 1)])).toBeNull();
  });

  it('retire chaque photo à son tour et compte celles qui retrouvent leur instrument', () => {
    const apprises = [
      e('kocher', 1, 0),
      e('kocher', 0.9, 0.1),
      e('mayo', 0, 1),
      e('mayo', 0.1, 0.9),
    ];
    expect(precisionMesuree(apprises)).toEqual({ justes: 4, total: 4 });
  });

  it('compte une photo prise pour le mauvais instrument comme une erreur', () => {
    const apprises = [
      e('kocher', 1, 0),
      e('kocher', 0.9, 0.1),
      e('mayo', 0, 1),
      e('mayo', 0.1, 0.9),
      e('mayo', 1, 0.05), // une pince de Kocher rangée sous « Mayo »
    ];
    const mesure = precisionMesuree(apprises)!;
    expect(mesure.total).toBe(5);
    expect(mesure.justes).toBeLessThan(5);
  });

  it('laisse de côté l’instrument qui n’a qu’une photo', () => {
    const apprises = [e('kocher', 1, 0), e('kocher', 0.9, 0.1), e('mayo', 0, 1)];
    expect(precisionMesuree(apprises)).toEqual({ justes: 2, total: 2 });
  });
});

describe('quatreVues', () => {
  // 2 × 2 pixels, rouge = numéro du pixel (0 en haut à gauche, 3 en bas à droite).
  const rgba = [0, 0, 0, 255, 51, 0, 0, 255, 102, 0, 0, 255, 153, 0, 0, 255];
  const rouges = (v: number) =>
    Array.from(quatreVues(rgba, 2).slice(v * 12, v * 12 + 12))
      .filter((_, i) => i % 3 === 0)
      .map((x) => Math.round(x * 10) / 10);

  it('donne la photo, son miroir gauche-droite, haut-bas, puis les deux', () => {
    expect(rouges(0)).toEqual([0, 0.2, 0.4, 0.6]);
    expect(rouges(1)).toEqual([0.2, 0, 0.6, 0.4]);
    expect(rouges(2)).toEqual([0.4, 0.6, 0, 0.2]);
    expect(rouges(3)).toEqual([0.6, 0.4, 0.2, 0]);
  });
});

describe('moyenneDesVues', () => {
  it('ramène chaque vue puis leur somme à la longueur 1', () => {
    // (3, 4) → (0,6 ; 0,8) et (0, 10) → (0 ; 1) : somme (0,6 ; 1,8), longueur 1.
    expect(moyenneDesVues([3, 4, 0, 10], 2)).toEqual([0.31623, 0.94868]);
    const v = moyenneDesVues([1, 0, 0, 1], 2);
    expect(Math.hypot(...v)).toBeCloseTo(1, 4);
  });
});
