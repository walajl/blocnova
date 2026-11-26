import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/AuthProvider';
import type { AppRole } from '@/types/domain';

export interface Message {
  id: string;
  auteur_id: string;
  destinataire_id: string | null;
  equipe_id: string | null;
  corps: string;
  lu_at: string | null;
  /** My reading of a team message (RLS returns only mine): empty means unread for me. */
  lectures?: { profile_id: string }[];
  created_at: string;
  intervention_id: string | null;
  auteur: { nom: string; prenom: string; role: AppRole } | null;
  destinataire: { nom: string; prenom: string } | null;
  equipe: { nom: string } | null;
  boite: { id: string; code: string } | null;
}

export interface Collegue {
  id: string;
  nom: string;
  prenom: string;
  role: AppRole;
  matricule: string;
}

/** Les messages que la base laisse lire (RLS) : reçus, d'équipe, et envoyés. Relus toutes les 30 s. */
export function useMessages() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['messages'],
    queryFn: async (): Promise<Message[]> => {
      const { data, error } = await client!
        .from('messages')
        .select(
          'id, auteur_id, destinataire_id, equipe_id, corps, lu_at, created_at, intervention_id, ' +
            'auteur:profiles!messages_auteur_id_fkey(nom, prenom, role), ' +
            'destinataire:profiles!messages_destinataire_id_fkey(nom, prenom), ' +
            'equipe:equipes(nom), boite:boites(id, code), lectures:message_lectures(profile_id)',
        )
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Message[];
    },
    enabled: !!client,
    refetchInterval: 30_000,
  });
}

/** Les collègues actifs, à qui écrire. */
export function useCollegues() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ['messages', 'collegues'],
    queryFn: async (): Promise<Collegue[]> => {
      const { data, error } = await client!
        .from('profiles')
        .select('id, nom, prenom, role, matricule')
        .eq('actif', true)
        .order('nom');
      if (error) throw new Error(error.message);
      return (data ?? []) as Collegue[];
    },
    enabled: !!client,
    staleTime: 10 * 60_000,
  });
}

export function useEnvoyerMessage() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (input: {
      corps: string;
      destinataireId?: string;
      equipeId?: string;
      boiteId?: string;
      interventionId?: string;
    }) => {
      const { error } = await client!.rpc('envoyer_message', {
        p_corps: input.corps,
        p_destinataire_id: input.destinataireId,
        p_equipe_id: input.equipeId,
        p_boite_id: input.boiteId,
        p_intervention_id: input.interventionId,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['messages'] }),
  });
}

export function useMarquerLu() {
  const { client } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    // Never replayed after a reconnection: pressed offline, it fails at once and says so
    // (query-client.ts pauses offline mutations and replays them, which is wrong here).
    networkMode: 'always',
    retry: false,
    mutationFn: async (id: string) => {
      const { error } = await client!.rpc('marquer_message_lu', { p_message_id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['messages'] }),
  });
}
