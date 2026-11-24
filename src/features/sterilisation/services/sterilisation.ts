import { api, usingSpring } from '@/lib/api';
import type { BlocNovaClient } from '@/lib/supabase';
import type { Json } from '@/types/database';

import type {
  Autoclave,
  Boite,
  CompositionLine,
  CycleAutoclave,
  CycleStatus,
  Instrument,
  VerificationLine,
} from '../types';
import { MODELE, type Empreinte, type Proposition } from './reconnaissance';

/**
 * Data access for the sterilisation module.
 *
 * Plain functions taking the client, rather than hooks, so the query logic can
 * be read and tested without a React tree. The hooks in ../hooks wrap these.
 *
 * Every write goes through an RPC rather than a table insert: the workflow
 * rules — complete verification before release, both indicators before sterile —
 * live in Postgres, and reaching around them from the client would defeat the
 * point of putting them there.
 */

// Les « as » de ce fichier : etape_retraitement et bi_statut sont du texte pour les types générés,
// restreint par une contrainte CHECK dans la base ; la valeur reçue est donc toujours l'une des attendues.
function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('Réponse vide du serveur.');
  return result.data;
}

export async function listBoites(client: BlocNovaClient): Promise<Boite[]> {
  if (usingSpring()) return api.get<Boite[]>('/api/sterilisation/boites');

  return unwrap(
    await client
      .from('boites')
      .select(BOITE)
      .order('code'),
  ) as Boite[];
}

export async function getBoite(client: BlocNovaClient, id: string): Promise<Boite> {
  if (usingSpring()) return api.get<Boite>(`/api/sterilisation/boites/${id}`);

  return unwrap(
    await client
      .from('boites')
      .select(BOITE)
      .eq('id', id)
      .single(),
  );
}

const BOITE =
  'id, code, libelle, type, qr_hash, numero_lot, statut, date_sterilisation, date_expiration, cycle_count, etape_retraitement, motif_indisponibilite, emplacement';

/**
 * La boîte d'une étiquette lue. Toute l'équipe lit les boîtes (RLS) : chaque
 * rôle peut ouvrir la fiche du plateau qu'il a sous les yeux.
 */
export async function boiteParEtiquette(client: BlocNovaClient, secret: string): Promise<Boite | null> {
  if (usingSpring()) return (await listBoites(client)).find((b) => b.qr_hash === secret) ?? null;

  const { data, error } = await client.from('boites').select(BOITE).eq('qr_hash', secret).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Boite | null;
}

/**
 * La boîte d'un code tapé, celui imprimé sous le QR. Pour consulter : un code
 * se lit et se devine, il ne prouve aucune lecture d'étiquette.
 */
export async function boiteParCode(client: BlocNovaClient, code: string): Promise<Boite | null> {
  const voulu = code.trim();
  if (usingSpring()) {
    return (await listBoites(client)).find((b) => b.code.toUpperCase() === voulu.toUpperCase()) ?? null;
  }

  // ilike pour ignorer la casse ; ses jokers % et _ tapés par erreur restent des lettres.
  const motif = voulu.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await client.from('boites').select(BOITE).ilike('code', motif).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Boite | null;
}

export interface UtilisationBoite {
  scanne_at: string;
  intervention: {
    id: string;
    date_prevue: string;
    acte: { libelle: string } | null;
    salle: { code: string } | null;
  } | null;
}

/**
 * Les interventions où la boîte a servi, les plus récentes d'abord, sans le
 * patient : ce que le rappel sanitaire remonte. Vide pour l'agent de
 * stérilisation, que la base tient hors du dossier opératoire.
 */
export async function utilisationsBoite(client: BlocNovaClient, boiteId: string): Promise<UtilisationBoite[]> {
  if (usingSpring()) return [];

  return unwrap(
    await client
      .from('intervention_boites')
      .select('scanne_at, intervention:interventions(id, date_prevue, acte:actes(libelle), salle:salles(code))')
      .eq('boite_id', boiteId)
      .order('scanne_at', { ascending: false })
      .limit(20),
  ) as unknown as UtilisationBoite[];
}

/** A tray's expected contents — the checklist the verification matrix is built from. */
export async function getComposition(
  client: BlocNovaClient,
  boiteId: string,
): Promise<CompositionLine[]> {
  const rows = usingSpring()
    ? await api.get<CompositionLine[]>(`/api/sterilisation/boites/${boiteId}/composition`)
    : (unwrap(
    await client
      .from('boite_instruments')
      .select('instrument_id, quantite_attendue, instrument:instruments(id, code, libelle, categorie)')
      .eq('boite_id', boiteId),
    ) as unknown as CompositionLine[]);

  return [...rows].sort((a, b) => a.instrument.libelle.localeCompare(b.instrument.libelle, 'fr'));
}

export async function listInstruments(client: BlocNovaClient): Promise<Instrument[]> {
  if (usingSpring()) return api.get<Instrument[]>('/api/sterilisation/instruments');

  return unwrap(
    await client.from('instruments').select('id, code, libelle, categorie').order('libelle'),
  );
}

/**
 * Les empreintes apprises, pour la reconnaissance par photo.
 *
 * Elles ne passent pas par le service Spring : la comparaison se fait sur le
 * poste, et la base ne sert ici que de mémoire commune aux postes.
 */
export async function listEmpreintes(client: BlocNovaClient): Promise<Empreinte[]> {
  return unwrap(
    await client.from('instrument_empreintes').select('instrument_id, vecteur, origine').eq('modele', MODELE),
  ) as Empreinte[]; // `origine` is held to these two values by a check constraint
}

export async function enregistrerEmpreinte(
  client: BlocNovaClient,
  input: Empreinte,
): Promise<void> {
  const { error } = await client.rpc('enregistrer_empreinte', {
    p_instrument_id: input.instrument_id,
    p_vecteur: input.vecteur,
    p_modele: MODELE,
  });
  if (error) throw new Error(error.message);
}

export async function oublierEmpreintes(client: BlocNovaClient, instrumentId: string): Promise<void> {
  const { error } = await client.rpc('oublier_empreintes', { p_instrument_id: instrumentId });
  if (error) throw new Error(error.message);
}

/** Ce que l'IA a proposé et ce que l'agent a retenu (`null` : rien). */
export async function journaliserReconnaissance(
  client: BlocNovaClient,
  input: { propositions: Proposition[]; instrumentId: string | null; ms: number },
): Promise<void> {
  const { error } = await client.rpc('journaliser_reconnaissance', {
    p_modele: MODELE,
    p_propositions: input.propositions.map((p) => ({ ...p, score: Number(p.score.toFixed(3)) })),
    p_instrument_id: input.instrumentId ?? undefined,
    p_latency_ms: input.ms,
  });
  if (error) throw new Error(error.message);
}

export async function listAutoclaves(client: BlocNovaClient): Promise<Autoclave[]> {
  if (usingSpring()) return api.get<Autoclave[]>('/api/sterilisation/autoclaves');

  return unwrap(
    await client.from('autoclaves').select('id, code, modele, actif').eq('actif', true).order('code'),
  );
}

export async function listCycles(client: BlocNovaClient): Promise<CycleAutoclave[]> {
  if (usingSpring()) return api.get<CycleAutoclave[]>('/api/sterilisation/cycles');

  return unwrap(
    await client
      .from('cycles_autoclave')
      .select(
        'id, numero, autoclave_id, debut, fin, statut, bi_statut, temperature_c, pression_bar, validation_physico_chimique, test_biologique, duree_min, autoclave:autoclaves(code), cycle_boites(boite:boites(id, code, libelle, qr_hash))',
      )
      .order('debut', { ascending: false })
      .limit(50),
  ) as CycleAutoclave[];
}

export async function creerBoite(
  client: BlocNovaClient,
  input: {
    code: string;
    libelle: string;
    type: string | null;
    instruments: { instrument_id: string; quantite_attendue: number }[];
  },
): Promise<Boite> {
  if (usingSpring()) {
    return api.post<Boite>('/api/sterilisation/boites', {
      code: input.code,
      libelle: input.libelle,
      type: input.type,
      instruments: input.instruments,
    });
  }

  return unwrap(
    await client.rpc('creer_boite', {
      p_code: input.code,
      p_libelle: input.libelle,
      // The SQL function takes NULL here; generated types cannot say so for a
      // function argument without a default.
      p_type: input.type as string,
      p_instruments: input.instruments,
    }),
  ) as Boite;
}

/**
 * Submit a verification pass.
 *
 * The whole matrix is sent at once and the server decides whether it is
 * complete. The UI disabling its button is a courtesy; this call is what
 * actually refuses an incomplete check.
 */
export async function verifierBoite(
  client: BlocNovaClient,
  input: {
    boiteId: string;
    phase: 'avant_sterilisation' | 'avant_intervention' | 'apres_intervention';
    lignes: VerificationLine[];
    commentaire?: string;
  },
): Promise<void> {
  if (usingSpring()) {
    await api.post<unknown>(`/api/sterilisation/boites/${input.boiteId}/verification`, {
      phase: input.phase,
      lignes: input.lignes,
      commentaire: input.commentaire ?? null,
    });
    return;
  }

  const { error } = await client.rpc('verifier_boite', {
    p_boite_id: input.boiteId,
    p_phase: input.phase,
    p_lignes: input.lignes as unknown as Json,
    p_commentaire: input.commentaire ?? undefined,
  });
  if (error) throw new Error(error.message);
}

export async function demarrerCycle(
  client: BlocNovaClient,
  input: { autoclaveId: string; boiteIds: string[]; dureeMin?: number | null },
): Promise<CycleAutoclave> {
  if (usingSpring()) {
    return api.post<CycleAutoclave>('/api/sterilisation/cycles', {
      autoclaveId: input.autoclaveId,
      boiteIds: input.boiteIds,
      dureeMin: input.dureeMin ?? null,
    });
  }

  return unwrap(
    await client.rpc('demarrer_cycle', {
      p_autoclave_id: input.autoclaveId,
      p_boite_ids: input.boiteIds,
      p_duree_min: input.dureeMin ?? undefined,
    }),
  ) as CycleAutoclave;
}

export async function cloturerCycle(
  client: BlocNovaClient,
  input: {
    cycleId: string;
    physicoChimique: boolean;
    biologique: boolean;
    temperature?: number | null;
    pression?: number | null;
    commentaire?: string | null;
  },
): Promise<CycleAutoclave> {
  if (usingSpring()) {
    return api.post<CycleAutoclave>(`/api/sterilisation/cycles/${input.cycleId}/cloture`, {
      physico: input.physicoChimique,
      biologique: input.biologique,
      temperature: input.temperature ?? null,
      pression: input.pression ?? null,
      commentaire: input.commentaire ?? null,
    });
  }

  return unwrap(
    await client.rpc('cloturer_cycle', {
      p_cycle_id: input.cycleId,
      p_physico: input.physicoChimique,
      p_biologique: input.biologique,
      p_temperature: input.temperature ?? undefined,
      p_pression: input.pression ?? undefined,
      p_commentaire: input.commentaire ?? undefined,
    }),
  ) as CycleAutoclave;
}

/** Un passage de la boîte à l'autoclave, et qui l'a fait. */
export interface PassageAutoclave {
  cycle_id: string;
  debut: string;
  fin: string | null;
  statut: CycleStatus;
  autoclave: string | null;
  operateur: string | null;
}

/**
 * Carnet : « à chaque boîte, le nom de celui qui l'a stérilisée, à chaque
 * fois ». Le cycle portait déjà son opérateur ; il n'était affiché nulle part.
 */
export async function historiqueBoite(client: BlocNovaClient, boiteId: string): Promise<PassageAutoclave[]> {
  const lignes = unwrap(
    await client
      .from('cycle_boites')
      .select(
        'cycle:cycles_autoclave(id, debut, fin, statut, autoclave:autoclaves(code), operateur:profiles!cycles_autoclave_operateur_id_fkey(nom, prenom))',
      )
      .eq('boite_id', boiteId),
  );
  return lignes
    .map(({ cycle }) => ({
      cycle_id: cycle.id,
      debut: cycle.debut,
      fin: cycle.fin,
      statut: cycle.statut,
      autoclave: cycle.autoclave?.code ?? null,
      operateur: cycle.operateur ? `${cycle.operateur.prenom} ${cycle.operateur.nom}` : null,
    }))
    .sort((a, b) => b.debut.localeCompare(a.debut));
}

/** Les instruments qui figurent dans au moins une boîte : ceux à apprendre d'abord. */
export async function listInstrumentsEnBoite(client: BlocNovaClient): Promise<string[]> {
  if (usingSpring()) return [];
  const lignes = unwrap(await client.from('boite_instruments').select('instrument_id'));
  return [...new Set(lignes.map((l) => l.instrument_id))];
}

/** Les instruments dont le catalogue Holtex donne le dessin (les identifiants seuls, liste légère). */
export async function listInstrumentsAvecDessin(client: BlocNovaClient): Promise<string[]> {
  if (usingSpring()) return [];
  return unwrap(await client.from('instrument_dessins').select('instrument_id')).map((l) => l.instrument_id);
}

/** Le dessin d'un instrument, prêt pour `<Image source={{ uri }}>`, et d'où il vient. */
export async function dessinInstrument(
  client: BlocNovaClient,
  instrumentId: string,
): Promise<{ uri: string; source: string } | null> {
  const { data, error } = await client
    .from('instrument_dessins')
    .select('mime, contenu, source')
    .eq('instrument_id', instrumentId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { uri: `data:${data.mime};base64,${data.contenu}`, source: data.source } : null;
}
