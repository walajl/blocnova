/**
 * « Scanner la boîte » : trouver chaque instrument sur une photo de la boîte.
 *
 * Les instruments sont étalés sur le champ, sans se toucher, comme pour les
 * compter. Le champ (vert, bleu, blanc, ou le fond du plateau) est ce qui borde
 * la photo : sa couleur se lit sur les bords. Tout ce qui s'en écarte nettement
 * est de l'instrument ; les morceaux proches se recollent (les anneaux d'une
 * pince, une lame et son manche), et chaque pièce d'un seul tenant devient une
 * zone, que le modèle reconnaît ensuite comme une photo à part entière.
 *
 * Pas de réseau de détection : il faudrait des milliers de photos de vraies
 * boîtes annotées pour l'entraîner, et elles n'existent pas sous une licence
 * utilisable. Ce découpage-ci n'apprend rien, se vérifie à l'œil sur l'écran
 * (chaque zone est numérotée sur la photo), et l'agent confirme chaque
 * instrument comme pour une photo seule. Deux instruments qui se chevauchent
 * forment une seule zone : l'écran demande de les écarter.
 *
 * Tout ici est pur, donc testable sans navigateur.
 */

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Au-delà, ce n'est plus une boîte étalée mais un fouillis : on s'arrête. */
export const ZONES_MAX = 30;

/** Une zone plus petite que ceci (part de la photo) est une poussière, un reflet. */
const AIRE_MIN = 0.002;
/** Une zone qui couvre presque toute la photo : le champ n'a pas été trouvé. */
const AIRE_MAX = 0.85;
/** Un point isolé plus petit que ceci (part de la photo) est du grain de champ. */
const GRAIN = 0.0004;
/** En dessous de cet écart de couleur, rien ne se détache du champ. */
const ECART_MIN = 28;

function mediane(valeurs: number[]): number {
  const v = [...valeurs].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)] ?? 0;
}

/**
 * Le seuil d'Otsu : celui qui sépare le mieux deux populations d'écarts, et à
 * quel point il les sépare (de 0, rien, à 1, deux populations nettes).
 */
function otsu(histogramme: Uint32Array, total: number): { seuil: number; nettete: number } {
  let somme = 0;
  let carres = 0;
  for (let i = 0; i < histogramme.length; i++) {
    somme += i * histogramme[i]!;
    carres += i * i * histogramme[i]!;
  }
  const varianceTotale = carres / total - (somme / total) ** 2;
  let sommeFond = 0;
  let poidsFond = 0;
  let meilleur = 0;
  let seuil = 0;
  for (let i = 0; i < histogramme.length; i++) {
    poidsFond += histogramme[i]!;
    if (poidsFond === 0) continue;
    const poidsObjet = total - poidsFond;
    if (poidsObjet === 0) break;
    sommeFond += i * histogramme[i]!;
    const moyFond = sommeFond / poidsFond;
    const moyObjet = (somme - sommeFond) / poidsObjet;
    const variance = poidsFond * poidsObjet * (moyFond - moyObjet) ** 2;
    if (variance > meilleur) {
      meilleur = variance;
      seuil = i;
    }
  }
  return { seuil, nettete: varianceTotale > 0 ? meilleur / total ** 2 / varianceTotale : 0 };
}

/** Combien de pixels allumés dans le carré de rayon `r` autour de chaque pixel. */
function sommesLocales(masque: Uint8Array, l: number, h: number, r: number): Int32Array {
  const integrale = new Int32Array((l + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let ligne = 0;
    for (let x = 0; x < l; x++) {
      ligne += masque[y * l + x]!;
      integrale[(y + 1) * (l + 1) + x + 1] = integrale[y * (l + 1) + x + 1]! + ligne;
    }
  }
  const out = new Int32Array(l * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < l; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(l, x + r + 1);
      out[y * l + x] =
        integrale[y1 * (l + 1) + x1]! -
        integrale[y0 * (l + 1) + x1]! -
        integrale[y1 * (l + 1) + x0]! +
        integrale[y0 * (l + 1) + x0]!;
    }
  }
  return out;
}

function dilater(masque: Uint8Array, l: number, h: number, r: number): Uint8Array {
  const s = sommesLocales(masque, l, h, r);
  const out = new Uint8Array(l * h);
  for (let i = 0; i < s.length; i++) out[i] = s[i]! > 0 ? 1 : 0;
  return out;
}

function eroder(masque: Uint8Array, l: number, h: number, r: number): Uint8Array {
  const s = sommesLocales(masque, l, h, r);
  const out = new Uint8Array(l * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(y + r, h - 1) - Math.max(y - r, 0) + 1;
    for (let x = 0; x < l; x++) {
      const cx = Math.min(x + r, l - 1) - Math.max(x - r, 0) + 1;
      out[y * l + x] = s[y * l + x] === cx * cy ? 1 : 0;
    }
  }
  return out;
}

/** Les pièces d'un seul tenant d'un masque, avec leur cadre et leur aire. */
function composantes(masque: Uint8Array, l: number, h: number) {
  const n = l * h;
  const etiquette = new Int32Array(n);
  const pile: number[] = [];
  const zones: (Zone & { aire: number })[] = [];
  for (let depart = 0; depart < n; depart++) {
    if (!masque[depart] || etiquette[depart]) continue;
    const courante = zones.length + 1;
    etiquette[depart] = courante;
    pile.push(depart);
    let x0 = l;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let aire = 0;
    while (pile.length) {
      const p = pile.pop()!;
      const x = p % l;
      const y = (p - x) / l;
      aire++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const voisins = [x > 0 ? p - 1 : -1, x < l - 1 ? p + 1 : -1, y > 0 ? p - l : -1, y < h - 1 ? p + l : -1];
      for (const v of voisins) {
        if (v >= 0 && masque[v] && !etiquette[v]) {
          etiquette[v] = courante;
          pile.push(v);
        }
      }
    }
    zones.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, aire });
  }
  return { etiquette, zones };
}

function chevauchement(a: Zone, b: Zone): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
}

/**
 * Les zones d'instruments d'une photo, en pixels de cette photo, dans l'ordre
 * de lecture (de haut en bas, puis de gauche à droite).
 *
 * `rgba` : les pixels tels que `getImageData` les rend. Une photo de 512 px de
 * côté suffit, et se traite en quelques dizaines de millisecondes.
 */
export function decouper(rgba: ArrayLike<number>, l: number, h: number): Zone[] {
  const n = l * h;
  if (n === 0) return [];

  // La couleur du champ : la médiane des bords de la photo.
  const bord = Math.max(2, Math.round(0.04 * Math.min(l, h)));
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      if (x >= bord && x < l - bord && y >= bord && y < h - bord) continue;
      const i = 4 * (y * l + x);
      r.push(rgba[i]!);
      g.push(rgba[i + 1]!);
      b.push(rgba[i + 2]!);
    }
  }
  const fond = [mediane(r), mediane(g), mediane(b)] as const;
  const sommeFond = fond[0] + fond[1] + fond[2] || 1;
  const teinteFond = [fond[0] / sommeFond, fond[1] / sommeFond, fond[2] / sommeFond] as const;

  // Deux façons de se détacher du champ, chacune notée sur 0..442 :
  // - la teinte (la couleur, lumière ôtée) : l'acier est gris, le champ vert ou
  //   bleu, et une ombre ou un éclairage inégal ne change pas la teinte du champ ;
  // - la couleur entière, pour un fond blanc ou gris, où la teinte ne dit rien.
  const parTeinte = new Uint16Array(n);
  const parCouleur = new Uint16Array(n);
  const hTeinte = new Uint32Array(443);
  const hCouleur = new Uint32Array(443);
  for (let p = 0; p < n; p++) {
    const i = 4 * p;
    const s = rgba[i]! + rgba[i + 1]! + rgba[i + 2]! || 1;
    // Dans le noir, la teinte n'est que du bruit : une ombre n'est pas de l'acier.
    const dt = s < 90 ? 0 : Math.min(
      442,
      Math.round(
        1000 *
          Math.hypot(rgba[i]! / s - teinteFond[0], rgba[i + 1]! / s - teinteFond[1], rgba[i + 2]! / s - teinteFond[2]),
      ),
    );
    const dc = Math.round(Math.hypot(rgba[i]! - fond[0], rgba[i + 1]! - fond[1], rgba[i + 2]! - fond[2]));
    parTeinte[p] = dt;
    parCouleur[p] = dc;
    hTeinte[dt]!++;
    hCouleur[dc]!++;
  }
  // On garde celle qui sépare le plus nettement deux populations.
  const teinte = otsu(hTeinte, n);
  const couleur = otsu(hCouleur, n);
  const [ecart, seuil] =
    teinte.nettete >= couleur.nettete ? [parTeinte, teinte.seuil] : [parCouleur, couleur.seuil];

  // Deux seuils : ce qui dépasse le haut est sûrement de l'acier ; ce qui ne
  // dépasse que le bas (une tige fine qui reflète le champ) n'en est que s'il
  // touche de l'acier sûr. Le grain isolé du champ, lui, ne touche rien.
  const haut = Math.max(ECART_MIN, seuil);
  const bas = Math.max(ECART_MIN * 0.6, seuil * 0.55);
  const masque = new Uint8Array(n);
  const pile: number[] = [];
  for (let p = 0; p < n; p++) {
    if (ecart[p]! > haut) {
      masque[p] = 1;
      pile.push(p);
    }
  }
  while (pile.length) {
    const p = pile.pop()!;
    const x = p % l;
    for (const v of [x > 0 ? p - 1 : -1, x < l - 1 ? p + 1 : -1, p - l, p + l]) {
      if (v >= 0 && v < n && !masque[v] && ecart[v]! > bas) {
        masque[v] = 1;
        pile.push(v);
      }
    }
  }
  // Le grain du champ laisse des points épars qui, recollés, relieraient deux
  // instruments voisins : on les retire par leur taille, pas en rabotant le
  // masque, ce qui effacerait aussi la tige fine d'un porte-aiguille. Puis on
  // ferme, de peu : les anneaux et la lame d'une même pince se rejoignent, deux
  // pinces écartées non.
  const grains = composantes(masque, l, h);
  for (let p = 0; p < n; p++) {
    const e = grains.etiquette[p]!;
    if (e && grains.zones[e - 1]!.aire < GRAIN * n) masque[p] = 0;
  }
  const rayon = Math.max(2, Math.round(0.008 * Math.max(l, h)));
  const ferme = eroder(dilater(masque, l, h, rayon), l, h, rayon);

  let { zones } = composantes(ferme, l, h);

  // Une bande qui traverse la photo d'un bord à l'autre est un pli ou le bord
  // d'un autre champ, pas un instrument : on cadre toujours un peu de champ autour.
  const bande = (z: Zone) =>
    (z.x <= 1 && z.x + z.w >= l - 1 && z.h < 0.2 * h) || (z.y <= 1 && z.y + z.h >= h - 1 && z.w < 0.2 * l);
  zones = zones.filter((z) => z.aire >= AIRE_MIN * n && z.w * z.h <= AIRE_MAX * n && !bande(z));

  // Une zone posée dans une autre (le reflet d'une lame, un anneau) la rejoint.
  let fusion = true;
  while (fusion) {
    fusion = false;
    for (let i = 0; i < zones.length && !fusion; i++) {
      for (let j = i + 1; j < zones.length && !fusion; j++) {
        const a = zones[i]!;
        const c = zones[j]!;
        if (chevauchement(a, c) > 0.5) {
          const x = Math.min(a.x, c.x);
          const y = Math.min(a.y, c.y);
          zones[i] = {
            x,
            y,
            w: Math.max(a.x + a.w, c.x + c.w) - x,
            h: Math.max(a.y + a.h, c.y + c.h) - y,
            aire: a.aire + c.aire,
          };
          zones.splice(j, 1);
          fusion = true;
        }
      }
    }
  }

  // Un peu de champ autour de l'instrument, comme sur les photos apprises.
  const cadrees = zones.map(({ x, y, w, h: hz }) => {
    const marge = Math.round(0.06 * Math.max(w, hz));
    const gx = Math.max(0, x - marge);
    const gy = Math.max(0, y - marge);
    return {
      x: gx,
      y: gy,
      w: Math.min(l, x + w + marge) - gx,
      h: Math.min(h, y + hz + marge) - gy,
    };
  });

  // L'ordre de lecture, par bandes : la numérotation suit l'œil.
  const rangee = Math.max(1, 0.15 * h);
  cadrees.sort(
    (a, c) =>
      Math.floor((a.y + a.h / 2) / rangee) - Math.floor((c.y + c.h / 2) / rangee) || a.x - c.x,
  );
  return cadrees.slice(0, ZONES_MAX);
}
