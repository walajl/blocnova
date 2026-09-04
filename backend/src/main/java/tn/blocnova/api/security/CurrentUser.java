package tn.blocnova.api.security;

/**
 * L'identité que la base de données doit connaître pour appliquer ses politiques.
 *
 * <p>{@code id} alimente {@code auth.uid()}, {@code role} alimente
 * {@code auth_role()}. Ce sont exactement les deux valeurs que PostgREST place
 * dans la session ; le back-end Spring se contente de faire la même chose, ce
 * qui garantit que les politiques se comportent identiquement par les deux
 * chemins pendant la migration.
 */
public record CurrentUser(String id, String role) {

  /**
   * Le JSON attendu par {@code auth.uid()} et {@code auth_role()}.
   *
   * <p>Construit à la main plutôt qu'avec Jackson : la chaîne part dans une
   * commande SQL, et une bibliothèque qui changerait un jour d'échappement
   * transformerait un détail de sérialisation en injection. Les deux valeurs
   * viennent d'un jeton déjà vérifié et sont contraintes ci-dessous.
   */
  public String toClaimsJson() {
    return "{\"sub\":\"" + safe(id) + "\",\"role\":\"authenticated\",\"user_role\":\"" + safe(role) + "\"}";
  }

  private static String safe(String value) {
    if (value == null) return "";
    // Un UUID et un libellé de rôle applicatif ne contiennent que ces caractères.
    // Tout le reste est écarté plutôt qu'échappé : il n'existe aucun cas légitime.
    return value.replaceAll("[^A-Za-z0-9_-]", "");
  }
}
