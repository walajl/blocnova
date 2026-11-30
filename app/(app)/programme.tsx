import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Input,
  Screen,
  SkeletonList,
  Text,
} from '@/components/ui';
import { aujourdhui, useAbsences } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { DossierPatient } from '@/features/documents/DossierPatient';
import { NouveauPatient } from '@/features/documents/NouveauPatient';
import { ProgrammeDuJour } from '@/features/interventions/components/ProgrammeDuJour';
import { nomSalle } from '@/features/interventions/types';
import { useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { peut } from '@/features/navigation/capabilities';
import {
  useActes,
  useEquipe,
  usePatients,
  usePlanifierIntervention,
  useSalles,
} from '@/features/planning/hooks/usePlanning';
import { useTranslation } from '@/i18n';
import { heureTunis, jourTunis } from '@/lib/tunis';
import { space } from '@/theme/tokens';

/**
 * Le programme opératoire.
 *
 * C'est l'écran qui manquait. Rien, nulle part, ne permettait de programmer une
 * intervention : les cas venaient tous du seed. Le chef de service compose
 * pourtant le programme du lendemain, et c'est le point de départ de tout le
 * reste — sans intervention, il n'y a ni plateau à monter, ni comptage, ni
 * compte-rendu.
 *
 * Aucune règle n'est vérifiée ici. `planifier_intervention()` refuse le rôle qui
 * n'a rien à y faire, la salle déjà prise et l'équipe incohérente ; l'écran se
 * contente de transmettre et d'afficher le refus tel quel. Recopier ces
 * contrôles dans le client les ferait diverger, et deux planificateurs
 * simultanés ne verraient pas le conflit que la base, elle, voit.
 */
export default function ProgrammeScreen() {
  const { t } = useTranslation();
  const { role } = useAuth();

  const { data: patients, isPending: pPatients } = usePatients();
  const { data: actes, isPending: pActes } = useActes();
  const { data: salles, isPending: pSalles } = useSalles();
  const { data: equipe } = useEquipe();
  const { data: duJour } = useInterventionsDuJour();
  const planifier = usePlanifierIntervention();

  const [patientId, setPatientId] = useState<string | null>(null);
  const [acteId, setActeId] = useState<string | null>(null);
  const [salleId, setSalleId] = useState<string | null>(null);
  const [heure, setHeure] = useState('08:00');
  const [chirurgienId, setChirurgienId] = useState<string | null>(null);
  const [instrumentisteId, setInstrumentisteId] = useState<string | null>(null);
  const [panseurId, setPanseurId] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  // Un absent du jour est signalé ; la base refuse de toute façon de le programmer.
  const { data: absents } = useAbsences(aujourdhui());
  const parRole = (r: 'chirurgien' | 'instrumentiste' | 'panseur') =>
    (equipe ?? [])
      .filter((m) => m.role === r)
      .map((m) => ({
        id: m.id,
        libelle: `${m.nom.toUpperCase()} ${m.prenom}`,
        detail: absents?.has(m.id) ? `${m.matricule} · ${t('absAbsent').toUpperCase()}` : m.matricule,
      }));

  // 320 patients ne tiennent pas en boutons : la recherche porte sur le nom,
  // le prénom et le MRN, et l'on n'affiche que les douze premiers résultats.
  const patientsTrouves = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return (patients ?? [])
      .filter((p) => !q || `${p.nom} ${p.prenom} ${p.mrn}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [patients, recherche]);

  /**
   * L'heure saisie, ou la raison de la refuser.
   *
   * Le champ est libre parce qu'un sélecteur natif se comporte différemment sur
   * les trois plateformes que ce projet vise. Ce qui compte est qu'une saisie
   * illisible soit refusée avant l'envoi, et non convertie en silence : « 8h »
   * ou « 25:00 » ne doivent pas devenir un créneau plausible.
   */
  const creneau = useMemo(() => {
    const brut = heure.trim();
    const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(brut);
    if (!m) return { h: null as number | null, m: 0, erreur: t('progHeureInvalide') };
    return { h: Number(m[1]), m: Number(m[2]), erreur: null as string | null };
  }, [heure, t]);

  const complet = !!patientId && !!acteId && !!salleId && creneau.h !== null;

  async function envoyer() {
    if (!complet || creneau.h === null) return;
    setMessage(null);
    try {
      await planifier.mutateAsync({
        patientId: patientId!,
        acteId: acteId!,
        salleId: salleId!,
        // Today in Tunis when the form is sent (not when the hour was typed): a form
        // filled before midnight and sent after it plans the new day.
        datePrevue: heureTunis(jourTunis(), creneau.h, creneau.m),
        chirurgienId,
        instrumentisteId,
        panseurId,
      });
      setMessage({ ok: true, texte: t('progEnregistre') });
      setPatientId(null);
      setActeId(null);
    } catch (e) {
      // Le refus vient de la base et nomme la cause — la salle occupée et son
      // créneau, l'équipe incohérente. Le remplacer par un message générique
      // effacerait la seule information utile.
      setMessage({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  if (!peut(role, 'planifier')) {
    return (
      <Screen>
        <Text variant="headlineMd" tone="onSurface">{t('navProgramme')}</Text>
        <Card>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('progReserve')}</Text>
        </Card>
      </Screen>
    );
  }

  if (pPatients || pActes || pSalles) {
    return (
      <Screen>
        <SkeletonList rows={5} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="headlineMd" tone="onSurface">{t('navProgramme')}</Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('progIntro')}</Text>

      {message ? (
        <Card accent={message.ok ? 'primary' : 'error'}>
          <Text variant="bodyMd" tone="onSurface">{message.texte}</Text>
        </Card>
      ) : null}

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('progPatient').toUpperCase()}</Text>
        <Input
          label={t('progRecherche')}
          placeholder="700001-B · GHARBI"
          icon="search"
          value={recherche}
          onChangeText={setRecherche}
        />
        <Choix
          options={patientsTrouves.map((p) => ({
            id: p.id,
            libelle: `${p.nom.toUpperCase()} ${p.prenom}`,
            detail: p.mrn,
          }))}
          selection={patientId}
          onChoisir={setPatientId}
        />
        <NouveauPatient onCree={setPatientId} />
        {/* Carnet : le dossier du patient, analyses et imagerie, photographié ici. */}
        {patientId ? <DossierPatient patientId={patientId} /> : null}
      </Card>

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('progActe').toUpperCase()}</Text>
        <Choix
          options={(actes ?? []).slice(0, 12).map((a) => ({
            id: a.id,
            libelle: a.libelle,
            detail: a.duree_estimee_min ? `${a.duree_estimee_min} min` : a.code,
          }))}
          selection={acteId}
          onChoisir={setActeId}
        />
      </Card>

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('progSalle').toUpperCase()}</Text>
        <Choix
          options={(salles ?? []).map((s) => ({ id: s.id, libelle: nomSalle(s) }))}
          selection={salleId}
          onChoisir={setSalleId}
        />
      </Card>

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('progChirurgien').toUpperCase()}</Text>
        <Choix options={parRole('chirurgien')} selection={chirurgienId} onChoisir={setChirurgienId} />
      </Card>

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('roleInstrumentiste').toUpperCase()}</Text>
        <Choix options={parRole('instrumentiste')} selection={instrumentisteId} onChoisir={setInstrumentisteId} />
      </Card>

      <Card style={styles.bloc}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('rolePanseur').toUpperCase()}</Text>
        <Choix options={parRole('panseur')} selection={panseurId} onChoisir={setPanseurId} />
      </Card>

      <Card style={styles.bloc}>
        <Input
          label={t('progHeure')}
          placeholder="08:00"
          icon="schedule"
          mono
          value={heure}
          onChangeText={setHeure}
          editable={!planifier.isPending}
          error={creneau.erreur}
        />
      </Card>

      <Button
        label={t('progPlanifier')}
        block
        loading={planifier.isPending}
        disabled={!complet}
        onPress={() => void envoyer()}
      />

      <Text variant="labelSm" tone="onSurfaceVariant" style={styles.espace}>
        {t('progDejaPlanifie', { n: (duJour ?? []).length }).toUpperCase()}
      </Text>
      <ProgrammeDuJour interventions={duJour ?? []} />
    </Screen>
  );
}

/**
 * Un choix parmi quelques options, en boutons plutôt qu'en liste déroulante.
 *
 * Une liste déroulante native se comporte de trois façons différentes sur le web,
 * Android et iOS, et se manipule mal avec des gants. Des cibles de 44 px que l'on
 * voit toutes d'un coup valent mieux ici.
 */
function Choix({
  options,
  selection,
  onChoisir,
}: {
  options: { id: string; libelle: string; detail?: string }[];
  selection: string | null;
  onChoisir: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (options.length === 0) {
    return <Text variant="bodyMd" tone="onSurfaceVariant">{t('stateEmpty')}</Text>;
  }
  return (
    <View style={styles.choix}>
      {options.map((o) => (
        <Button
          key={o.id}
          label={o.detail ? `${o.libelle} · ${o.detail}` : o.libelle}
          wrap
          variant={selection === o.id ? 'primary' : 'secondary'}
          onPress={() => onChoisir(o.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: space.sm },
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  espace: { marginTop: space.md },
});
