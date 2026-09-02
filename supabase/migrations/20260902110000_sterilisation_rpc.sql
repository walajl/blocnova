-- ============================================================================
-- BlocNova — sterilisation workflow
--
-- The rules of the CSSD live here rather than in the app. A tray cannot be
-- declared sterile because a screen allowed it; it becomes sterile because the
-- database was satisfied that every instrument was accounted for and both
-- indicators passed. The phone is one client among several, and a future web
-- client, an import script or a direct API call must all obey the same rules.
-- ============================================================================

/**
 * Assemble a new instrument tray.
 *
 * The QR payload is generated here, never by the caller. A client-supplied
 * identifier could be guessed, reused, or derived from the tray code — and a
 * forged label means an unsterile tray passing verification in theatre. 32
 * random bytes from the server are not predictable by anyone holding the app.
 */
create or replace function public.creer_boite(
  p_code        text,
  p_libelle     text,
  p_type        text,
  p_instruments jsonb          -- [{"instrument_id": uuid, "quantite_attendue": int}, ...]
)
returns public.boites
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_boite public.boites;
  v_count integer;
begin
  if not public.has_role('agent_sterilisation', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à composer une boîte.' using errcode = '42501';
  end if;

  if p_instruments is null or jsonb_array_length(p_instruments) = 0 then
    raise exception 'Une boîte doit contenir au moins un instrument.' using errcode = 'P0001';
  end if;

  insert into public.boites (code, libelle, type, qr_hash, statut)
  values (
    p_code, p_libelle, p_type,
    encode(extensions.gen_random_bytes(32), 'hex'),
    'en_composition'
  )
  returning * into v_boite;

  insert into public.boite_instruments (boite_id, instrument_id, quantite_attendue)
  select v_boite.id,
         (elem->>'instrument_id')::uuid,
         (elem->>'quantite_attendue')::integer
    from jsonb_array_elements(p_instruments) elem;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Composition invalide.' using errcode = 'P0001';
  end if;

  return v_boite;
end;
$fn$;

/**
 * Record a verification pass over a tray.
 *
 * The manual requires every instrument to be checked before a tray may be
 * validated, so completeness is decided here from the tray's own composition
 * rather than from whatever the client chose to send. A caller that omits an
 * instrument, or reports fewer than expected, is refused — the omission is
 * exactly the case the check exists to catch.
 */
create or replace function public.verifier_boite(
  p_boite_id uuid,
  p_phase    public.verif_phase,
  p_lignes   jsonb,             -- [{"instrument_id": uuid, "present": bool, "quantite_constatee": int}, ...]
  p_commentaire text default null
)
returns public.boite_verifications
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_verif   public.boite_verifications;
  v_profile uuid;
  v_manquants text;
begin
  if not public.has_role('agent_sterilisation', 'instrumentiste', 'surveillant', 'chef_service') then
    raise exception 'Rôle non autorisé à vérifier une boîte.' using errcode = '42501';
  end if;

  v_profile := (select auth.uid());
  if v_profile is null then
    raise exception 'Session requise.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.boites where id = p_boite_id) then
    raise exception 'Boîte introuvable.' using errcode = 'P0002';
  end if;

  -- Every instrument the tray is supposed to contain must be reported present
  -- in at least the expected quantity. Compared against the composition, not
  -- against the payload, so omitting a line cannot pass as a clean check.
  select string_agg(i.libelle, ', ' order by i.libelle)
    into v_manquants
    from public.boite_instruments bi
    join public.instruments i on i.id = bi.instrument_id
   where bi.boite_id = p_boite_id
     and not exists (
       select 1
         from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) l
        where (l->>'instrument_id')::uuid = bi.instrument_id
          and coalesce((l->>'present')::boolean, false)
          and coalesce((l->>'quantite_constatee')::integer, 0) >= bi.quantite_attendue
     );

  if v_manquants is not null then
    raise exception 'Vérification incomplète. Instruments manquants ou en quantité insuffisante : %', v_manquants
      using errcode = 'P0001';
  end if;

  insert into public.boite_verifications (boite_id, phase, verifie_par, complete, commentaire)
  values (p_boite_id, p_phase, v_profile, true, p_commentaire)
  returning * into v_verif;

  insert into public.boite_verification_lignes (verification_id, instrument_id, present, quantite_constatee)
  select v_verif.id,
         (l->>'instrument_id')::uuid,
         coalesce((l->>'present')::boolean, false),
         coalesce((l->>'quantite_constatee')::integer, 0)
    from jsonb_array_elements(p_lignes) l;

  -- A complete pre-sterilisation check is what releases the tray to the autoclave.
  if p_phase = 'avant_sterilisation' then
    update public.boites set statut = 'a_steriliser' where id = p_boite_id;
  end if;

  return v_verif;
end;
$fn$;

grant execute on function public.creer_boite(text, text, text, jsonb) to authenticated;
grant execute on function public.verifier_boite(uuid, public.verif_phase, jsonb, text) to authenticated;
