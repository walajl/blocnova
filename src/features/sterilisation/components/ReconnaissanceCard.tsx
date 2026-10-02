import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { useEmpreintes, useJournaliserReconnaissance } from '../hooks/useSterilisation';
import { confiance, precisionMesuree, proposer, type Proposition } from '../services/reconnaissance';
import type { Instrument } from '../types';
import { PhotoIA } from './PhotoIA';

/**
 * « Scanner la boîte, l'IA détecte les instruments » — dans sa portée honnête.
 *
 * Une photo, un instrument. Le modèle embarqué en tire une empreinte, comparée
 * à celles que l'hôpital a apprises ; les trois instruments les plus proches
 * sont proposés, et rien n'entre dans la boîte tant que l'agent n'a pas
 * confirmé. Détecter d'un coup tous les instruments d'une boîte ouverte
 * demande des photos annotées de vraies boîtes, qui n'existent pas encore.
 *
 * La précision affichée est mesurée sur les photos de l'hôpital, pas annoncée.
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

  const mesure = useMemo(() => (empreintes ? precisionMesuree(empreintes) : null), [empreintes]);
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

  const niveau = resultat ? confiance(resultat.propositions) : null;

  return (
    <Card style={styles.section}>
      <Text variant="titleMd" tone="onSurface">
        {t('iaTitle')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaScope')}
      </Text>

      {Platform.OS !== 'web' ? (
        <PhotoIA label={t('iaTakePhoto')} onEmpreinte={onEmpreinte} />
      ) : isPending ? (
        <SkeletonList rows={1} />
      ) : (empreintes ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurface">
          {t('iaNothingLearned')}
        </Text>
      ) : (
        <>
          <Precision mesure={mesure} />
          <PhotoIA label={t('iaTakePhoto')} apercu onEmpreinte={onEmpreinte} />

          {inconnu ? (
            <Text variant="bodyMd" tone="error">
              {t('iaUnknown')}
            </Text>
          ) : null}

          {resultat ? (
            <View style={styles.section}>
              {/* Le niveau de confiance se lit, il ne se devine pas à la couleur. */}
              <Row style={styles.niveau}>
                <MaterialIcons
                  name={niveau === 'probable' ? 'check-circle' : 'help'}
                  size={20}
                  color={niveau === 'probable' ? color.primary : color.onSurfaceVariant}
                />
                <Text variant="bodyMd" tone={niveau === 'probable' ? 'primary' : 'onSurface'} style={styles.fill}>
                  {t(niveau === 'probable' ? 'iaProbable' : 'iaUncertain')}
                </Text>
              </Row>

              {resultat.propositions.map((p, rang) => {
                const instrument = parId.get(p.instrument_id);
                if (!instrument) return null;
                return (
                  <View key={p.instrument_id} style={[styles.proposition, rowDirection]}>
                    <View style={styles.fill}>
                      <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                        {instrument.libelle}
                      </Text>
                      <Text variant="monoData" tone="onSurfaceVariant">
                        {instrument.code} · {t('iaScore')} {p.score.toFixed(2)}
                      </Text>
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

              <Button label={t('iaNone')} variant="secondary" onPress={() => trancher(null)} />
            </View>
          ) : null}

          {ajoute ? (
            <Text variant="bodyMd" tone="primary">
              {t('sterilScanAdded', { instrument: ajoute.libelle, n: quantites[ajoute.id] ?? 0 })}
            </Text>
          ) : null}
        </>
      )}

      {Platform.OS === 'web' ? (
        <Button
          label={t('iaLearn')}
          variant="secondary"
          onPress={() => router.push('/sterilisation/apprendre' as never)}
        />
      ) : null}
    </Card>
  );
}

/** La précision mesurée, ou pourquoi elle ne l'est pas encore. Les chiffres en mono. */
export function Precision({ mesure }: { mesure: { justes: number; total: number } | null }) {
  const { t } = useTranslation();

  if (!mesure) {
    return (
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaPrecisionNone')}
      </Text>
    );
  }
  return (
    <View style={styles.precision}>
      <Row style={styles.niveau}>
        <Text variant="bodyMd" tone="onSurface">
          {t('iaPrecision')}
        </Text>
        <Text variant="monoData" tone="onSurface">
          {mesure.justes}/{mesure.total} · {Math.round((100 * mesure.justes) / mesure.total)} %
        </Text>
      </Row>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('iaPrecisionHow')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  fill: { flex: 1 },
  niveau: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  proposition: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  precision: { gap: space.xs },
});
