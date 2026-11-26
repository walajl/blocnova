import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import type { BlocNovaClient } from '@/lib/supabase';

import type { PieceJointe } from './PhotoDocument';

export type TypeDocument = 'analyse' | 'imagerie' | 'autre';

/** Une pièce, sans son contenu : la liste reste légère, la pièce se charge à l'ouverture. */
export interface DocumentPatient {
  id: string;
  type: TypeDocument;
  libelle: string | null;
  mime: string;
  taille: number;
  created_at: string;
}

export interface TraceCycle {
  id: string;
  mime: string;
  taille: number;
  created_at: string;
}

function erreur(e: { message: string } | null) {
  if (e) throw new Error(e.message);
}

/** Ouvre une pièce dans un nouvel onglet (web) : le navigateur sait l'afficher et l'imprimer. */
export async function ouvrirPiece(client: BlocNovaClient, table: 'documents_patient' | 'traces_cycle', id: string) {
  const { data, error } = await client.from(table).select('mime, contenu').eq('id', id).single();
  erreur(error);
  if (Platform.OS !== 'web' || !data) return;
  const octets = Uint8Array.from(atob(data.contenu), (c) => c.charCodeAt(0));
  window.open(URL.createObjectURL(new Blob([octets], { type: data.mime })), '_blank');
}

export function useCreerPatient() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (p: {
      mrn: string;
      nom: string;
      prenom: string;
      dateNaissance: string | null;
      sexe: 'M' | 'F' | null;
      allergies: string[];
    }) => {
      const { data, error } = await client!.rpc('creer_patient', {
        p_mrn: p.mrn,
        p_nom: p.nom,
        p_prenom: p.prenom,
        // La fonction SQL accepte NULL ; les types générés ne savent pas le dire.
        p_date_naissance: p.dateNaissance as string,
        p_sexe: p.sexe as string,
        p_allergies: p.allergies,
      });
      erreur(error);
      return data!;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['planning', 'patients'] }),
  });
}

export function useDocumentsPatient(patientId: string | null) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['documents-patient', patientId],
    queryFn: async (): Promise<DocumentPatient[]> => {
      const { data, error } = await client!
        .from('documents_patient')
        .select('id, type, libelle, mime, taille, created_at')
        .eq('patient_id', patientId!)
        .order('created_at', { ascending: false });
      erreur(error);
      return (data ?? []) as DocumentPatient[];
    },
    enabled: !!client && !!patientId,
  });
}

export function useAjouterDocument(patientId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (input: { type: TypeDocument; libelle: string; piece: PieceJointe }) => {
      const { error } = await client!.rpc('ajouter_document_patient', {
        p_patient_id: patientId,
        p_type: input.type,
        p_libelle: input.libelle,
        p_mime: input.piece.mime,
        p_contenu: input.piece.contenu,
      });
      erreur(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents-patient', patientId] }),
  });
}

export function useTracesCycle(cycleId: string) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['traces-cycle', cycleId],
    queryFn: async (): Promise<TraceCycle[]> => {
      const { data, error } = await client!
        .from('traces_cycle')
        .select('id, mime, taille, created_at')
        .eq('cycle_id', cycleId)
        .order('created_at');
      erreur(error);
      return data ?? [];
    },
    enabled: !!client,
  });
}

export function useJoindreTrace(cycleId: string) {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (piece: PieceJointe) => {
      const { error } = await client!.rpc('joindre_trace_cycle', {
        p_cycle_id: cycleId,
        p_mime: piece.mime,
        p_contenu: piece.contenu,
      });
      erreur(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['traces-cycle', cycleId] }),
  });
}
