package tn.blocnova.api.security;

import java.io.IOException;
import java.util.List;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Lit le jeton, établit l'identité de la requête.
 *
 * <p>Le rôle devient une autorité Spring — {@code ROLE_PANSEUR},
 * {@code ROLE_CHIRURGIEN} — pour que les contrôleurs puissent l'utiliser. Mais
 * ce n'est pas la ligne de défense : celle-ci reste la politique RLS que
 * {@code RlsTemplate} active en base. Un contrôleur mal annoté laisse passer un
 * appel ; la base, elle, ne rend toujours pas la ligne.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

  private final JwtService jwt;

  public JwtAuthenticationFilter(JwtService jwt) {
    this.jwt = jwt;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
      FilterChain chain) throws ServletException, IOException {

    String header = request.getHeader("Authorization");
    if (header != null && header.startsWith("Bearer ")) {
      CurrentUser user = jwt.verify(header.substring(7));
      if (user != null) {
        var authority = new SimpleGrantedAuthority("ROLE_" + user.role().toUpperCase());
        var auth = new UsernamePasswordAuthenticationToken(user, null, List.of(authority));
        SecurityContextHolder.getContext().setAuthentication(auth);
      }
    }
    chain.doFilter(request, response);
  }
}
