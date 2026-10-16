import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Input, Row, Screen, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { DessinCatalogue } from '@/features/sterilisation/components/DessinCatalogue';
import { Lien } from '@/features/sterilisation/components/Lien';
import { PhotoIA } from '@/features/sterilisation/components/PhotoIA';
import {
  useEmpreintes,
  useEnregistrerEmpreinte,
  useInstruments,
  useInstrumentsAvecDessin,
  useInstrumentsEnBoite,
  useOublierEmpreintes,
} from '@/features/sterilisation/hooks/useSterilisation';
import { chercherInstruments, prioriser, type FiltreApprentissage } from '@/features/sterilisation/services/catalogue';
import { deLHopital, precisionMesuree } from '@/features/sterilisation/services/reconnaissance';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/** En dessous, un instrument est trop peu montré pour être bien reconnu. */
const PHOTOS_MINIMUM = 3;

/**
 * Apprendre ses instruments à l'IA.
 *
 * Le modèle embarqué ne connaît aucun instrument chirurgical : il sait
 * seulement dire si deux photos se ressemblent. C'est l'hôpital qui lui montre
 * les siens, quelques photos chacun, et la précision affichée en tête est
 * mesurée sur ces photos-là. Une photo mal prise se rattrape : on fait oublier
 * l'instrument et on recommence.
 *
 * L'écran répond d'abord à « où en est-on ? » : un chiffre, puis l'état de
 * chaque instrument en une pastille. Les gestes viennent après, et à voix
 * basse : douze boutons pleins sur douze lignes ne désignent plus rien.
 */
export default function ApprendreInstrumentsScreen() {
  const rowDirection = useRowDirection();
  const { t } = useTranslation();
  const { isCompact } = useTheme();
  const router = useRouter();
  const { role } = useAuth();
  const { data: instruments, isPending } = useInstruments();
  const { data: empreintes } = useEmpreintes();
  const { data: enBoite } = useInstrumentsEnBoite();
  const { data: avecDessin } = useInstrumentsAvecDessin();
  const enregistrer = useEnregistrerEmpreinte();
  const oublier = useOublierEmpreintes();

  const [erreur, setErreur] = useState<string | null>(null);
  // L'oubli se confirme : un premier geste l'arme, un second l'exécute.
  const [aOublier, setAOublier] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<FiltreApprentissage>('tous');
  // Un dessin à la fois, à la demande : 570 lignes ne chargent pas 459 images.
  const [dessinOuvert, setDessinOuvert] = useState<string | null>(null);

  // Les photos de l'hôpital se comptent et se mesurent ; les références
  // publiques ne font que dire quels instruments l'IA connaît d'office.
  const hopital = useMemo(() => deLHopital(empreintes ?? []), [empreintes]);
  const mesure = useMemo(() => (empreintes ? precisionMesuree(hopital) : null), [empreintes, hopital]);
  const photos = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of hopital) n.set(e.instrument_id, (n.get(e.instrument_id) ?? 0) + 1);
    return n;
  }, [hopital]);
  const references = useMemo(
    () => new Set((empreintes ?? []).filter((e) => e.origine === 'reference').map((e) => e.instrument_id)),
    [empreintes],
  );
  const connus = useMemo(() => new Set([...photos.keys(), ...references]), [photos, references]);
  const reconnus = connus.size;
  // 570 instruments : on commence par ceux des boîtes de l'hôpital, et l'on voit où l'on en est.
  const dansLesBoites = enBoite ?? new Set<string>();
  const connusEnBoite = [...dansLesBoites].filter((id) => connus.has(id)).length;
  const visibles = useMemo(
    () => chercherInstruments(prioriser(instruments ?? [], dansLesBoites, connus, filtre), recherche),
    [instruments, dansLesBoites, connus, filtre, recherche],
  );

  const surLeWeb = Platform.OS === 'web';
  const peutApprendre = surLeWeb && peut(role, 'empreinte');

  async function apprendre(instrument_id: string, vecteur: number[]) {
    setErreur(null);
    try {
      await enregistrer.mutateAsync({ instrument_id, vecteur });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  async function faireOublier(instrumentId: string) {
    setErreur(null);
    try {
      await oublier.mutateAsync(instrumentId);
      setAOublier(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('actionBack').toUpperCase()}
        </Text>
      </Pressable>

      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('iaLearnTitle')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('iaLearnIntro')}
        </Text>
      </View>

      {/* L'application installée n'apprend pas : elle dit où cela se fait. */}
      {!surLeWeb ? (
        <Card>
          <PhotoIA label={t('iaAddPhotos')} onEmpreinte={() => undefined} />
        </Card>
      ) : (
        <Card style={styles.panneau}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('iaPrecision').toUpperCase()}
          </Text>
          {!empreintes ? (
            <SkeletonList rows={2} />
          ) : (
            <>
              {/* Un chiffre, pas un graphique à une barre : c'est une seule mesure.
                  Tant qu'elle n'existe pas, aucun chiffre ne tient sa place. */}
              {mesure ? (
                <Row style={styles.heroRow}>
                  <Text variant="monoData" style={styles.hero}>
                    {Math.round((100 * mesure.justes) / mesure.total)}
                  </Text>
                  <Text variant="bodyLg" tone="onSurfaceVariant">
                    %
                  </Text>
                </Row>
              ) : null}
              <Text variant="bodyMd" tone="onSurface" style={styles.paragraphe}>
                {mesure ? t('iaPrecisionSentence', mesure) : t('iaPrecisionNone')}
              </Text>
              {mesure ? (
                <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
                  {t('iaPrecisionHow')}
                </Text>
              ) : null}
              <Row style={styles.statRow}>
                <Stat label={t('iaInstrumentsLearned')} value={`${reconnus} / ${instruments?.length ?? 0}`} />
                <Stat label={t('iaPhotosLearned')} value={String(hopital.length)} />
                <Stat label={t('iaKnownOutOfBox')} value={String(references.size)} />
                <Stat label={t('iaKnownInTrays')} value={`${connusEnBoite} / ${dansLesBoites.size}`} />
              </Row>
            </>
          )}
        </Card>
      )}

      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}

      <Input
        label={t('sterilSearch')}
        placeholder={t('sterilSearchHint')}
        icon="search"
        value={recherche}
        onChangeText={setRecherche}
        autoCorrect={false}
      />
      <Row style={styles.filtres}>
        {(['tous', 'boites', 'a-apprendre'] as const).map((f) => (
          <Button
            key={f}
            label={t(f === 'tous' ? 'iaFilterAll' : f === 'boites' ? 'iaFilterInTrays' : 'iaFilterToLearn')}
            variant={filtre === f ? 'primary' : 'secondary'}
            onPress={() => setFiltre(f)}
          />
        ))}
      </Row>
      {instruments && (recherche.trim() || filtre !== 'tous') ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {visibles.length === 0
            ? t('sterilSearchNone', { q: recherche.trim() })
            : t('sterilSearchCount', { n: visibles.length, total: instruments.length })}
        </Text>
      ) : null}

      {isPending ? (
        <SkeletonList rows={4} />
      ) : visibles.length === 0 ? null : (
        // Une liste, pas cent cartes : un seul filet entre deux lignes.
        <Card flush>
          {visibles.map((ins, rang) => {
            const n = photos.get(ins.id) ?? 0;
            return (
              <View
                key={ins.id}
                style={[styles.ligne, rowDirection, rang > 0 && styles.separee, isCompact && styles.ligneEtroite]}
              >
                <View style={[styles.identite, rowDirection, !isCompact && styles.identiteLarge]}>
                  <View style={styles.texte}>
                    <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                      {ins.libelle}
                    </Text>
                    <Text variant="monoData" tone="onSurfaceVariant">
                      {ins.code}
                    </Text>
                  </View>
                  {/* L'état se lit à la pastille : un signe et un mot, pas une couleur seule. */}
                  <View style={!isCompact && styles.etatLarge}>
                    {n === 0 && references.has(ins.id) ? (
                      <StatusChip tone="info" glyph="✓" label={t('iaChipReference')} />
                    ) : n === 0 ? (
                      <StatusChip tone="neutral" glyph="○" label={t('iaChipNone')} />
                    ) : n < PHOTOS_MINIMUM ? (
                      <StatusChip tone="warning" glyph="!" label={t('iaChipFew', { n, min: PHOTOS_MINIMUM })} />
                    ) : (
                      <StatusChip tone="success" glyph="✓" label={t('iaChipCount', { n })} />
                    )}
                  </View>
                </View>

                {avecDessin?.has(ins.id) ? (
                  <Lien
                    label={t(dessinOuvert === ins.id ? 'iaDrawingHide' : 'iaDrawingShow')}
                    icon="image"
                    onPress={() => setDessinOuvert(dessinOuvert === ins.id ? null : ins.id)}
                  />
                ) : null}
                {dessinOuvert === ins.id ? <DessinCatalogue instrumentId={ins.id} libelle={ins.libelle} taille={180} /> : null}

                {!peutApprendre ? null : aOublier === ins.id ? (
                  <Row style={[styles.actions, !isCompact && styles.actionsLarges]}>
                    <Button
                      label={t('iaForgetConfirm')}
                      variant="danger"
                      loading={oublier.isPending}
                      onPress={() => void faireOublier(ins.id)}
                    />
                    <Lien label={t('actionCancel')} icon="close" onPress={() => setAOublier(null)} />
                  </Row>
                ) : (
                  <Row style={[styles.actions, !isCompact && styles.actionsLarges]}>
                    <PhotoIA
                      label={t('iaAddPhotos')}
                      multiple
                      variante="discret"
                      onEmpreinte={(vecteur) => apprendre(ins.id, vecteur)}
                    />
                    {n > 0 ? (
                      <Lien label={t('iaForget')} icon="delete-outline" onPress={() => setAOublier(ins.id)} />
                    ) : null}
                  </Row>
                )}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={2}>
        {label.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingVertical: space.xs },
  entete: { gap: space.xs },
  // Une ligne de texte se lit mal au-delà de 65 caractères environ.
  paragraphe: { maxWidth: 640 },
  panneau: { gap: space.sm },
  heroRow: { alignItems: 'baseline', flexDirection: 'row', gap: space.xs },
  hero: { color: color.primary, fontSize: 44, lineHeight: 52 },
  // Quatre chiffres sur une ligne au poste, deux par deux sur un téléphone.
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, marginTop: space.xs, maxWidth: 600 },
  stat: { flexBasis: 120, flexGrow: 1, gap: 2 },
  ligne: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  // Sur un téléphone, le nom et son état d'abord, les gestes en dessous.
  ligneEtroite: { alignItems: 'stretch', flexDirection: 'column' },
  separee: { borderTopColor: color.outlineVariant, borderTopWidth: 1 },
  identite: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  // Sur un écran large, les pastilles et les gestes s'alignent en colonnes.
  identiteLarge: { flexBasis: 420, flexGrow: 1, flexShrink: 1 },
  etatLarge: { width: 150 },
  texte: { flex: 1, gap: 2 },
  filtres: { flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', gap: space.sm, maxWidth: '100%' },
  actions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actionsLarges: { flexBasis: 400 },
});
