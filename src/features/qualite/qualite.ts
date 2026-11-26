import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import type { EtapeRetraitement } from '@/features/sterilisation/types';
import type { BlocNovaClient } from '@/lib/supabase';

/*
 * Priorité 1 des Recommandations (1.8) : retraitement, blocage, comptage des
 * instruments, indicateur biologique, non-conformités, préparation du jour.
 * Chaque geste passe par une fonction de la base, qui refuse et dit pourquoi.
 *
 * ponytail: `src/types/database.ts` ne connaît pas encore ces tables (pas de
 * CLI Supabase sur ce PC) ; un client non typé le temps de régénérer les types.
 */
type Reponse<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface ClientLibre {
  rpc<T>(nom: string, args?: Record<string, unknown>): Reponse<T>;
  from(table: string): {
    select(colonnes: string): {
      eq(colonne: string, valeur: unknown): { order(colonne: string, o?: { ascending: boolean }): Reponse<unknown[]> };
      order(colonne: string, o?: { ascending: boolean }): { limit(n: number): Reponse<unknown[]> };
    };
  };
}
const libre = (client: BlocNovaClient) => client as unknown as ClientLibre;

async function appel<T>(client: BlocNovaClient, nom: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await libre(client).rpc<T>(nom, args);
  if (error) throw new Error(error.message);
  return data as T;
}

function useGeste<A>(executer: (client: BlocNovaClient, a: A) => Promise<unknown>) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: (a: A) => executer(client!, a),
    // Un geste change la boîte, le cycle ou l'intervention : tout ce qui les montre se relit.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sterilisation'] });
      void qc.invalidateQueries({ queryKey: ['qualite'] });
      void qc.invalidateQueries({ queryKey: ['interventions'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// --- Retraitement et blocage ---------------------------------------------------

export interface PassageRetraitement {
  id: string;
  etape: EtapeRetraitement;
  conforme: boolean;
  commentaire: string | null;
  fait_le: string;
  auteur: { nom: string; prenom: string } | null;
}

export function useRetraitements(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'retraitements', boiteId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('boite_retraitements')
        .select('id, etape, conforme, commentaire, fait_le, auteur:profiles!boite_retraitements_fait_par_fkey(nom, prenom)')
        .eq('boite_id', boiteId!)
        .order('fait_le', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as PassageRetraitement[];
    },
    enabled: !!client && !!boiteId,
  });
}

export const useEtapeRetraitement = () =>
  useGeste((c, a: { boiteId: string; etape: EtapeRetraitement; conforme: boolean; commentaire?: string }) =>
    appel(c, 'etape_retraitement', {
      p_boite_id: a.boiteId,
      p_etape: a.etape,
      p_conforme: a.conforme,
      p_commentaire: a.commentaire || null,
    }),
  );

/** A non-conformity on a tray, outside a case (capability « signaler »). */
export const useSignalerNonConformite = () =>
  useGeste((c, a: { boiteId: string; categorie: string; gravite: 'info' | 'warning' | 'critical'; description: string }) =>
    appel(c, 'signaler_non_conformite', { p_categorie: a.categorie, p_description: a.description, p_gravite: a.gravite, p_boite_id: a.boiteId }));

export const useBloquerBoite = () =>
  useGeste((c, a: { boiteId: string; motif: string }) => appel(c, 'bloquer_boite', { p_boite_id: a.boiteId, p_motif: a.motif }));

export const useRemettreEnService = () =>
  useGeste((c, a: { boiteId: string; commentaire: string }) =>
    appel(c, 'remettre_en_service', { p_boite_id: a.boiteId, p_commentaire: a.commentaire }),
  );

// --- Indicateur biologique ----------------------------------------------------

export const useCloturerAttenteBi = () =>
  useGeste((c, a: { cycleId: string; physico: boolean }) =>
    appel(c, 'cloturer_cycle_attente_bi', { p_cycle_id: a.cycleId, p_physico: a.physico }),
  );

export const useLireIndicateur = () =>
  useGeste((c, a: { cycleId: string; conforme: boolean; commentaire?: string }) =>
    appel(c, 'lire_indicateur_biologique', { p_cycle_id: a.cycleId, p_conforme: a.conforme, p_commentaire: a.commentaire || null }),
  );

// --- Comptage des instruments ------------------------------------------------------

export type MomentComptage = 'initial' | 'intermediaire' | 'final';

export interface LigneComptee {
  boite_id: string;
  moment: MomentComptage;
  instrument_id: string;
  attendu: number;
  compte: number;
  compte_at: string;
}

export function useComptagesInstruments(interventionId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'comptages', interventionId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('comptages_instruments')
        .select('boite_id, moment, instrument_id, attendu, compte, compte_at')
        .eq('intervention_id', interventionId!)
        .order('compte_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as LigneComptee[];
    },
    enabled: !!client && !!interventionId,
  });
}

/** Renvoie le nombre de lignes en écart ; au comptage final, un écart ouvre une non-conformité. */
export const useCompterBoite = () =>
  useGeste((c, a: { interventionId: string; boiteId: string; moment: MomentComptage; lignes: { instrument_id: string; compte: number }[] }) =>
    appel<number>(c, 'compter_boite', {
      p_intervention_id: a.interventionId,
      p_boite_id: a.boiteId,
      p_moment: a.moment,
      p_lignes: a.lignes,
    }),
  );

// --- Non-conformités ------------------------------------------------------------

export interface NonConformite {
  id: string;
  categorie: 'materiel' | 'sterilite' | 'patient' | 'comptage' | 'autre';
  description: string;
  gravite: 'info' | 'warning' | 'critique';
  declaree_at: string;
  echeance: string | null;
  resolue_at: string | null;
  action_corrective: string | null;
  resolution: string | null;
  intervention_id: string | null;
  assigne_a: string | null;
  boite: { id: string; code: string } | null;
  auteur: { nom: string; prenom: string } | null;
  assigne: { nom: string; prenom: string } | null;
}

export function useNonConformites() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'non-conformites'],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('anomalies')
        .select(
          'id, categorie, description, gravite, declaree_at, echeance, resolue_at, action_corrective, resolution, ' +
            'intervention_id, assigne_a, boite:boites(id, code), ' +
            'auteur:profiles!anomalies_declaree_par_fkey(nom, prenom), assigne:profiles!anomalies_assigne_a_fkey(nom, prenom)',
        )
        .order('declaree_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as NonConformite[];
    },
    enabled: !!client,
    refetchInterval: 60_000,
  });
}

export const useAssignerAnomalie = () =>
  useGeste((c, a: { id: string; assigneA: string; echeance: string | null }) =>
    appel(c, 'assigner_anomalie', { p_anomalie_id: a.id, p_assigne_a: a.assigneA, p_echeance: a.echeance }),
  );

export const useCloturerAnomalie = () =>
  useGeste((c, a: { id: string; action: string }) => appel(c, 'cloturer_anomalie', { p_anomalie_id: a.id, p_action_corrective: a.action }));

// --- Préparation du jour -------------------------------------------------------

export interface BesoinDuJour {
  intervention_id: string;
  numero: number;
  debut: string;
  salle: string | null;
  acte: string;
  type_boite: string;
  quantite: number;
  associees: number;
  disponibles: number;
}

/** Jour au format AAAA-MM-JJ, heure de Tunis. */
export function usePreparationJour(jour: string) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'preparation', jour],
    queryFn: () => appel<BesoinDuJour[]>(client!, 'preparation_jour', { p_jour: jour }),
    enabled: !!client,
    refetchInterval: 60_000,
  });
}

export { etatBesoin } from './besoins';

// --- Nettoyage des salles, emplacement des boîtes, journal (1.9) -------------

export const ITEMS_NETTOYAGE = ['dechets', 'surfaces', 'sol', 'equipements', 'linge'] as const;

export const useValiderNettoyage = () =>
  useGeste((c, a: { salleId: string; items: Record<(typeof ITEMS_NETTOYAGE)[number], boolean> }) =>
    appel(c, 'valider_nettoyage', { p_salle_id: a.salleId, p_items: a.items }),
  );

export const useRangerBoite = () =>
  useGeste((c, a: { boiteId: string; emplacement: string }) =>
    appel(c, 'ranger_boite', { p_boite_id: a.boiteId, p_emplacement: a.emplacement }),
  );

export interface Mouvement {
  id: string;
  emplacement: string;
  fait_le: string;
  auteur: { nom: string; prenom: string } | null;
}

export function useMouvements(boiteId: string | undefined) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'mouvements', boiteId ?? ''],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('boite_mouvements')
        .select('id, emplacement, fait_le, auteur:profiles!boite_mouvements_fait_par_fkey(nom, prenom)')
        .eq('boite_id', boiteId!)
        .order('fait_le', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Mouvement[];
    },
    enabled: !!client && !!boiteId,
  });
}

export interface LigneJournal {
  id: string;
  action: string;
  table_name: string;
  record_id: string | null;
  created_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  actor_id: string | null;
}

/** Le journal d'audit (lecture réservée au chef de service par la base). */
export function useJournal() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'journal'],
    queryFn: async () => {
      const { data, error } = await libre(client!)
        .from('audit_logs')
        // Pas de clé étrangère vers profiles : le nom se retrouve dans la liste du personnel.
        .select('id, action, table_name, record_id, created_at, old_data, new_data, actor_id')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as LigneJournal[];
    },
    enabled: !!client,
  });
}

// --- 2.0 : stocks, matériel suivi, implants, prélèvements, gardes ---------------

export interface ArticleStock {
  id: string;
  code: string;
  libelle: string;
  type: string;
  stock: number;
  seuil_alerte: number;
  prix_unitaire: number | null;
}

export interface EntreeLot {
  consommable_id: string;
  lot: string | null;
  peremption: string | null;
  quantite: number;
  fait_at: string;
}

function useListe<T>(cle: unknown[], table: string, colonnes: string, ordre: string, filtre?: [string, unknown]) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', ...cle],
    queryFn: async () => {
      const requete = libre(client!).from(table).select(colonnes);
      const { data, error } = await (filtre ? requete.eq(filtre[0], filtre[1]).order(ordre, { ascending: false }) : requete.order(ordre, { ascending: true }).limit(500));
      if (error) throw new Error(error.message);
      return (data ?? []) as T[];
    },
    enabled: !!client && (!filtre || !!filtre[1]),
  });
}

export const useStocks = () => useListe<ArticleStock>(['stocks'], 'consommables', 'id, code, libelle, type, stock, seuil_alerte, prix_unitaire', 'libelle');
/** Les entrées avec date de péremption, pour repérer les lots à surveiller. */
export const useLots = () => useListe<EntreeLot>(['lots'], 'stock_mouvements', 'consommable_id, lot, peremption, quantite, fait_at, sens', 'peremption');

export const useEntreeStock = () =>
  useGeste((c, a: { id: string; quantite: number; lot?: string; peremption?: string | null }) =>
    appel(c, 'entree_stock', { p_consommable_id: a.id, p_quantite: a.quantite, p_lot: a.lot || null, p_peremption: a.peremption || null }),
  );
export const useInventaire = () =>
  useGeste((c, a: { id: string; quantite: number }) => appel(c, 'inventaire_stock', { p_consommable_id: a.id, p_quantite: a.quantite }));
export const useSeuil = () =>
  useGeste((c, a: { id: string; seuil: number }) => appel(c, 'seuil_stock', { p_consommable_id: a.id, p_seuil: a.seuil }));

export type CategorieMateriel = 'endoscope' | 'coelioscopie' | 'electrochirurgie' | 'aspiration' | 'instrument' | 'autre';
export interface Materiel {
  id: string;
  code: string;
  libelle: string;
  categorie: CategorieMateriel;
  numero_serie: string | null;
  statut: 'disponible' | 'hors_service';
  motif_hors_service: string | null;
}
export interface ControleMateriel {
  id: string;
  moment: string;
  conforme: boolean;
  etancheite: boolean | null;
  commentaire: string | null;
  fait_at: string;
  auteur: { nom: string; prenom: string } | null;
}

export const useMateriels = () =>
  useListe<Materiel>(['materiels'], 'materiels', 'id, code, libelle, categorie, numero_serie, statut, motif_hors_service', 'code');
export const useControles = (materielId: string | undefined) =>
  useListe<ControleMateriel>(
    ['controles', materielId ?? ''],
    'controles_materiel',
    'id, moment, conforme, etancheite, commentaire, fait_at, auteur:profiles!controles_materiel_fait_par_fkey(nom, prenom)',
    'fait_at',
    ['materiel_id', materielId],
  );
export const useControlerMateriel = () =>
  useGeste((c, a: { id: string; moment: string; items: Record<string, boolean>; etancheite: boolean | null; commentaire?: string }) =>
    appel(c, 'controler_materiel', {
      p_materiel_id: a.id,
      p_moment: a.moment,
      p_items: a.items,
      p_etancheite: a.etancheite,
      p_commentaire: a.commentaire || null,
    }),
  );
export const useRemettreMateriel = () =>
  useGeste((c, a: { id: string; commentaire: string }) => appel(c, 'remettre_materiel_en_service', { p_materiel_id: a.id, p_commentaire: a.commentaire }));
export const useCreerMateriel = () =>
  useGeste((c, a: { code: string; libelle: string; categorie: CategorieMateriel; serie?: string }) =>
    appel(c, 'creer_materiel', { p_code: a.code, p_libelle: a.libelle, p_categorie: a.categorie, p_numero_serie: a.serie || null }),
  );

export interface Implant {
  id: string;
  designation: string;
  reference: string;
  lot: string;
  peremption: string | null;
  taille: string | null;
  statut: 'pose' | 'ouvert_non_utilise';
  enregistre_at: string;
}
export interface Prelevement {
  id: string;
  nature: string;
  site: string;
  contenant: string;
  conservation: string | null;
  transmis_a: string;
  transmis_at: string;
}
export const useImplants = (cas: string | undefined) =>
  useListe<Implant>(['implants', cas ?? ''], 'intervention_implants', 'id, designation, reference, lot, peremption, taille, statut, enregistre_at', 'enregistre_at', ['intervention_id', cas]);
export const usePrelevements = (cas: string | undefined) =>
  useListe<Prelevement>(['prelevements', cas ?? ''], 'intervention_prelevements', 'id, nature, site, contenant, conservation, transmis_a, transmis_at', 'transmis_at', ['intervention_id', cas]);
export const useEnregistrerImplant = () =>
  useGeste((c, a: { cas: string; designation: string; reference: string; lot: string; peremption: string | null; taille: string; statut: 'pose' | 'ouvert_non_utilise' }) =>
    appel(c, 'enregistrer_implant', {
      p_intervention_id: a.cas,
      p_designation: a.designation,
      p_reference: a.reference,
      p_lot: a.lot,
      p_peremption: a.peremption || null,
      p_taille: a.taille || null,
      p_statut: a.statut,
    }),
  );
export const useEnregistrerPrelevement = () =>
  useGeste((c, a: { cas: string; nature: string; site: string; contenant: string; conservation: string; concordante: boolean; transmisA: string }) =>
    appel(c, 'enregistrer_prelevement', {
      p_intervention_id: a.cas,
      p_nature: a.nature,
      p_site: a.site,
      p_contenant: a.contenant,
      p_conservation: a.conservation || null,
      p_demande_concordante: a.concordante,
      p_transmis_a: a.transmisA,
    }),
  );

export interface Garde {
  id: string;
  jour: string;
  type: 'jour' | 'nuit' | 'astreinte';
  profile_id: string;
  personne: { nom: string; prenom: string; role: string } | null;
}
export function useGardes() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', 'gardes'],
    queryFn: async () => {
      const { data, error } = await client!
        .from('gardes')
        .select('id, jour, type, profile_id, personne:profiles!gardes_profile_id_fkey(nom, prenom, role)')
        .gte('jour', aujourdhui())
        .order('jour', { ascending: true })
        .limit(500);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Garde[];
    },
    enabled: !!client,
  });
}
export const usePlanifierGarde = () =>
  useGeste((c, a: { personne: string; jour: string; type: Garde['type'] }) =>
    appel(c, 'planifier_garde', { p_profile_id: a.personne, p_jour: a.jour, p_type: a.type }),
  );
export const useAnnulerGarde = () => useGeste((c, id: string) => appel(c, 'annuler_garde', { p_garde_id: id }));

// --- 2.1 : réservations, remplacements, composition, historique, tâches, coûts ---

export interface Reservation {
  boite_id: string;
  secours: boolean;
  boite: { code: string; libelle: string; statut: string; type: string | null } | null;
}
export const useReservations = (cas: string | undefined) =>
  useListe<Reservation>(['reservations', cas ?? ''], 'reservations_boite', 'boite_id, secours, boite:boites(code, libelle, statut, type)', 'reserve_le', ['intervention_id', cas]);
export const useReserver = () =>
  useGeste((c, a: { cas: string; boiteId: string; secours: boolean }) =>
    appel(c, 'reserver_boite', { p_intervention_id: a.cas, p_boite_id: a.boiteId, p_secours: a.secours }));
export const useAnnulerReservation = () =>
  useGeste((c, a: { cas: string; boiteId: string }) => appel(c, 'annuler_reservation', { p_intervention_id: a.cas, p_boite_id: a.boiteId }));

export interface Remplacement {
  boite_id: string;
  code: string;
  libelle: string;
  type: string | null;
  emplacement: string | null;
  date_expiration: string | null;
  sachet: boolean;
  instruments_communs: number;
}
function useRpc<T>(cle: unknown[], nom: string, args: Record<string, unknown>, actif = true) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['qualite', ...cle],
    queryFn: () => appel<T[]>(client!, nom, args),
    enabled: !!client && actif,
  });
}
export const useRemplacementsPossibles = (boiteId: string | null) =>
  useRpc<Remplacement>(['remplacements', boiteId], 'remplacements_possibles', { p_boite_id: boiteId }, !!boiteId);
export const useRemplacer = () =>
  useGeste((c, a: { cas: string; ancienne: string; nouvelle: string; motif: string }) =>
    appel(c, 'remplacer_boite', { p_intervention_id: a.cas, p_ancienne_id: a.ancienne, p_nouvelle_id: a.nouvelle, p_motif: a.motif }));

export const useModifierComposition = () =>
  useGeste((c, a: { boiteId: string; instrumentId: string; quantite: number; motif: string }) =>
    appel(c, 'modifier_composition', { p_boite_id: a.boiteId, p_instrument_id: a.instrumentId, p_quantite: a.quantite, p_motif: a.motif }));

export interface EvenementBoite {
  quand: string;
  quoi: 'statut' | 'retraitement' | 'cycle' | 'intervention' | 'emplacement' | 'non_conformite' | 'cloture_nc' | 'composition' | 'remplacement';
  detail: string | null;
  par: string | null;
}
export const useJournalBoite = (boiteId: string | undefined) =>
  useRpc<EvenementBoite>(['journal-boite', boiteId], 'historique_boite', { p_boite_id: boiteId }, !!boiteId);

export interface TacheSterilisation {
  boite_id: string;
  code: string;
  libelle: string;
  type: string | null;
  statut: string;
  etape: string | null;
  depuis: string;
  immobilisee: boolean;
  besoin_le: string | null;
  pris_par: string | null;
}
export const useTaches = () => useRpc<TacheSterilisation>(['taches'], 'taches_sterilisation', { p_heures: 24 });
export const usePrendreBoite = () => useGeste((c, boiteId: string) => appel(c, 'prendre_boite', { p_boite_id: boiteId }));

export interface CoutIntervention {
  intervention_id: string;
  numero: number | null;
  jour: string;
  acte: string;
  salle: string | null;
  cout: number;
  lignes_sans_prix: number;
}
export interface ConsommationArticle {
  consommable_id: string;
  code: string;
  libelle: string;
  sorties: number;
  entrees: number;
  cout: number | null;
}
export const useCouts = (debut: string, fin: string) =>
  useRpc<CoutIntervention>(['couts', debut, fin], 'couts_periode', { p_debut: debut, p_fin: fin });
export const useConsommation = (debut: string, fin: string) =>
  useRpc<ConsommationArticle>(['consommation', debut, fin], 'consommation_periode', { p_debut: debut, p_fin: fin });

// --- 2.2 : retards, charge, photos de non-conformité, anonymisation ---

export const MOTIFS_RETARD = ['materiel_indisponible', 'preparation_tardive', 'consommable_manquant', 'salle_non_prete',
  'equipe_incomplete', 'patient_non_pret', 'urgence', 'autre'] as const;
export type MotifRetard = (typeof MOTIFS_RETARD)[number];
export interface HorairesIntervention {
  id: string;
  date_prevue: string;
  heure_debut: string | null;
  motif_retard: MotifRetard | null;
  retard_commentaire: string | null;
}
export const useHoraires = (cas: string | undefined) =>
  useListe<HorairesIntervention>(['horaires', cas ?? ''], 'interventions', 'id, date_prevue, heure_debut, motif_retard, retard_commentaire', 'date_prevue', ['id', cas]);
export const useDeclarerRetard = () =>
  useGeste((c, a: { cas: string; motif: MotifRetard; commentaire: string }) =>
    appel(c, 'declarer_retard', { p_intervention_id: a.cas, p_motif: a.motif, p_commentaire: a.commentaire }));

export interface LigneRetard {
  dimension: 'salle' | 'acte' | 'cause';
  valeur: string;
  interventions: number;
  en_retard: number;
  retard_moyen_min: number;
}
export const useStatistiquesRetards = (debut: string, fin: string) =>
  useRpc<LigneRetard>(['retards', debut, fin], 'statistiques_retards', { p_debut: debut, p_fin: fin });

export interface ChargePersonne {
  profile_id: string;
  nom: string;
  prenom: string;
  role: string;
  absent: boolean;
  interventions: number;
  garde: string | null;
}
export const useChargePersonnel = (jour: string, actif = true) =>
  useRpc<ChargePersonne>(['charge', jour], 'charge_personnel', { p_jour: jour }, actif);

export const usePhotosNc = (ncId: string, actif: boolean) =>
  useListe<{ id: string; contenu: string; ajoute_le: string }>(['photos-nc', actif ? ncId : ''], 'anomalie_photos', 'id, contenu, ajoute_le', 'ajoute_le', ['anomalie_id', actif ? ncId : '']);
export const useJoindrePhotoNc = () =>
  useGeste((c, a: { id: string; contenu: string }) => appel(c, 'joindre_photo_anomalie', { p_anomalie_id: a.id, p_contenu: a.contenu }));

export const useAnonymiser = () => useGeste((c, avant: string) => appel<number>(c, 'anonymiser_patients', { p_avant: avant }));
