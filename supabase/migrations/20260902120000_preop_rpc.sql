-- ============================================================================
-- BlocNova — before the intervention
--
-- Two interfaces from the manual meet here. The instrumentiste checks patient
-- identity, scans the tray, and confirms sterility. The panseur declares the
-- opened consumables and fills the safety checklist.
--
-- Both write through functions rather than tables, because the rules that make
-- them safe — a tray must actually be sterile, an unopened count cannot be
-- invented later — are not the client's to enforce.
-- ============================================================================

/**
 * Scan a tray into an intervention.
 *
 * This is the link that makes a sanitary recall possible: it is the row that
 * later answers "which patients were exposed to this tray?". It is also the
 * last automated check before a tray is opened over a patient, so it refuses
 * anything not provably sterile.
 *
 * Lookup is by qr_hash alone. The hash is 32 server-generated random bytes, so
 * possessing it is the proof that a real label was scanned — a tray code could
 * be typed from memory or guessed, which is exactly what must not work here.
 */
create or replace function public.scanner_boite_intervention(
  p_intervention_id uuid,
  p_qr_hash         text
)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_boite   public.boites;
  v_scanner uuid;
begin
  if not public.has_role('instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à scanner un plateau.' using errcode = '42501';
  end if;

  v_scanner := (select auth.uid());
  if v_scanner is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.interventions where id = p_intervention_id) then
    raise exception 'Intervention introuvable.' using errcode = 'P0002';
  end if;

  select * into v_boite from public.boites where qr_hash = p_qr_hash for update;
  if not found then
    -- Deliberately vague: confirming which codes exist would let someone probe
    -- the tray inventory by scanning fabricated labels.
    raise exception 'QR code non reconnu.' using errcode = 'P0002';
  end if;

  if v_boite.statut <> 'sterile' then
    raise exception 'Plateau % non stérile (statut : %). Utilisation impossible.',
      v_boite.code, v_boite.statut using errcode = 'P0001';
  end if;

  -- A tray past its shelf life is not sterile in practice, whatever the status
  -- column says. Refusing here catches the case before it reaches the patient.
  if v_boite.date_expiration is not null and v_boite.date_expiration <= now() then
    raise exception 'Plateau % périmé le %. Retraitement requis.',
      v_boite.code, to_char(v_boite.date_expiration, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;

  insert into public.intervention_boites (intervention_id, boite_id, scanne_at, scanne_par, sterilite_confirmee)
  values (p_intervention_id, v_boite.id, now(), v_scanner, true)
  on conflict (intervention_id, boite_id) do update
    set scanne_at = excluded.scanne_at,
        scanne_par = excluded.scanne_par,
        sterilite_confirmee = true;

  update public.boites set statut = 'en_utilisation' where id = v_boite.id
  returning * into v_boite;

  return v_boite;
end;
$fn$;

/**
 * Record a safety checklist for one phase of an intervention.
 *
 * The "alerte chirurgien" toggle does not merely store a boolean: it raises a
 * real alert row, which is what the surgeon's screen subscribes to. A checkbox
 * that recorded a concern without telling anyone would be worse than no
 * checkbox, because it would look like the concern had been escalated.
 */
create or replace function public.enregistrer_checklist(
  p_intervention_id      uuid,
  p_phase                public.verif_phase,
  p_salle_prete          boolean default false,
  p_instrumentiste_prete boolean default false,
  p_probleme             boolean default false,
  p_alerte_chirurgien    boolean default false,
  p_acte_annule          boolean default false,
  p_rien_a_signaler      boolean default false,
  p_commentaire          text    default null
)
returns public.checklists_securite
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_checklist public.checklists_securite;
  v_author    uuid;
begin
  if not public.is_care_team() then
    raise exception 'Rôle non autorisé à remplir la checklist.' using errcode = '42501';
  end if;

  v_author := (select auth.uid());
  if v_author is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  insert into public.checklists_securite (
    intervention_id, phase, salle_prete, instrumentiste_prete, probleme,
    alerte_chirurgien, acte_annule, rien_a_signaler, commentaire, created_by
  ) values (
    p_intervention_id, p_phase, p_salle_prete, p_instrumentiste_prete, p_probleme,
    p_alerte_chirurgien, p_acte_annule, p_rien_a_signaler, p_commentaire, v_author
  )
  on conflict (intervention_id, phase) do update
    set salle_prete = excluded.salle_prete,
        instrumentiste_prete = excluded.instrumentiste_prete,
        probleme = excluded.probleme,
        alerte_chirurgien = excluded.alerte_chirurgien,
        acte_annule = excluded.acte_annule,
        rien_a_signaler = excluded.rien_a_signaler,
        commentaire = excluded.commentaire
  returning * into v_checklist;

  if p_alerte_chirurgien then
    insert into public.alertes (intervention_id, emetteur_id, destinataire_role, severite, message)
    values (
      p_intervention_id, v_author, 'chirurgien', 'critique',
      coalesce(nullif(p_commentaire, ''), 'Alerte chirurgien demandée depuis la checklist de sécurité.')
    );
  end if;

  if p_acte_annule then
    update public.interventions set statut = 'annulee' where id = p_intervention_id;
  end if;

  return v_checklist;
end;
$fn$;

/**
 * Declare the consumables opened for an intervention.
 *
 * Recorded before the operation because the closing reconciliation needs a
 * starting number it can trust. Declaring it afterwards would let the initial
 * count be adjusted to fit whatever remained, which would make the whole
 * count check meaningless.
 */
create or replace function public.declarer_consommables(
  p_intervention_id uuid,
  p_lignes          jsonb   -- [{"consommable_id": uuid, "quantite_initiale": int}, ...]
)
returns setof public.intervention_consommables
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.has_role('panseur', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à déclarer les consommables.' using errcode = '42501';
  end if;

  if p_lignes is null or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Aucun consommable déclaré.' using errcode = 'P0001';
  end if;

  return query
  insert into public.intervention_consommables (intervention_id, consommable_id, quantite_initiale)
  select p_intervention_id,
         (l->>'consommable_id')::uuid,
         (l->>'quantite_initiale')::integer
    from jsonb_array_elements(p_lignes) l
  on conflict (intervention_id, consommable_id) do update
    set quantite_initiale = excluded.quantite_initiale
  returning *;
end;
$fn$;

grant execute on function public.scanner_boite_intervention(uuid, text) to authenticated;
grant execute on function public.enregistrer_checklist(uuid, public.verif_phase, boolean, boolean, boolean, boolean, boolean, boolean, text) to authenticated;
grant execute on function public.declarer_consommables(uuid, jsonb) to authenticated;
