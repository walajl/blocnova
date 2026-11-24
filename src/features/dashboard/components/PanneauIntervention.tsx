import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Row, Text, useRowDirection } from '@/components/ui';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import type { BoiteDuCas } from '@/features/interventions/services/interventions';
import type { Intervention } from '@/features/interventions/types';
import { BoiteStatusChip } from '@/features/sterilisation/components/BoiteStatusChip';
import { formatDate } from '@/features/sterilisation/components/FicheBoite';
import type { BoxStatus } from '@/features/sterilisation/types';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, ton as TON } from '@/theme/tokens';

import { QrMini } from './Elements';
import { nomDeSalle, numeroIntervention, plageHoraire } from './TableauInterventions';

type Onglet = 'details' | 'patient' | 'equipe';
const ONGLETS: [Onglet, TranslationKey][] = [
  ['details', 'panelDetails'],
  ['patient', 'colPatient'],
  ['equipe', 'panelTeam'],
];

/**
 * Le panneau de droite de la maquette : l'intervention choisie dans le tableau
 * (Détails, Patient, Équipe), puis sa boîte avec son QR. L'onglet Patient ne
 * s'affiche que pour l'équipe soignante, qui seule reçoit ces lignes (RLS).
 */
export function PanneauIntervention({
  intervention,
  boites,
}: {
  intervention: Intervention | undefined;
  boites: BoiteDuCas['boite'][] | undefined;
}) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const [onglet, setOnglet] = useState<Onglet>('details');

  return (
    <View style={styles.colonne}>
      <Card style={styles.carte}>
        <Row style={[styles.onglets, rowDirection]}>
          {ONGLETS.map(([cle, label]) => (
            <Pressable
              key={cle}
              accessibilityRole="tab"
              accessibilityState={{ selected: onglet === cle }}
              onPress={() => setOnglet(cle)}
              style={[styles.onglet, onglet === cle && styles.ongletActif]}
            >
              <Text variant="labelLg" tone={onglet === cle ? 'primary' : 'onSurfaceVariant'}>
                {t(label)}
              </Text>
            </Pressable>
          ))}
        </Row>

        {!intervention ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('panelChoose')}
          </Text>
        ) : onglet === 'details' ? (
          <Details intervention={intervention} boite={boites?.find(Boolean) ?? null} />
        ) : onglet === 'patient' ? (
          <Patient intervention={intervention} />
        ) : (
          <Equipe intervention={intervention} />
        )}
      </Card>

      <CarteBoite boite={boites?.find(Boolean) ?? null} />
    </View>
  );
}

function Details({ intervention: i, boite }: { intervention: Intervention; boite: BoiteDuCas['boite'] }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  return (
    <View style={styles.gap}>
      <Text variant="titleMd" tone="onSurface">
        {i.acte?.specialite ? `${i.acte.specialite} – ${i.acte.libelle}` : i.acte?.libelle}
      </Text>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {[numeroIntervention(i.numero) && `ID : ${numeroIntervention(i.numero)}`, nomDeSalle(i.salle), plageHoraire(i)]
          .filter(Boolean)
          .join('  |  ')}
      </Text>
      <Row style={[styles.faits, rowDirection]}>
        <Fait icone="account-outline" label={t('colPatient')} valeur={i.patient?.mrn ?? '—'} />
        <Fait icone="doctor" label={t('colChirurgien')} valeur={i.chirurgien ? `Dr. ${i.chirurgien.nom}` : '—'} />
        <Fait icone="cube-outline" label={t('colBoite')} valeur={boite?.code ?? '—'} />
      </Row>
      <InterventionStatusChip statut={i.statut} />
    </View>
  );
}

function Patient({ intervention: i }: { intervention: Intervention }) {
  const { t } = useTranslation();
  const p = i.patient;
  if (!p) return null;
  const age = p.date_naissance
    ? Math.floor((Date.now() - new Date(p.date_naissance).getTime()) / (365.25 * 86_400_000))
    : null;
  return (
    <View style={styles.gap}>
      <Text variant="titleMd" tone="onSurface">
        {p.prenom} {p.nom.toUpperCase()}
      </Text>
      <Text variant="monoData" tone="onSurfaceVariant">
        {p.mrn}
        {age !== null ? `  ·  ${t('panelAge', { age })}` : ''}
      </Text>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('panelAllergies')}
      </Text>
      <Text variant="bodyMd" tone={p.allergies?.length ? 'error' : 'onSurface'}>
        {p.allergies?.length ? p.allergies.join(', ') : t('panelNoAllergy')}
      </Text>
    </View>
  );
}

function Equipe({ intervention: i }: { intervention: Intervention }) {
  const { t } = useTranslation();
  const lignes: [TranslationKey, string][] = [
    ['roleChirurgien', i.chirurgien ? `Dr. ${i.chirurgien.prenom} ${i.chirurgien.nom}` : '—'],
    ['roleInstrumentiste', i.instrumentiste ? `${i.instrumentiste.prenom} ${i.instrumentiste.nom}` : '—'],
    ['rolePanseur', i.panseur ? `${i.panseur.prenom} ${i.panseur.nom}` : '—'],
  ];
  return (
    <View style={styles.gap}>
      {lignes.map(([role, nom]) => (
        <View key={role}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t(role)}
          </Text>
          <Text variant="bodyMd" tone="onSurface">
            {nom}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Fait({ icone, label, valeur }: { icone: 'account-outline' | 'doctor' | 'cube-outline'; label: string; valeur: string }) {
  const rowDirection = useRowDirection();
  return (
    <Row style={[styles.fait, rowDirection]}>
      <MaterialCommunityIcons name={icone} size={20} color={color.onSurfaceVariant} />
      <View>
        <Text variant="labelSm" tone="onSurfaceVariant">
          {label}
        </Text>
        <Text variant="monoData" tone="onSurface">
          {valeur}
        </Text>
      </View>
    </Row>
  );
}

/** « Informations de la boîte » : son nom, son statut, son cycle, son QR et son contenu. */
export function CarteBoite({ boite }: { boite: BoiteDuCas['boite'] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  return (
    <Card style={styles.carte}>
      <Row style={[styles.titre, rowDirection]}>
        <MaterialCommunityIcons name="cube-outline" size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface">
          {t('panelTray')}
        </Text>
      </Row>
      {!boite ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('panelNoTray')}
        </Text>
      ) : (
        <Row style={[styles.boite, rowDirection]}>
          <View style={[styles.tuile, { backgroundColor: TON.bleu.fond }]}>
            <MaterialCommunityIcons name="cube-outline" size={28} color={TON.bleu.trait} />
          </View>
          <View style={[styles.flex, styles.gap]}>
            <Text variant="labelLg" tone="onSurface" numberOfLines={2}>
              {boite.libelle}
            </Text>
            <BoiteStatusChip boite={{ statut: boite.statut as BoxStatus, date_expiration: boite.date_expiration }} />
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('panelCycle', { date: formatDate(boite.date_sterilisation) })}
            </Text>
            <Button label={t('panelSeeContents')} onPress={() => router.push(`/boites/${boite.id}` as never)} />
          </View>
          <QrMini secret={boite.qr_hash} taille={96} />
        </Row>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  colonne: { gap: space.md },
  carte: { gap: space.md },
  onglets: { borderBottomColor: color.outlineVariant, borderBottomWidth: 1, flexDirection: 'row', gap: space.md },
  onglet: { borderBottomColor: 'transparent', borderBottomWidth: 2, marginBottom: -1, minHeight: 40, justifyContent: 'center' },
  ongletActif: { borderBottomColor: color.primary },
  faits: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  fait: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  boite: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md },
  tuile: { alignItems: 'center', borderRadius: radius.xl, height: 52, justifyContent: 'center', width: 52 },
});
