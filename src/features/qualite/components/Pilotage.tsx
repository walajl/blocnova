import { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { PhotoDocument } from '@/features/documents/PhotoDocument';
import { peut } from '@/features/navigation/capabilities';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import {
  MOTIFS_RETARD,
  useAnonymiser,
  useDeclarerRetard,
  useHoraires,
  useJoindrePhotoNc,
  usePhotosNc,
  useStatistiquesRetards,
  type LigneRetard,
  type MotifRetard,
} from '../qualite';

/** Au-delà de ce retard au démarrage, la cause est demandée. */
const TOLERANCE_MIN = 15;
const MOTIF: Record<MotifRetard, TranslationKey> = {
  materiel_indisponible: 'delayMaterial',
  preparation_tardive: 'delayPreparation',
  consommable_manquant: 'delayConsumable',
  salle_non_prete: 'delayRoom',
  equipe_incomplete: 'delayTeam',
  patient_non_pret: 'delayPatient',
  urgence: 'delayEmergency',
  autre: 'delayOther',
};

type Retour = { ok: boolean; texte: string } | null;
function Message({ retour }: { retour: Retour }) {
  return retour ? (
    <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
      {retour.texte}
    </Text>
  ) : null;
}

// --- Cause d'un retard -----------------------------------------------------------

/**
 * Visible quand l'intervention a démarré (ou aurait dû démarrer) plus de 15 min
 * après l'heure prévue. La cause sert aux statistiques par salle et par cause,
 * jamais à juger une personne.
 */
export function RetardCard({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data } = useHoraires(interventionId);
  const declarer = useDeclarerRetard();
  const [motif, setMotif] = useState<MotifRetard | null>(null);
  const [commentaire, setCommentaire] = useState('');
  const [retour, setRetour] = useState<Retour>(null);
  const h = data?.[0];
  if (!h || !peut(role, 'retard')) return null;
  const debut = h.heure_debut ? new Date(h.heure_debut).getTime() : Date.now();
  const retard = Math.round((debut - new Date(h.date_prevue).getTime()) / 60_000);
  if (retard <= TOLERANCE_MIN && !h.motif_retard) return null;
  const choisi = motif ?? h.motif_retard;

  return (
    <Card accent="warning" style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('delayTitle').toUpperCase()}
      </Text>
      <Text variant="bodyMd" tone="onSurface">
        {t(h.heure_debut ? 'delayStarted' : 'delayNotStarted', { n: Math.max(retard, 0) })}
      </Text>
      <Row style={[styles.puces, rowDirection]}>
        {MOTIFS_RETARD.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ selected: choisi === m }}
            onPress={() => setMotif(m)}
            style={[styles.puce, choisi === m && styles.puceActive]}
          >
            <Text variant="labelSm" tone={choisi === m ? 'onPrimary' : 'onSurface'}>
              {t(MOTIF[m])}
            </Text>
          </Pressable>
        ))}
      </Row>
      <TextInput
        value={commentaire}
        onChangeText={setCommentaire}
        placeholder={h.retard_commentaire ?? t('delayComment')}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('delayComment')}
        style={styles.saisie}
      />
      <Message retour={retour} />
      <Button
        label={t('delaySave')}
        variant="secondary"
        disabled={!motif}
        loading={declarer.isPending}
        onPress={async () => {
          setRetour(null);
          try {
            await declarer.mutateAsync({ cas: interventionId, motif: motif!, commentaire });
            setRetour({ ok: true, texte: t('stockSaved') });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
    </Card>
  );
}

// --- Statistiques des retards --------------------------------------------------------

const DIMENSIONS: [LigneRetard['dimension'], TranslationKey][] = [
  ['cause', 'delayByCause'],
  ['salle', 'delayByRoom'],
  ['acte', 'delayByProcedure'],
];

export function StatistiquesRetards({ jours }: { jours: number }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data, isPending } = useStatistiquesRetards(aujourdhui(-(jours - 1)), aujourdhui(0));
  const libelle = (l: LigneRetard) =>
    l.dimension !== 'cause' ? l.valeur : l.valeur in MOTIF ? t(MOTIF[l.valeur as MotifRetard]) : t('delayUnknown');

  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('delayStatsTitle')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('delayStatsIntro')}
      </Text>
      {isPending ? (
        <SkeletonList rows={4} />
      ) : (
        DIMENSIONS.map(([dim, titre]) => {
          const lignes = (data ?? []).filter((l) => l.dimension === dim).slice(0, 8);
          return (
            <View key={dim} style={styles.gap}>
              <Text variant="labelSm" tone="onSurfaceVariant">
                {t(titre).toUpperCase()}
              </Text>
              {lignes.length === 0 ? (
                <Text variant="bodyMd" tone="onSurfaceVariant">
                  {t('delayNone')}
                </Text>
              ) : (
                lignes.map((l, i) => (
                  <Row key={l.valeur} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
                    <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
                      {libelle(l)}
                    </Text>
                    <Text variant="monoData" tone="onSurface">
                      {dim === 'cause' ? l.en_retard : `${l.en_retard} / ${l.interventions}`}
                    </Text>
                    <Text variant="monoData" tone="onSurfaceVariant" style={styles.moyenne}>
                      {l.en_retard > 0 ? t('delayAvg', { n: l.retard_moyen_min }) : '—'}
                    </Text>
                  </Row>
                ))
              )}
            </View>
          );
        })
      )}
    </Card>
  );
}

// --- Photos d'une non-conformité -------------------------------------------------------

export function PhotosNc({ ncId, ouverte }: { ncId: string; ouverte: boolean }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const [voir, setVoir] = useState(false);
  const { data: photos, isPending } = usePhotosNc(ncId, voir);
  const joindre = useJoindrePhotoNc();
  const rowDirection = useRowDirection();

  return (
    <View style={styles.gap}>
      <Row style={[styles.puces, rowDirection]}>
        <Lien label={t(voir ? 'ncPhotosHide' : 'ncPhotosShow')} icon="photo-library" onPress={() => setVoir((v) => !v)} />
        {ouverte && peut(role, 'signaler') ? (
          <PhotoDocument
            label={t('ncPhotoAdd')}
            onPiece={async (piece) => {
              if (piece.mime !== 'image/jpeg') throw new Error(t('ncPhotoJpeg'));
              await joindre.mutateAsync({ id: ncId, contenu: piece.contenu });
              setVoir(true);
            }}
          />
        ) : null}
      </Row>
      {voir ? (
        isPending ? (
          <SkeletonList rows={1} />
        ) : (photos ?? []).length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('ncPhotosNone')}
          </Text>
        ) : (
          <Row style={[styles.puces, rowDirection]}>
            {(photos ?? []).map((p) => (
              <Image
                key={p.id}
                source={{ uri: `data:image/jpeg;base64,${p.contenu}` }}
                style={styles.photo}
                accessibilityLabel={t('ncPhotoAlt')}
              />
            ))}
          </Row>
        )
      ) : null}
    </View>
  );
}

// --- Anonymisation -----------------------------------------------------------------------

const MOT_CONFIRMATION = 'ANONYMISER';

/** Le chef de service anonymise les dossiers anciens. La date est la sienne : la durée légale ne se devine pas. */
export function AnonymisationCard() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const anonymiser = useAnonymiser();
  const [date, setDate] = useState('');
  const [mot, setMot] = useState('');
  const [retour, setRetour] = useState<Retour>(null);
  if (!peut(role, 'anonymiser')) return null;
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
  const iso = fr ? `${fr[3]}-${fr[2]}-${fr[1]}` : null;

  return (
    <Card accent="error" style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('anonTitle')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('anonIntro')}
      </Text>
      <TextInput value={date} onChangeText={setDate} placeholder={t('anonDate')} placeholderTextColor={color.outline} accessibilityLabel={t('anonDate')} style={styles.saisie} />
      <TextInput
        value={mot}
        onChangeText={setMot}
        placeholder={t('anonConfirm', { mot: MOT_CONFIRMATION })}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('anonConfirm', { mot: MOT_CONFIRMATION })}
        autoCapitalize="characters"
        style={styles.saisie}
      />
      <Message retour={retour} />
      <Button
        label={t('anonDo')}
        variant="danger"
        disabled={!iso || mot.trim() !== MOT_CONFIRMATION}
        loading={anonymiser.isPending}
        onPress={async () => {
          setRetour(null);
          try {
            const n = await anonymiser.mutateAsync(iso!);
            setMot('');
            setRetour({ ok: true, texte: t('anonDone', { n: Number(n) }) });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  paragraphe: { maxWidth: 640 },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget },
  moyenne: { minWidth: 90, textAlign: 'right' },
  puces: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  puce: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  puceActive: { backgroundColor: color.primary, borderColor: color.primary },
  photo: { borderRadius: radius.md, height: 160, width: 160 },
  saisie: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    color: color.onSurface,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
});
