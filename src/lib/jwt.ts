/**
 * L'échéance d'un JWT, en millisecondes, ou null si elle n'est pas lisible.
 *
 * Écrit à la main plutôt qu'avec `atob` : ce global n'existe pas dans Hermes, et
 * l'APK est justement la cible qui compte. Aucune vérification de signature ici
 * — ce n'est pas le rôle du client, le serveur la fait. On ne cherche qu'à
 * éviter de restaurer une session dont on sait déjà qu'elle est périmée.
 */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function lireEcheanceJwt(token: string): number | null {
  try {
    const segment = token.split('.')[1];
    if (!segment) return null;
    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');

    let bits = 0;
    let acc = 0;
    let texte = '';
    for (const caractere of b64) {
      const valeur = B64.indexOf(caractere);
      if (valeur === -1) continue; // padding « = » et bruit éventuel
      acc = (acc << 6) | valeur;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        texte += String.fromCharCode((acc >> bits) & 0xff);
      }
    }

    const exp = (JSON.parse(texte) as { exp?: number }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    // Illisible : on ne conclut rien, surtout pas « expiré ».
    return null;
  }
}
