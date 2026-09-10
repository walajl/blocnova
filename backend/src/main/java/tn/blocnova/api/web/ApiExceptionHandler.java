package tn.blocnova.api.web;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.dao.PermissionDeniedDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.sql.SQLException;

/**
 * Traduit les refus de PostgreSQL en réponses HTTP.
 *
 * <p>C'est une pièce plus importante qu'il n'y paraît. Les règles de sécurité de
 * ce projet vivent dans la base : quand un comptage ne tombe pas juste, c'est
 * une fonction PL/pgSQL qui lève, avec un message précis nommant le consommable
 * et les deux nombres. Sans cette traduction, ce message deviendrait une erreur
 * 500 générique et le panseur verrait « une erreur est survenue » — exactement
 * l'information inutile que tout le travail sur la clôture cherchait à éviter.
 *
 * <p>La correspondance suit les codes SQLSTATE que les fonctions émettent
 * délibérément :
 *
 * <ul>
 *   <li>{@code 42501} — rôle non autorisé, ou politique RLS qui refuse → 403
 *   <li>{@code P0001} — règle métier violée (écart de comptage, boîte non
 *       stérile, checklist manquante) → 400, message transmis tel quel
 *   <li>{@code P0002} — introuvable → 404
 *   <li>{@code 23505} — doublon → 409
 * </ul>
 */
@RestControllerAdvice
public class ApiExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

  @ExceptionHandler(DataAccessException.class)
  public ResponseEntity<Map<String, String>> onDataAccess(DataAccessException e) {
    String sqlState = sqlStateOf(e);
    String message = cleanMessage(e);

    HttpStatus status = switch (sqlState == null ? "" : sqlState) {
      case "42501" -> HttpStatus.FORBIDDEN;
      case "P0001" -> HttpStatus.BAD_REQUEST;
      case "P0002" -> HttpStatus.NOT_FOUND;
      case "23505" -> HttpStatus.CONFLICT;
      // 22P02 : un identifiant mal formé dans l'URL. C'est la requête qui est
      // fautive, pas le serveur — et une 500 y ajoutait une trace complète dans
      // le journal pour chaque URL malformée rencontrée.
      case "22P02" -> HttpStatus.BAD_REQUEST;
      default -> HttpStatus.INTERNAL_SERVER_ERROR;
    };

    if (status == HttpStatus.INTERNAL_SERVER_ERROR) {
      // Une erreur non prévue est un défaut de ce service : elle est tracée
      // intégralement côté serveur et résumée côté client.
      log.error("Erreur base de données non gérée (sqlstate={})", sqlState, e);
      return ResponseEntity.status(status)
          .body(Map.of("message", "Erreur interne du serveur."));
    }

    return ResponseEntity.status(status).body(Map.of("message", message));
  }

  /**
   * Un refus explicite du service, distinct d'une erreur de base.
   *
   * <p>Sans ce gestionnaire l'exception retomberait dans {@code onDataAccess},
   * ou son sqlstate est nul, donc en 500 : un refus legitime prendrait
   * l'apparence d'une panne du serveur.
   */
  @ExceptionHandler(PermissionDeniedDataAccessException.class)
  public ResponseEntity<Map<String, String>> onDenied(PermissionDeniedDataAccessException e) {
    return ResponseEntity.status(HttpStatus.FORBIDDEN)
        .body(Map.of("message", e.getMessage() == null ? "Operation refusee." : e.getMessage()));
  }

  @ExceptionHandler(EmptyResultDataAccessException.class)
  public ResponseEntity<Map<String, String>> onNotFound(EmptyResultDataAccessException e) {
    return ResponseEntity.status(HttpStatus.NOT_FOUND)
        .body(Map.of("message", "Ressource introuvable."));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<Map<String, String>> onInvalid(MethodArgumentNotValidException e) {
    var first = e.getBindingResult().getFieldErrors().stream().findFirst();
    String detail = first
        .map(f -> f.getField() + " : " + f.getDefaultMessage())
        .orElse("Requête invalide.");
    return ResponseEntity.badRequest().body(Map.of("message", detail));
  }

  private static String sqlStateOf(Throwable e) {
    // java.sql plutot que la classe du pilote : le code reste valable si la
    // base change un jour, et le pilote n'a pas besoin d'etre au compile-time.
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) return sql.getSQLState();
    }
    return null;
  }

  /**
   * Le message que la fonction PL/pgSQL a écrit, sans l'habillage que le pilote
   * ajoute autour (« ERROR: … Where: PL/pgSQL function … »). C'est ce texte que
   * le panseur lit à l'écran, il doit rester exactement celui rédigé en base.
   */
  private static String cleanMessage(Throwable e) {
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql) {
        String message = sql.getMessage();
        if (message == null || message.isBlank()) continue;

        // Le pilote prefixe « ERROR: » et ajoute un bloc « Where: » decrivant la
        // pile PL/pgSQL. Le panseur ne doit lire que la phrase ecrite dans la
        // fonction. Decoupe par index plutot que par expression reguliere : en
        // Java, "\s" dans un litteral est l'echappement d'espace introduit en
        // Java 15, pas la classe blanc du moteur regex, et le piege est discret.
        // Couper à la première fin de ligne. Les fonctions lèvent un message
        // d'une seule ligne ; tout ce qui suit est le contexte ajouté par le
        // pilote (« Where: », « Où : », la pile PL/pgSQL). Chercher ces
        // marqueurs par leur texte dépend de la langue du serveur et de
        // l'encodage du source — deux variables de trop pour un découpage.
        int newline = message.indexOf('\n');
        if (newline > 0) message = message.substring(0, newline);
        if (message.startsWith("ERROR:")) message = message.substring("ERROR:".length());

        message = message.trim();
        if (!message.isBlank()) return message;
      }
    }
    return "Opération refusée.";
  }
}
