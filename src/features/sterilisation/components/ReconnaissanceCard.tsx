import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Row, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

import { useEmpreintes, useJournaliserReconnaissance } from '../hooks/useSterilisation';
import { confiance, deLHopital, precisionMesuree, proposer, type Proposition } from '../services/reconnaissance';
import type { Instrument } from '../types';
import { DessinCatalogue } from './DessinCatalogue';
import { Lien } from './Lien';
import { PhotoIA } from './PhotoIA';
import { ReconnaissanceBoite } from './ReconnaissanceBoite';

/**
 * « Scanner la boîte, l'IA détecte les instruments » — dans sa portée honnête.
 *
 * Une photo, un instrument. Le modèle embarqué en tire une empreinte, comparée
 * à celles que l'hôpital a apprises ; les trois instruments les plus proches
 * sont proposés, et rien n'entre dans la boîte tant que l'agent n'a pas
 * confirmé. Ou toute la boîte, étalée sur le champ (`ReconnaissanceBoite`) :
 * chaque instrument est découpé de la photo, puis proposé et confirmé de même.
 * Une boîte fermée, instruments empilés, reste hors de portée : il faudrait des
 * milliers de photos annotées de vraies boîtes, qui n'existent pas.
 *
 * La précision affichée est mesurée sur les photos de l'hôpital, pas annoncée.
 *
 * La photo et les propositions se lisent côte à côte : l'agent compare ce
 * qu'il tient à ce qu'on lui propose, et le bouton qui confirme reste à côté
 * du nom qu'il confirme. Sur un téléphone, l'une passe sous l'autre.
 */
export function ReconnaissanceCard({
  instruments,
  quantites,
  onConfirmer,
}: {
  instruments: Instrument[];
  /** Ce que contient la boîte en cours, pour dire où en est l'instrument ajouté. */
  quantites: Record<string, number>;
  onConfirmer: (instrument: Instrument) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { data: empreintes, isPending } = useEmpreintes();
  const journaliser = useJournaliserReconnaissance();

  const [resultat, setResultat] = useState<{ propositions: Proposition[]; ms: number } | null>(null);
  const attente = useRef(resultat);
  const [inconnu, setInconnu] = useState(false);
  const [ajoute, setAjoute] = useState<Instrument | null>(null);

  const mesure = useMemo(() => (empreintes ? precisionMesuree(deLHopital(empreintes)) : null), [empreintes]);
  const parId = useMemo(() => new Map(instruments.map((i) => [i.id, i])), [instruments]);

  /**
   * Chaque proposition va au journal, retenue ou non : c'est lui qui dira si la
   * reconnaissance mérite sa place. Il ne doit jamais empêcher de composer la
   * boîte — s'il échoue, la composition continue.
   */
  function journal(propositions: Proposition[], ms: number, instrumentId: string | null) {
    journaliser.mutate({ propositions, instrumentId, ms });
  }

  // La proposition en attente de réponse. Une référence en plus de l'état :
  // l'analyse d'une photo dure, et la fonction qui la reçoit date du rendu où
  // la photo a été prise — elle ne doit pas journaliser deux fois une
  // proposition tranchée entre-temps.
  function poser(suivant: typeof resultat) {
    attente.current = suivant;
    setResultat(suivant);
  }

  function onEmpreinte(vecteur: number[], ms: number) {
    // Une proposition laissée sans réponse n'a pas été retenue.
    if (attente.current) journal(attente.current.propositions, attente.current.ms, null);

    const propositions = proposer(vecteur, empreintes ?? []);
    setAjoute(null);
    if (confiance(propositions) === 'inconnue') {
      journal(propositions, ms, null);
      poser(null);
      setInconnu(true);
      return;
    }
    setInconnu(false);
    poser({ propositions, ms });
  }

  function trancher(instrument: Instrument | null) {
    const enCours = attente.current;
    if (!enCours) return;
    journal(enCours.propositions, enCours.ms, instrument?.id ?? null);
    if (instrument) onConfirmer(instrument);
    setAjoute(instrument);
    poser(null);
  }

  const versApprentissage = () => router.push('/sterilisation/apprendre' as never);
  const probable = resultat ? confiance(resultat.propositions) === 'probable' : false;

  return (
    <Card style={styles.section}>
      <View style={styles.entete}>
        <Text variant="titleMd" tone="onSurface">
          {t('iaTitle')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('iaScope')}
        </Text>
        {/* Recommandations, sécurité : la photo aide, la personne valide. */}
        <Text variant="labelSm" tone="onSurface" style={styles.paragraphe}>
          {t('iaDisclaimer')}
        </Text>
      </View>

      {isPending ? (
        <SkeletonList rows={1} />
      ) : (empreintes ?? []).length === 0 ? (
        // Rien d'appris : la seule chose utile à faire ici est d'aller apprendre.
        <View style={styles.section}>
          <Text variant="bodyMd" tone="onSurface">
            {t('iaNothingLearned')}
          </Text>
          <Button label={t('iaLearn')} style={styles.debut} onPress={versApprentissage} />
        </View>
      ) : (
        <>
          <Precision mesure={mesure} />

          <View style={[styles.plan, rowDirection]}>
            {/* Photographier est le geste de la carte, jusqu'à ce qu'une
                proposition attende : confirmer prend alors le devant. */}
            <PhotoIA
              label={t('iaTakePhoto')}
              apercu
              variante={resultat ? 'secondary' : 'primary'}
              onEmpreinte={onEmpreinte}
            />

            {inconnu || resultat || ajoute ? (
              <View style={styles.resultat}>
                {inconnu ? (
                  <Row style={styles.niveau}>
                    <StatusChip tone="danger" glyph="✕" label={t('iaChipUnknown')} />
                    <Text variant="bodyMd" tone="onSurface" style={styles.fill}>
                      {t('iaUnknown')}
                    </Text>
                  </Row>
                ) : null}

                {resultat ? (
                  <>
                    {/* Le niveau de confiance se lit, il ne se devine pas à la couleur. */}
                    <Row style={styles.niveau}>
                      <StatusChip
                        tone={probable ? 'success' : 'warning'}
                        glyph={probable ? '✓' : '?'}
                        label={t(probable ? 'iaChipProbable' : 'iaChipUncertain')}
                      />
                      <Text variant="bodyMd" tone="onSurface" style={styles.fill}>
                        {t(probable ? 'iaProbable' : 'iaUncertain')}
                      </Text>
                    </Row>

                    {resultat.propositions.map((p, rang) => {
                      const instrument = parId.get(p.instrument_id);
                      if (!instrument) return null;
                      return (
                        <View key={p.instrument_id} style={[styles.proposition, rowDirection]}>
                          <DessinCatalogue instrumentId={instrument.id} libelle={instrument.libelle} taille={72} />
                          <View style={styles.fill}>
                            <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                              {instrument.libelle}
                            </Text>
                            <Text variant="monoData" tone="onSurfaceVariant">
                              {instrument.code}
                            </Text>
                            <Jauge score={p.score} libelle={t('iaScore')} />
                          </View>
                          <Button
                            label={t('iaConfirm')}
                            variant={rang === 0 ? 'primary' : 'secondary'}
                            accessibilityLabel={`${t('iaConfirm')} : ${instrument.libelle}`}
                            onPress={() => trancher(instrument)}
                          />
                        </View>
                      );
                    })}

                    <Button
                      label={t('iaNone')}
                      variant="secondary"
                      style={styles.debut}
                      onPress={() => trancher(null)}
                    />
                  </>
                ) : null}

                {ajoute ? (
                  <Row style={styles.niveau}>
                    <MaterialIcons name="check-circle" size={20} color={color.primary} />
                    <Text variant="bodyMd" tone="primary" style={styles.fill}>
                      {t('sterilScanAdded', { instrument: ajoute.libelle, n: quantites[ajoute.id] ?? 0 })}
                    </Text>
                  </Row>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Toute la boîte d'un coup : chaque instrument trouvé se confirme comme une photo seule.
              Web only: cutting the photo up needs the browser's canvas. */}
          {Platform.OS === 'web' ? (
            <View style={styles.boite}>
              <ReconnaissanceBoite
                instruments={parId}
                empreintes={empreintes ?? []}
                onConfirmer={onConfirmer}
                journal={journal}
              />
            </View>
          ) : null}

          <Lien label={t('iaLearn')} icon="school" onPress={versApprentissage} />
        </>
      )}
    </Card>
  );
}

/** La précision mesurée, sur une ligne ; le détail vit sur l'écran d'apprentissage. */
function Precision({ mesure }: { mesure: { justes: number; total: number } | null }) {
  const { t } = useTranslation();

  if (!mesure) {
    return (
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaPrecisionNone')}
      </Text>
    );
  }
  return (
    <Row style={styles.niveau}>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaPrecision')}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {mesure.justes}/{mesure.total} · {Math.round((100 * mesure.justes) / mesure.total)} %
      </Text>
    </Row>
  );
}

/** La longueur d'une ressemblance parfaite ; les autres s'y mesurent. */
const JAUGE_PLEINE = 160;

/**
 * La ressemblance, en longueur et en chiffre.
 *
 * Trois nombres à deux décimales se comparent mal d'un coup d'œil ; trois
 * traits, si. Un trait nu, sans piste derrière lui : la longueur porte la
 * valeur, le chiffre la précise, et rien d'autre n'encombre la ligne.
 */
function Jauge({ score, libelle }: { score: number; libelle: string }) {
  const rowDirection = useRowDirection();
  const longueur = Math.round(Math.max(0, Math.min(1, score)) * JAUGE_PLEINE);

  return (
    <View
      accessible
      accessibilityLabel={`${libelle} ${score.toFixed(2)}`}
      style={[styles.jauge, rowDirection]}
    >
      <View style={[styles.trait, { width: Math.max(longueur, 2) }]} />
      <Text variant="monoData" tone="onSurfaceVariant">
        {score.toFixed(2)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  entete: { gap: space.xs },
  fill: { flex: 1 },
  debut: { alignSelf: 'flex-start' },
  niveau: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // La photo, puis ce que l'IA en dit. La colonne de droite a une largeur
  // minimale : en dessous, elle passe à la ligne et prend toute la largeur.
  plan: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  resultat: { flexBasis: 280, flexGrow: 1, flexShrink: 1, gap: space.md, maxWidth: 640 },
  proposition: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  jauge: { alignItems: 'center', flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  trait: { backgroundColor: color.dataMark, borderRadius: radius.full, height: 6 },
  // Une ligne de texte se lit mal au-delà de 65 caractères environ.
  paragraphe: { maxWidth: 640 },
  boite: { borderTopColor: color.outlineVariant, borderTopWidth: 1, paddingTop: space.md },
});
