/**
 * Le décodeur d'échéance JWT.
 *
 * Il existe parce que la première version de cette vérification appelait `atob`,
 * absent de Hermes : sur l'APK la lecture levait une ReferenceError, le `catch`
 * la prenait pour un jeton expiré et effaçait la session à chaque ouverture.
 *
 * Ce que ces tests tiennent, c'est surtout la règle inverse : un jeton illisible
 * ne doit JAMAIS être rapporté comme expiré. Rendre `null` laisse la session en
 * place et le serveur trancher ; rendre une date ferait déconnecter à tort.
 */
import { lireEcheanceJwt } from '@/lib/jwt';

/** Encode en base64url sans dépendre de `btoa`, comme le décodeur testé. */
function encodeSegment(objet: unknown): string {
  const texte = JSON.stringify(objet);
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0;
  let acc = 0;
  let sortie = '';
  for (let i = 0; i < texte.length; i += 1) {
    acc = (acc << 8) | texte.charCodeAt(i);
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      sortie += table[(acc >> bits) & 0x3f];
    }
  }
  if (bits > 0) sortie += table[(acc << (6 - bits)) & 0x3f];
  return sortie.replace(/\+/g, '-').replace(/\//g, '_');
}

const jeton = (charge: unknown) => `entete.${encodeSegment(charge)}.signature`;

describe('lireEcheanceJwt', () => {
  it('lit une échéance et la rend en millisecondes', () => {
    const exp = 1893456000; // 2030-01-01, en secondes
    expect(lireEcheanceJwt(jeton({ sub: 'abc', exp }))).toBe(exp * 1000);
  });

  it('lit une charge utile contenant des accents', () => {
    const exp = 1700000000;
    expect(lireEcheanceJwt(jeton({ nom: 'Décubitus', exp }))).toBe(exp * 1000);
  });

  it("rend null quand le jeton ne porte pas d'échéance", () => {
    expect(lireEcheanceJwt(jeton({ sub: 'abc' }))).toBeNull();
  });

  it('rend null sur un jeton illisible plutôt que de le déclarer expiré', () => {
    for (const mauvais of ['', 'pas-un-jwt', 'a.b', 'a.!!!!.c', 'a..c']) {
      expect(lireEcheanceJwt(mauvais)).toBeNull();
    }
  });

  it('ne dépend pas de atob, absent de Hermes', () => {
    const sauvegarde = (globalThis as { atob?: unknown }).atob;
    // @ts-expect-error — on simule le runtime natif, où le global n'existe pas.
    delete globalThis.atob;
    try {
      const exp = 1893456000;
      expect(lireEcheanceJwt(jeton({ exp }))).toBe(exp * 1000);
    } finally {
      if (sauvegarde !== undefined) {
        (globalThis as { atob?: unknown }).atob = sauvegarde;
      }
    }
  });
});
