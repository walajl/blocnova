-- ============================================================================
-- BlocNova — traçabilité
--
-- Written by trigger rather than by application code, so a developer cannot
-- forget to log a mutation and cannot choose which fields to omit.
-- ============================================================================

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer            -- must write to audit_logs regardless of caller policy
set search_path = ''
as $fn$
declare
  actor uuid;
begin
  -- NULL for seed and maintenance work performed outside a request context.
  begin
    actor := (select auth.uid());
  exception when others then
    actor := null;
  end;

  insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
  values (
    actor,
    tg_op,
    tg_table_name,
    case when tg_op = 'DELETE' then (to_jsonb(old)->>'id') else (to_jsonb(new)->>'id') end,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );

  return case when tg_op = 'DELETE' then old else new end;
end;
$fn$;

-- Attached to the tables whose history a recall or an inquiry would examine.
do $mig$
declare t text;
begin
  foreach t in array array[
    'patients', 'boites', 'cycles_autoclave', 'interventions',
    'intervention_boites', 'intervention_consommables',
    'intervention_consommations', 'checklists_securite',
    'boite_verifications', 'comptes_rendus', 'alertes'
  ]
  loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.audit_trigger()',
      'audit_' || t, t
    );
  end loop;
end;
$mig$;
