package tn.blocnova.api.config;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.Map;

import javax.sql.DataSource;

import org.postgresql.util.PGobject;

import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.ColumnMapRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

/**
 * Déplie les tableaux SQL avant qu'ils ne quittent la couche d'accès.
 *
 * <p>Plusieurs colonnes du schéma sont des tableaux PostgreSQL —
 * {@code interventions.instruments_supplementaires},
 * {@code patients.allergies}. Le pilote les rend sous forme de
 * {@code java.sql.Array}, un objet qui garde une référence vers son
 * {@code ResultSet}, donc vers le {@code Statement}, donc vers la
 * {@code Connection}.
 *
 * <p>Jackson, à qui l'on demande de sérialiser la ligne, suit ces références et
 * finit par tenter de sérialiser le pool de connexions. L'erreur qui en sort
 * n'a rien à voir avec la cause :
 * {@code No serializer found for class ...V3ReplicationProtocol}.
 *
 * <p>La conversion est faite ici, une fois, plutôt que colonne par colonne dans
 * chaque requête : n'importe quel {@code select *} sur une table à tableau
 * retomberait sinon dans le même piège, et le message ne désignerait toujours
 * pas le coupable.
 */
@Configuration
public class JdbcConfig {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Bean
  JdbcTemplate jdbcTemplate(DataSource dataSource) {
    return new JdbcTemplate(dataSource) {
      @Override
      protected RowMapper<Map<String, Object>> getColumnMapRowMapper() {
        return new ColumnMapRowMapper() {
          @Override
          protected Object getColumnValue(ResultSet rs, int index) throws SQLException {
            Object value = super.getColumnValue(rs, index);
            // jsonb et json arrivent en PGobject : sans cela le client recoit
            // {"type":"jsonb","value":"[...]"} et doit analyser une chaine
            // encapsulee, au lieu du document que la base a construit.
            if (value instanceof PGobject pg) {
              String raw = pg.getValue();
              if (raw == null) return null;
              String kind = pg.getType();
              if ("json".equals(kind) || "jsonb".equals(kind)) {
                try {
                  return JSON.readTree(raw);
                } catch (Exception malformed) {
                  return raw;
                }
              }
              return raw;
            }
            if (value instanceof Array array) {
              try {
                Object elements = array.getArray();
                // Une liste Java simple : sérialisable, et détachée du curseur.
                return elements == null ? null : Arrays.asList((Object[]) elements);
              } finally {
                // Le tableau tient des ressources côté serveur tant qu'il n'est
                // pas libéré ; la ligne est déjà copiée à ce point.
                array.free();
              }
            }
            return value;
          }
        };
      }
    };
  }
}
