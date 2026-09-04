-- ============================================================================
-- BlocNova — la base annonce ses alertes
--
-- Supabase Realtime écoutait le journal de réplication et poussait chaque
-- changement aux clients abonnés. Le service Spring n'a pas cet accès, et la
-- solution évidente — publier l'alerte depuis la méthode Java qui enregistre la
-- checklist — serait fausse : une alerte peut aussi naître d'un appel direct à
-- la base, d'un script de maintenance ou d'un futur second client. Le seul
-- endroit qui voit toutes les insertions est la table elle-même.
--
-- pg_notify est donc déclenché par la base. Spring tient une connexion en
-- LISTEN et relaie sur WebSocket. La charge utile ne contient que
-- l'identifiant et le rôle destinataire : le contenu clinique se lit ensuite
-- par l'API, sous les politiques RLS de celui qui demande. Une charge utile
-- complète contournerait ces politiques en poussant le message à tout abonné.
-- ============================================================================

create or replace function public.notifier_alerte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform pg_notify(
    'blocnova_alertes',
    json_build_object(
      'id', new.id,
      'intervention_id', new.intervention_id,
      'severite', new.severite,
      'destinataire_role', new.destinataire_role
    )::text
  );
  return new;
end;
$fn$;

drop trigger if exists trg_notifier_alerte on public.alertes;
create trigger trg_notifier_alerte
  after insert on public.alertes
  for each row
  execute function public.notifier_alerte();

-- Un acquittement doit lui aussi se propager : sans cela, l'alerte disparaît de
-- l'écran de celui qui l'acquitte et reste affichée sur tous les autres.
create or replace function public.notifier_acquittement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform pg_notify(
    'blocnova_alertes',
    json_build_object('id', new.id, 'acquittee', true)::text
  );
  return new;
end;
$fn$;

drop trigger if exists trg_notifier_acquittement on public.alertes;
create trigger trg_notifier_acquittement
  after update on public.alertes
  for each row
  when (old.acquittee_at is null and new.acquittee_at is not null)
  execute function public.notifier_acquittement();
