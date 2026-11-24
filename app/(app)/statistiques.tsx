import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Grid, Row, Screen, SkeletonList, Text } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { StatistiquesRetards } from '@/features/qualite/components/Pilotage';
import { enCsv, part, statistiquesPilote } from '@/features/pilote/pilote';
import { useTranslation, type TranslationKey } from '@/i18n';
import { space } from '@/theme/tokens';

const PERIODES = [7, 30, 90] as const;

/** Une date de calendrier, à l'heure de Tunis, au format de la base. */
function jour(d: Date): string {
  return d.toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
}

/**
 * Les statistiques d'un pilote : ce qu'un hôpital ou une clinique peut montrer
 * après quelques semaines d'usage réel. Agrégées par la base, sans aucun nom ;
 * le chef de service et la surveillante les consultent et les exportent.
 */
export default function StatistiquesScreen() {
  const { t } = useTranslation();
  const { client, role } = useAuth();
  const [jours, setJours] = useState<(typeof PERIODES)[number]>(30);
  const [demonstration, setDemonstration] = useState(false);

  const bornes = useMemo(() => {
    const fin = new Date();
    const debut = new Date(fin.getTime() - (jours - 1) * 86_400_000);
    return { debut: jour(debut), fin: jour(fin) };
  }, [jours]);

  const { data: s, isPending, isError, error } = useQuery({
    queryKey: ['statistiques-pilote', bornes, demonstration],
    queryFn: () => statistiquesPilote(client!, { ...bornes, demonstration }),
    enabled: !!client && peut(role, 'statistiques'),
  });

  function exporter() {
    if (!s || Platform.OS !== 'web') return;
    // BOM UTF-8 : sans lui, Excel lit les accents de travers.
    const blob = new Blob(['﻿' + enCsv(s)], { type: 'text/csv;charset=utf-8' });
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(blob);
    lien.download = `blocnova-pilote-${bornes.debut}-${bornes.fin}.csv`;
    lien.click();
    URL.revokeObjectURL(lien.href);
  }

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('piloteTitre')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('piloteIntro')}
        </Text>
      </View>

      <Row style={styles.choix}>
        {PERIODES.map((p) => (
          <Button
            key={p}
            label={t('piloteJours', { n: p })}
            variant={jours === p ? 'primary' : 'secondary'}
            onPress={() => setJours(p)}
          />
        ))}
        <Button
          label={t(demonstration ? 'piloteDemoOui' : 'piloteDemoNon')}
          variant="secondary"
          onPress={() => setDemonstration((d) => !d)}
        />
        {Platform.OS === 'web' ? (
          <Button label={t('piloteExporter')} variant="secondary" disabled={!s} onPress={exporter} />
        ) : null}
      </Row>

      {isPending ? (
        <SkeletonList rows={4} />
      ) : isError || !s ? (
        <Text variant="bodyMd" tone="error">
          {error instanceof Error ? error.message : t('stateError')}
        </Text>
      ) : (
        <Grid minColumnWidth={320}>
          <Bloc titre="piloteActivite">
            <Chiffre label="piloteInterventions" valeur={s.activite.interventions} />
            <Chiffre label="piloteTerminees" valeur={s.activite.terminees} />
            <Chiffre label="piloteAnnulees" valeur={s.activite.annulees} />
            <Chiffre label="piloteUrgences" valeur={s.activite.urgences} />
          </Bloc>
          <Bloc titre="piloteTemps">
            <Chiffre label="piloteRetard" valeur={s.temps.retard_debut_median_min} unite="min" />
            <Chiffre label="piloteDuree" valeur={s.temps.duree_mediane_min} unite="min" />
            <Chiffre label="piloteEcartPrediction" valeur={s.temps.ecart_prediction_moyen_min} unite="min" />
            <Chiffre label="piloteEcartCatalogue" valeur={s.temps.ecart_catalogue_moyen_min} unite="min" />
          </Bloc>
          <Bloc titre="piloteSecurite">
            <Chiffre label="piloteRefusComptage" valeur={s.securite.clotures_refusees_comptage} />
            <Chiffre label="piloteRefusOms" valeur={s.securite.clotures_refusees_oms} />
            <Chiffre label="piloteAlertes" valeur={s.securite.alertes_critiques} />
            <Chiffre label="piloteAcquittement" valeur={s.securite.acquittement_median_min} unite="min" />
            <Chiffre label="piloteAnomalies" valeur={`${s.securite.anomalies_resolues} / ${s.securite.anomalies}`} />
            <Chiffre label="piloteResolution" valeur={s.securite.resolution_mediane_min} unite="min" />
          </Bloc>
          <Bloc titre="piloteSterilisation">
            <Chiffre label="piloteCycles" valeur={s.sterilisation.cycles} />
            <Chiffre label="piloteCyclesNonConformes" valeur={s.sterilisation.cycles_non_conformes} />
          </Bloc>
          <Bloc titre="piloteIa">
            <Chiffre label="piloteIaPropositions" valeur={s.ia.reconnaissance_propositions} />
            <Chiffre
              label="piloteIaRetenues"
              valeur={part(s.ia.reconnaissance_retenues, s.ia.reconnaissance_propositions)}
            />
            <Chiffre
              label="piloteIaPremierChoix"
              valeur={part(s.ia.reconnaissance_premier_choix, s.ia.reconnaissance_retenues)}
            />
            <Chiffre
              label="piloteMemoire"
              valeur={part(s.ia.memoire_bloc_retenues, s.ia.memoire_bloc_propositions)}
            />
          </Bloc>
        </Grid>
      )}
      {peut(role, 'statistiques') ? <StatistiquesRetards jours={jours} /> : null}
    </Screen>
  );
}

function Bloc({ titre, children }: { titre: TranslationKey; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <Card style={styles.bloc}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t(titre).toUpperCase()}
      </Text>
      {children}
    </Card>
  );
}

/** Une ligne : le libellé, puis la valeur en mono ; un tiret quand rien n'a été mesuré. */
function Chiffre({ label, valeur, unite }: { label: TranslationKey; valeur: number | string | null; unite?: string }) {
  const { t } = useTranslation();
  const texte = valeur === null ? '-' : unite ? `${valeur} ${unite}` : String(valeur);
  return (
    <Row style={styles.ligne}>
      <Text variant="bodyMd" tone="onSurface" style={styles.libelle}>
        {t(label)}
      </Text>
      <Text variant="monoData" tone="onSurface">
        {texte}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  bloc: { gap: space.sm, height: '100%' },
  ligne: { alignItems: 'baseline', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  libelle: { flexShrink: 1 },
});
