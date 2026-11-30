import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAssocierBoite, useInterventionsDuJour } from '@/features/interventions/hooks/useInterventions';
import { peut } from '@/features/navigation/capabilities';
import { Emplacement } from '@/features/qualite/components/Emplacement';
import { Retraitement } from '@/features/qualite/components/Retraitement';
import { SignalerNonConformite } from '@/features/qualite/components/SignalerNonConformite';
import { useBloquerBoite } from '@/features/qualite/qualite';
import { EtiquetteQr } from '@/features/sterilisation/components/EtiquetteQr';
import { FicheBoite, formatDate } from '@/features/sterilisation/components/FicheBoite';
import { CompositionModifiable, JournalBoite } from '@/features/qualite/components/Organisation';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useBoite, useComposition, useUtilisationsBoite } from '@/features/sterilisation/hooks/useSterilisation';
import { secretLu } from '@/features/sterilisation/services/lecture';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

/**
 * La fiche d'une boîte, pour tous les rôles : ce que le scan d'une étiquette
 * ouvre (Fiche, « QR code et contenu de référence », priorité 1). Le nom, le
 * statut et sa date, le contenu attendu, ses passages à l'autoclave, les
 * interventions où elle a servi ; puis le geste que le rôle peut faire.
 */
export default function FicheBoiteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { role } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();

  const { data: boite, isPending } = useBoite(id);
  const { data: composition } = useComposition(id);
  const { data: utilisations } = useUtilisationsBoite(id);
  const secret = secretLu(id);

  if (isPending) {
    return (
      <Screen>
        <SkeletonList rows={5} />
      </Screen>
    );
  }

  if (!boite) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">
          {t('scanUnknown')}
        </Text>
        <Button label={t('navScanner')} variant="secondary" onPress={() => router.replace('/scanner' as never)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('actionBack').toUpperCase()}
        </Text>
      </Pressable>

      <FicheBoite boite={boite} />
      {/* Points de vigilance de la Fiche : le scan montre ce qui est enregistré,
          il ne prouve ni la présence de chaque instrument ni le cycle. */}
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('scanDisclaimer')}
      </Text>

      {secret && peut(role, 'scanner') && boite.statut === 'sterile' ? <Associer secret={secret} boiteId={boite.id} /> : null}

      <Emplacement boite={boite} />
      <Retraitement boite={boite} />
      {peut(role, 'signaler') ? <SignalerNonConformite boiteId={boite.id} /> : null}

      {peut(role, 'message') ? (
        <Lien
          label={t('boxReportToInstrumentiste')}
          icon="mail-outline"
          onPress={() =>
            router.push({ pathname: '/messages', params: { boite: boite.id, texte: `${boite.code} : ` } } as never)
          }
        />
      ) : null}

      {peut(role, 'steriliser') ? (
        <Lien label={t('boxOpenVerification')} icon="fact-check" onPress={() => router.push(`/sterilisation/${boite.id}` as never)} />
      ) : null}

      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('boxContents').toUpperCase()}
        </Text>
        {composition ? (
          composition.map((ligne, i) => (
            <Row key={ligne.instrument_id} style={[styles.ligne, i > 0 && styles.filet]}>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
                {ligne.instrument.libelle}
              </Text>
              <Text variant="monoData" tone="onSurface">
                × {ligne.quantite_attendue}
              </Text>
            </Row>
          ))
        ) : (
          <SkeletonList rows={3} />
        )}
      </Card>

      {composition ? <CompositionModifiable boiteId={boite.id} lignes={composition} /> : null}
      <JournalBoite boiteId={boite.id} />

      {utilisations && utilisations.length > 0 ? (
        <Card style={styles.gap}>
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('boxUsedIn').toUpperCase()}
          </Text>
          {utilisations.map((u, i) =>
            u.intervention ? (
              <Pressable
                key={`${u.intervention.id}-${u.scanne_at}`}
                accessibilityRole="link"
                onPress={() => router.push(`/interventions/${u.intervention!.id}` as never)}
                style={[styles.ligne, rowDirection, i > 0 && styles.filet]}
              >
                <Text variant="monoData" tone="onSurfaceVariant">
                  {formatDate(u.intervention.date_prevue)}
                </Text>
                <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
                  {u.intervention.acte?.libelle ?? '—'}
                </Text>
                <Text variant="monoData" tone="onSurfaceVariant">
                  {u.intervention.salle?.code ?? ''}
                </Text>
              </Pressable>
            ) : null,
          )}
        </Card>
      ) : null}

      {peut(role, 'composer') ? <EtiquetteQr secret={boite.qr_hash} code={boite.code} libelle={boite.libelle} /> : null}
    </Screen>
  );
}

/**
 * Après une lecture d'étiquette, la boîte se rattache à une intervention du
 * jour. La base refuse une boîte non stérile ou périmée et le dit : son message
 * est affiché tel quel, c'est un constat, pas une panne.
 */
function Associer({ secret, boiteId }: { secret: string; boiteId: string }) {
  const { role, profile } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const { data: programme } = useInterventionsDuJour();
  const associer = useAssocierBoite();
  const [retour, setRetour] = useState<{ ok: boolean; texte: string; interventionId?: string } | null>(null);
  // Avant l'ouverture : l'emballage et l'indicateur de passage, vus de ses yeux.
  const [emballage, setEmballage] = useState(false);
  const [indicateur, setIndicateur] = useState(false);
  const bloquer = useBloquerBoite();
  const verifie = emballage && indicateur;

  // Les siennes d'abord ; la surveillante choisit parmi toutes.
  const aMoi = (i: { instrumentiste_id?: string | null; panseur_id?: string | null }) =>
    (role === 'instrumentiste' && i.instrumentiste_id === profile?.id) ||
    (role === 'panseur' && i.panseur_id === profile?.id);
  const cas = (programme ?? [])
    .filter((i) => i.statut !== 'terminee' && i.statut !== 'annulee')
    .sort((a, b) => Number(aMoi(b)) - Number(aMoi(a)));

  async function choisir(interventionId: string) {
    setRetour(null);
    try {
      const boite = await associer.mutateAsync({ interventionId, qrHash: secret });
      setRetour({ ok: true, texte: `${boite.code} — ${t('preopSterileConfirmed')}`, interventionId });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <Card style={styles.gap}>
      <Text variant="titleMd" tone="onSurface">
        {t('boxAssociate')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('boxAssociateIntro')}
      </Text>
      <Coche label={t('openPackaging')} valeur={emballage} onChange={setEmballage} />
      <Coche label={t('openIndicator')} valeur={indicateur} onChange={setIndicateur} />
      <Lien
        label={t('openDefect')}
        icon="block"
        loading={bloquer.isPending}
        onPress={async () => {
          try {
            await bloquer.mutateAsync({ boiteId, motif: t('openDefectReason') });
            setRetour({ ok: false, texte: t('openDefectDone') });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
      {!verifie ? null : !programme ? (
        <SkeletonList rows={2} />
      ) : cas.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('boxAssociateNone')}
        </Text>
      ) : (
        cas.map((i, n) => (
          <Row key={i.id} style={[styles.ligne, n > 0 && styles.filet]}>
            <Text variant="monoData" tone="onSurface">
              {new Date(i.date_prevue).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })}
            </Text>
            <View style={styles.flex}>
              <Text variant="bodyMd" tone="onSurface" numberOfLines={2}>
                {i.acte?.libelle ?? '—'}
              </Text>
              <Text variant="labelSm" tone="onSurfaceVariant">
                {i.salle?.code ?? ''}
              </Text>
            </View>
            <Lien label={t('boxAssociateAction')} icon="link" loading={associer.isPending} onPress={() => void choisir(i.id)} />
          </Row>
        ))
      )}
      {retour ? (
        <View style={styles.gap}>
          <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
            {retour.texte}
          </Text>
          {retour.interventionId ? (
            <Lien
              label={t('boxOpenIntervention')}
              icon="arrow-forward"
              onPress={() => router.push(`/interventions/${retour.interventionId}` as never)}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Coche({ label, valeur, onChange }: { label: string; valeur: boolean; onChange: (v: boolean) => void }) {
  const rowDirection = useRowDirection();
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={valeur}
      onPress={() => onChange(!valeur)}
      style={[styles.ligne, rowDirection, styles.coche]}
    >
      <MaterialIcons name={valeur ? 'check-box' : 'check-box-outline-blank'} size={24} color={valeur ? color.primary : color.outline} />
      <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  coche: { minHeight: 44 },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  gap: { gap: space.sm },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingVertical: space.xs },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
});
