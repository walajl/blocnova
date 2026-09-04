package tn.blocnova.api.security;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

/**
 * Émet et vérifie les jetons de session.
 *
 * <p>Les revendications reprennent volontairement la forme de celles que GoTrue
 * plaçait dans ses jetons — {@code sub} pour l'identifiant, {@code user_role}
 * pour le rôle applicatif. C'est exactement ce que lisent {@code auth.uid()} et
 * {@code auth_role()} dans les politiques RLS, donc les quarante-huit politiques
 * fonctionnent sans être touchées, et les deux chemins peuvent coexister pendant
 * la migration.
 *
 * <p>HS256 : une clé partagée, pas une paire asymétrique. Le service qui émet
 * est le seul qui vérifie, donc rien ne justifierait le coût d'RSA ici.
 */
@Service
public class JwtService {

  private static final String ISSUER = "blocnova-api";

  private final byte[] secret;
  private final long ttlHours;

  public JwtService(
      @Value("${blocnova.jwt.secret}") String secret,
      @Value("${blocnova.jwt.ttl-hours:12}") long ttlHours) {
    if (secret == null || secret.getBytes().length < 32) {
      // HS256 exige au moins 256 bits. Échouer au démarrage plutôt que d'émettre
      // des jetons faibles pendant des mois sans que personne ne le remarque.
      throw new IllegalStateException(
          "blocnova.jwt.secret doit faire au moins 32 octets (256 bits pour HS256)");
    }
    this.secret = secret.getBytes();
    this.ttlHours = ttlHours;
  }

  /** Une session dure une garde : douze heures par défaut. */
  public String issue(CurrentUser user, String matricule) {
    try {
      Instant now = Instant.now();
      var claims = new JWTClaimsSet.Builder()
          .issuer(ISSUER)
          .subject(user.id())
          .claim("user_role", user.role())
          .claim("matricule", matricule)
          .issueTime(java.util.Date.from(now))
          .expirationTime(java.util.Date.from(now.plus(ttlHours, ChronoUnit.HOURS)))
          .build();

      var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
      jwt.sign(new MACSigner(secret));
      return jwt.serialize();
    } catch (JOSEException e) {
      throw new IllegalStateException("Signature du jeton impossible", e);
    }
  }

  /**
   * Vérifie la signature et la date d'expiration.
   *
   * @return l'utilisateur porté par le jeton, ou {@code null} si le jeton est
   *     invalide, expiré ou mal formé. Un jeton douteux ne donne aucun accès :
   *     il n'y a pas de repli sur un rôle par défaut.
   */
  public CurrentUser verify(String token) {
    try {
      var jwt = SignedJWT.parse(token);
      if (!jwt.verify(new MACVerifier(new SecretKeySpec(secret, "HmacSHA256")))) {
        return null;
      }
      var claims = jwt.getJWTClaimsSet();
      if (!ISSUER.equals(claims.getIssuer())) return null;
      var expiry = claims.getExpirationTime();
      if (expiry == null || expiry.toInstant().isBefore(Instant.now())) return null;

      String role = claims.getStringClaim("user_role");
      if (claims.getSubject() == null || role == null) return null;

      return new CurrentUser(claims.getSubject(), role);
    } catch (Exception e) {
      return null;
    }
  }

  /** Ce que l'application cliente reçoit à la connexion. */
  public Map<String, Object> describe(String token, long expiresInSeconds) {
    return Map.of("access_token", token, "token_type", "Bearer", "expires_in", expiresInSeconds);
  }

  public long ttlSeconds() {
    return ttlHours * 3600;
  }
}
