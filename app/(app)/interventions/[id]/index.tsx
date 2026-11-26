import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  PatientIdBar,
  Row,
  Screen,
  SkeletonList,
  SplitView,
  Text,
  useRowDirection,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  AnomaliesCard,
  ChecklistOmsCard,
  EquipeCard,
  RecommandationsCard,
  RemarqueCard,
  SallePropreButton,
  TempsOperatoireCard,
} from '@/features/interventions/components/Carnet';
import { InterventionStatusChip } from '@/features/interventions/components/InterventionStatusChip';
import { QrScanner } from '@/features/interventions/components/QrScanner';
import {
  useConsommablesCatalogue,
  useDeclarerConsommables,
  useEnregistrerChecklist,
  useHabitudes,
  useIntervention,
  useInterventionBoites,
  useInterventionConsommables,
  useJournaliserSuggestion,
  useScannerBoite,
  useSetInterventionStatut,
} from '@/features/interventions/hooks/useInterventions';
import {
  EMPTY_CHECKLIST,
  formatPatientAge,
  nomSalle,
  reconcileChecklist,
  type ChecklistFlags,
} from '@/features/interventions/types';
import { peut } from '@/features/navigation/capabilities';
import { ReservationsCard } from '@/features/qualite/components/Organisation';
import { RetardCard } from '@/features/qualite/components/Pilotage';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

/** The six toggles from the manual, in the order the manual lists them. */
const CHECKLIST_ITEMS: { key: keyof ChecklistFlags; labelKey: TranslationKey; danger?: boolean }[] = [
  { key: 'salle_prete', labelKey: 'checklistSalle' },
  { key: 'instrumentiste_prete', labelKey: 'checklistInstrumentiste' },
  { key: 'probleme', labelKey: 'checklistProbleme', danger: true },
  { key: 'alerte_chirurgien', labelKey: 'checklistAlerte', danger: true },
  { key: 'acte_annule', labelKey: 'checklistAnnule', danger: true },
  { key: 'rien_a_signaler', labelKey: 'checklistRAS' },
];

export default function InterventionDetailScreen() {
  // L'écran ne proposait aucun geste en fonction du rôle : le chirurgien voyait
  // le scan des plateaux, la déclaration des consommables et le compteur — trois
  // gestes que la base lui refuse. Il découvrait le refus en appuyant.
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();

  const { data: intervention, isPending } = useIntervention(id);
  const { data: boites } = useInterventionBoites(id);
  const { data: declared } = useInterventionConsommables(id);
  const { data: catalogue } = useConsommablesCatalogue();
  const { data: habitudes } = useHabitudes(intervention?.acte.id);
  const journaliser = useJournaliserSuggestion(id);

  const scanner = useScannerBoite(id);
  const checklist = useEnregistrerChecklist(id);
  const declarer = useDeclarerConsommables(id);
  const setStatut = useSetInterventionStatut(id);

  const [flags, setFlags] = useState<ChecklistFlags>(EMPTY_CHECKLIST);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  // The database's refusal is shown, never swallowed.
  const changerStatut = (statut: 'patient_pret' | 'en_cours') => {
    setFeedback(null);
    setStatut.mutateAsync(statut).catch((e: unknown) =>
      setFeedback({ ok: false, message: e instanceof Error ? e.message : t('stateError') }),
    );
  };

  async function handleScan(payload: string) {
    setFeedback(null);
    try {
      const boite = await scanner.mutateAsync(payload);
      setFeedback({ ok: true, message: `${boite.code} — ${t('preopSterileConfirmed')}` });
    } catch (e) {
      // A refusal here is a clinical finding, not a UI error: the tray is not
      // sterile, has expired, or the label is unknown. Show what the server said
      // so the operator knows which tray to fetch instead.
      setFeedback({ ok: false, message: e instanceof Error ? e.message : t('stateError') });
    }
  }

  async function saveChecklist() {
    setFeedback(null);
    try {
      await checklist.mutateAsync({ phase: 'avant_intervention', flags });
      setFeedback({ ok: true, message: t('sterilVerifyDone') });
    } catch (e) {
      setFeedback({ ok: false, message: e instanceof Error ? e.message : t('stateError') });
    }
  }

  async function saveConsommables() {
    setFeedback(null);
    const lignes = Object.entries(quantities)
      .filter(([, q]) => q > 0)
      .map(([consommable_id, quantite_initiale]) => ({ consommable_id, quantite_initiale }));
    if (lignes.length === 0) return;
    try {
      await declarer.mutateAsync(lignes);
      setQuantities({});
      setFeedback({ ok: true, message: t('sterilVerifyDone') });
    } catch (e) {
      setFeedback({ ok: false, message: e instanceof Error ? e.message : t('stateError') });
    }
  }

  if (isPending) {
    return (
      <Screen>
        <SkeletonList rows={5} />
      </Screen>
    );
  }

  if (!intervention) {
    return (
      <Screen>
        <Text variant="bodyMd" tone="error">{t('stateError')}</Text>
        <Button label={t('actionBack')} variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const age = formatPatientAge(intervention.patient.date_naissance);
  const clos = intervention.statut === 'terminee' || intervention.statut === 'annulee';

  const identityAndTrays = (
    <>
      {/* Identity stays pinned above the workflow rather than a step behind it:
          wrong-patient is among the most serious never-events in surgery. */}
      <PatientIdBar
        nom={intervention.patient.nom}
        prenom={intervention.patient.prenom}
        mrn={intervention.patient.mrn}
        allergies={intervention.patient.allergies}
      />

      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('preopIdentity').toUpperCase()}</Text>
        <Text variant="titleMd" tone="onSurface">{intervention.acte.libelle}</Text>
        <Text variant="monoData" tone="onSurfaceVariant">
          {intervention.acte.code}
          {age !== null ? '  ·  ' + t('interPatientAge', { age }) : ''}
          {intervention.salle ? '  ·  ' + nomSalle(intervention.salle) : ''}
        </Text>
        <Row style={styles.row}>
          <InterventionStatusChip statut={intervention.statut} />
        </Row>
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('preopIdentityIntro')}</Text>
      </Card>

      <EquipeCard intervention={intervention} />
      <RecommandationsCard interventionId={intervention.id} />
      <TempsOperatoireCard intervention={intervention} />
      <AnomaliesCard intervention={intervention} />
      <RetardCard interventionId={intervention.id} />
      <ReservationsCard interventionId={intervention.id} />

      {/* Scanner un plateau est le geste de l'instrumentiste. Le chirurgien
          voyait le lecteur et recevait « Rôle non autorisé » en s'en servant. */}
      {peut(role, 'scanner') ? (
        <Card style={styles.gap}>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('preopScan').toUpperCase()}</Text>
          <QrScanner onScan={(p) => void handleScan(p)} busy={scanner.isPending} />
        </Card>
      ) : null}

      {/* La liste des plateaux, elle, reste visible de tous : le chirurgien doit
          pouvoir vérifier ce qui a été monté pour son patient. */}
      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('preopTrays').toUpperCase()}</Text>
        {(boites ?? []).length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('preopNoTrays')}</Text>
        ) : (
          (boites ?? []).map((b) => (
            <Row key={b.boite_id} style={styles.itemRow}>
              <MaterialIcons name="check-circle" size={20} color={color.primary} />
              <View style={styles.flex}>
                <Text variant="bodyLg" tone="onSurface" numberOfLines={1}>{b.boite.libelle}</Text>
                <Text variant="monoData" tone="onSurfaceVariant">{b.boite.code}</Text>
              </View>
            </Row>
          ))
        )}
      </Card>
    </>
  );

  const panseurWork = (
    <>
      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('preopConsumables').toUpperCase()}</Text>
        <Text variant="bodyMd" tone="onSurfaceVariant">{t('preopConsumablesIntro')}</Text>

        {/* Mémoire du bloc : ce que cet acte a consommé dans les cas clos. Une
            proposition — rien n'est déclaré tant que l'équipe n'a pas validé. */}
        {(habitudes ?? []).length > 0 && (declared ?? []).length === 0 ? (
          <View style={styles.memoire}>
            <Text variant="labelSm" tone="onSurfaceVariant">
              {t('memoireTitre', { n: habitudes![0].observations }).toUpperCase()}
            </Text>
            <Text variant="bodyMd" tone="onSurface">
              {habitudes!
                .map((h) => {
                  const c = (catalogue ?? []).find((x) => x.id === h.consommable_id);
                  return c ? `${c.libelle} ≈ ${Math.round(h.mediane)}` : null;
                })
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Button
              label={t('memoireReprendre')}
              variant="secondary"
              onPress={() => {
                // Le 3e quartile, pas la médiane : on ouvre de quoi couvrir un cas
                // un peu plus long que d'habitude, le reste revient au comptage.
                const proposition = Object.fromEntries(
                  habitudes!.map((h) => [h.consommable_id, Math.ceil(h.q3)]),
                );
                setQuantities(proposition);
                // L'équipe a repris la mémoire du bloc : le journal le garde,
                // c'est le taux d'acceptation que le mémoire mesure.
                journaliser.mutate({
                  module: 'bloc_memory',
                  input: { acte: intervention.acte.code, cas: habitudes![0].observations },
                  output: proposition,
                  accepted: true,
                });
              }}
            />
          </View>
        ) : null}

        {(declared ?? []).map((d) => (
          <Row key={d.id} style={styles.itemRow}>
            <MaterialIcons name="inventory-2" size={18} color={color.primary} />
            <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
              {d.consommable.libelle}
            </Text>
            <Text variant="monoData" tone="onSurface">{d.quantite_initiale}</Text>
          </Row>
        ))}

        {(catalogue ?? []).map((c) => {
          const qty = quantities[c.id] ?? 0;
          return (
            <Row key={c.id} style={styles.itemRow}>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
                {c.libelle}
              </Text>
              <Step icon="remove" onPress={() => setQuantities((p) => ({ ...p, [c.id]: Math.max(0, (p[c.id] ?? 0) - 1) }))} />
              <Text variant="monoData" tone={qty > 0 ? 'onSurface' : 'onSurfaceVariant'} style={styles.count}>
                {qty}
              </Text>
              <Step icon="add" onPress={() => setQuantities((p) => ({ ...p, [c.id]: (p[c.id] ?? 0) + 1 }))} />
            </Row>
          );
        })}

        <Button
          label={t('preopDeclare')}
          block
          loading={declarer.isPending}
          disabled={intervention.statut !== 'planifiee' || Object.values(quantities).every((q) => q === 0)}
          onPress={() => void saveConsommables()}
        />
      </Card>

      {/* Checklist OMS : Sign In avant l'induction, Time Out avant l'incision.
          Le Sign Out est sur l'écran de clôture, là où il conditionne la fin. */}
      {peut(role, 'oms') ? (
        <>
          <ChecklistOmsCard interventionId={id} moment="sign_in" close={clos} />
          <ChecklistOmsCard interventionId={id} moment="time_out" close={clos} />
        </>
      ) : null}

      <Card style={styles.gap}>
        <Text variant="labelSm" tone="onSurfaceVariant">{t('preopChecklist').toUpperCase()}</Text>
        {CHECKLIST_ITEMS.map(({ key, labelKey, danger }) => (
          <Toggle
            key={key}
            label={t(labelKey)}
            value={flags[key]}
            danger={danger}
            onToggle={() => setFlags((f) => reconcileChecklist(f, key))}
          />
        ))}
        <Button
          label={t('checklistSave')}
          block
          loading={checklist.isPending}
          onPress={() => void saveChecklist()}
        />
      </Card>

      <View style={styles.gap}>
        <Button
          label={t('preopPatientReady')}
          variant="secondary"
          block
          loading={setStatut.isPending}
          disabled={intervention.statut !== 'planifiee'}
          onPress={() => changerStatut('patient_pret')}
        />
        <Button
          label={t('preopStartOp')}
          block
          loading={setStatut.isPending}
          disabled={intervention.statut !== 'patient_pret'}
          onPress={() => changerStatut('en_cours')}
        />
        {/* Once the operation is running, the counter is where the panseur
            lives; surfacing it here avoids hunting for it mid-case. */}
        {intervention.statut === 'en_cours' ? (
          <Button
            label={t('perOpOpen')}
            block
            onPress={() => router.push(`/interventions/${id}/per-op` as never)}
          />
        ) : null}
        {intervention.statut === 'en_cours' && peut(role, 'cloturer') ? (
          <Button
            label={t('closureTitle')}
            variant="secondary"
            block
            onPress={() => router.push(`/interventions/${id}/cloture` as never)}
          />
        ) : null}
      </View>
    </>
  );

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">{t('actionBack').toUpperCase()}</Text>
      </Pressable>

      {feedback ? (
        <Card style={feedback.ok ? styles.okCard : styles.errCard}>
          <Row style={styles.row}>
            <MaterialIcons
              name={feedback.ok ? 'check-circle' : 'error-outline'}
              size={18}
              color={feedback.ok ? color.onPrimaryFixed : color.onErrorContainer}
            />
            <Text
              variant="bodyMd"
              style={[styles.flex, { color: feedback.ok ? color.onPrimaryFixed : color.onErrorContainer }]}
            >
              {feedback.message}
            </Text>
          </Row>
        </Card>
      ) : null}

      {/* La colonne de droite porte la déclaration des consommables, la
          checklist et les bascules de statut — les gestes du panseur et de
          l'instrumentiste, tous refusés au chirurgien par la base. On ne la lui
          propose donc pas ; il garde l'identité, les plateaux et, ci-dessous,
          ce qui relève de lui. */}
      {peut(role, 'declarer') || peut(role, 'checklist') ? (
        <SplitView primary={identityAndTrays} secondary={panseurWork} />
      ) : (
        identityAndTrays
      )}

      {/* Carnet : le chirurgien laisse une remarque à la surveillante, à
          l'instrumentiste (position, matériel…) ; toute l'équipe le peut. */}
      <RemarqueCard interventionId={id} />

      {/* Acte terminé : la salle est passée en nettoyage d'elle-même. */}
      {intervention.salle?.statut === 'nettoyage' ? (
        <SallePropreButton salleId={intervention.salle.id} code={intervention.salle.code} />
      ) : null}

      {/* Le chirurgien ouvre le compte-rendu depuis ici : c'est son geste, et le
          chercher ailleurs en fin d'intervention fait perdre du temps. */}
      {peut(role, 'signer') ? (
        <Button
          label={t('reportTitle')}
          variant="secondary"
          block
          onPress={() => router.push(`/interventions/${id}/compte-rendu` as never)}
        />
      ) : null}
    </Screen>
  );
}

function Step({ icon, onPress }: { icon: 'add' | 'remove'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.stepButton}>
      <MaterialIcons name={icon} size={20} color={color.onSurface} />
    </Pressable>
  );
}

function Toggle({
  label,
  value,
  danger = false,
  onToggle,
}: {
  label: string;
  value: boolean;
  danger?: boolean;
  onToggle: () => void;
}) {
  const rowDirection = useRowDirection();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityLabel={label}
      onPress={onToggle}
      style={[styles.toggle, rowDirection]}
    >
      <MaterialIcons
        name={value ? 'check-circle' : 'radio-button-unchecked'}
        size={24}
        // A set problem or alert reads crimson: these three toggles escalate,
        // and they should not look like the routine confirmations beside them.
        color={value ? (danger ? color.error : color.primary) : color.outline}
      />
      <Text variant="bodyLg" tone={value && danger ? 'error' : 'onSurface'} style={styles.flex}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  flex: { flex: 1 },
  memoire: {
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
    gap: space.xs,
    padding: space.sm,
  },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  itemRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  toggle: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  count: { minWidth: 28, textAlign: 'center' },
  stepButton: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
    height: touchTarget,
    justifyContent: 'center',
    width: touchTarget,
  },
  okCard: { backgroundColor: color.primaryFixed, borderColor: color.primary },
  errCard: { backgroundColor: color.errorContainer, borderColor: color.error },
});
