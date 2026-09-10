/**
 * Un identifiant d'événement, valide partout où l'application tourne.
 *
 * `crypto.randomUUID()` n'est pas disponible partout, et le repli qui existait
 * ici produisait `1757443200000-a3f9c2b1` — ce qui n'est pas un UUID. Or
 * `intervention_consommations.client_event_id` est de type `uuid` : PostgreSQL
 * rejetait la valeur avec « invalid input syntax for type uuid », vérifié sur la
 * base réelle. Chaque appui sur le compteur per-opératoire échouait donc.
 *
 * Là où cela se produit n'a rien d'exotique : `randomUUID` exige un contexte
 * sécurisé, c'est-à-dire HTTPS ou localhost. Le déploiement hospitalier sert
 * précisément l'application en HTTP clair sur le réseau local, faute d'autorité
 * de certification interne. C'est donc sur la cible réelle que la clé était
 * invalide, pas sur un navigateur d'exception.
 *
 * `crypto.getRandomValues`, lui, n'est pas restreint aux contextes sécurisés et
 * existe aussi bien dans les navigateurs que dans Hermes via Expo. On s'en sert
 * en priorité ; le repli sur `Math.random` ne sert qu'à garantir qu'un
 * identifiant valide sort toujours d'ici, parce qu'une clé absente empêcherait
 * de compter, et ne pas compter est pire qu'une clé moins aléatoire.
 */
export function uuidV4(): string {
  const octets = new Uint8Array(16);

  const source = globalThis.crypto;
  if (source && typeof source.getRandomValues === 'function') {
    source.getRandomValues(octets);
  } else {
    for (let i = 0; i < 16; i += 1) {
      octets[i] = Math.floor(Math.random() * 256);
    }
  }

  // Version 4, variante RFC 4122 : ce sont ces deux champs qui font accepter la
  // valeur comme un UUID, et non son caractère aléatoire.
  octets[6] = (octets[6] & 0x0f) | 0x40;
  octets[8] = (octets[8] & 0x3f) | 0x80;

  const hex: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    hex.push(octets[i].toString(16).padStart(2, '0'));
  }

  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}
