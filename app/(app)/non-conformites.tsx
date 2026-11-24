import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, StatusChip, Text, useRowDirection, type StatusTone } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCollegues } from '@/features/messages/messages';
import { peut } from '@/features/navigation/capabilities';
import { useAssignerAnomalie, useCloturerAnomalie, useNonConformites, type NonConformite } from '@/features/qualite/qualite';
import { PhotosNc } from '@/features/qualite/components/Pilotage';
import { plier } from '@/features/sterilisation/services/catalogue';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

const CATEGORIE: Record<NonConformite['categorie'], TranslationKey> = {
  materiel: 'ncMateriel',
  sterilite: 'ncSterilite',
  patient: 'ncPatient',
  comptage: 'ncComptage',
  autre: 'ncAutre',
};
const GRAVITE: Record<NonConformite['gravite'], { ton: StatusTone; glyph: string; label: TranslationKey }> = {
  critique: { ton: 'danger', glyph: '!', label: 'ncCritique' },
  warning: { ton: 'warning', glyph: '▲', label: 'ncWarning' },
  info: { ton: 'info', glyph: 'i', label: 'ncInfo' },
};
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * Les non-conformités, suivies jusqu'à leur clôture (Recommandations,
 * priorité 1) : qui l'a signalée, à qui le suivi est confié et pour quand,
 * l'action corrective qui la referme. La base montre à chacun ce qu'il a le
 * droit de voir : l'agent, les boîtes et les cycles ; l'équipe soignante, tout.
 */
export default function NonConformitesScreen() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data, isPending } = useNonConformites();
  const [vue, setVue] = useState<'ouvertes' | 'closes'>('ouvertes');

  const ouvertes = (data ?? []).filter((n) => !n.resolue_at);
  const closes = (data ?? []).filter((n) => n.resolue_at);
  const liste = vue === 'ouvertes' ? ouvertes : closes;

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navNonConformites')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('ncIntro')}
        </Text>
      </View>
      <Row style={[styles.onglets, rowDirection]}>
        {(['ouvertes', 'closes'] as const).map((v) => (
          <Pressable
            key={v}
            accessibilityRole="tab"
            accessibilityState={{ selected: vue === v }}
            onPress={() => setVue(v)}
            style={[styles.onglet, vue === v && styles.ongletActif]}
          >
            <Text variant="labelLg" tone={vue === v ? 'primary' : 'onSurfaceVariant'}>
              {t(v === 'ouvertes' ? 'ncOpen' : 'ncClosed')} · {(v === 'ouvertes' ? ouvertes : closes).length}
            </Text>
          </Pressable>
        ))}
      </Row>
      {isPending ? (
        <SkeletonList rows={4} />
      ) : liste.length === 0 ? (
        <Card>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('ncNone')}
          </Text>
        </Card>
      ) : (
        liste.map((n) => <CarteNc key={n.id} nc={n} />)
      )}
    </Screen>
  );
}

function CarteNc({ nc }: { nc: NonConformite }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const { role, profile } = useAuth();
  const g = GRAVITE[nc.gravite];
  const peutClore = !nc.resolue_at && (peut(role, 'assigner') || nc.assigne_a === profile?.id);

  return (
    <Card accent={nc.resolue_at ? null : nc.gravite === 'critique' ? 'error' : 'warning'} style={styles.carte}>
      <Row style={[styles.tete, rowDirection]}>
        <StatusChip label={t(g.label)} tone={g.ton} glyph={g.glyph} />
        <Text variant="labelLg" tone="onSurface" style={styles.flex}>
          {t(CATEGORIE[nc.categorie])}
        </Text>
        <Text variant="monoData" tone="onSurfaceVariant">
          {date(nc.declaree_at)}
        </Text>
      </Row>
      <Text variant="bodyMd" tone="onSurface" style={styles.paragraphe}>
        {nc.description}
      </Text>
      <Row style={[styles.infos, rowDirection]}>
        {nc.auteur ? (
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('ncDeclaredBy', { nom: `${nc.auteur.prenom} ${nc.auteur.nom}` })}
          </Text>
        ) : null}
        {nc.assigne ? (
          <Text variant="labelSm" tone="onSurfaceVariant">
            {t('ncAssignedTo', { nom: `${nc.assigne.prenom} ${nc.assigne.nom}` })}
            {nc.echeance ? ` · ${t('ncDue', { date: date(nc.echeance) })}` : ''}
          </Text>
        ) : null}
        {nc.boite ? (
          <Pressable accessibilityRole="link" onPress={() => router.push(`/boites/${nc.boite!.id}` as never)}>
            <Text variant="labelSm" tone="primary">
              {nc.boite.code}
            </Text>
          </Pressable>
        ) : null}
        {nc.intervention_id ? (
          <Pressable accessibilityRole="link" onPress={() => router.push(`/interventions/${nc.intervention_id}` as never)}>
            <Text variant="labelSm" tone="primary">
              {t('boxOpenIntervention')}
            </Text>
          </Pressable>
        ) : null}
      </Row>
      {nc.resolue_at ? (
        <Text variant="bodyMd" tone="onSuccessContainer">
          ✓ {t('ncClosedWith', { action: nc.action_corrective ?? nc.resolution ?? '' })}
        </Text>
      ) : null}
      <PhotosNc ncId={nc.id} ouverte={!nc.resolue_at} />
      {!nc.resolue_at && peut(role, 'assigner') ? <Assigner nc={nc} /> : null}
      {peutClore ? <Clore nc={nc} /> : null}
    </Card>
  );
}

function Assigner({ nc }: { nc: NonConformite }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: collegues } = useCollegues();
  const assigner = useAssignerAnomalie();
  const [cherche, setCherche] = useState('');
  const [qui, setQui] = useState<string | null>(nc.assigne_a);
  const [delai, setDelai] = useState<number | null>(3);
  const [erreur, setErreur] = useState<string | null>(null);

  const proposes = useMemo(() => {
    const terme = plier(cherche.trim());
    return (collegues ?? []).filter((c) => !terme || plier(`${c.prenom} ${c.nom}`).includes(terme)).slice(0, 6);
  }, [collegues, cherche]);

  async function valider() {
    if (!qui) return;
    setErreur(null);
    const echeance = delai === null ? null : new Date(Date.now() + delai * 86_400_000).toISOString().slice(0, 10);
    try {
      await assigner.mutateAsync({ id: nc.id, assigneA: qui, echeance });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <View style={styles.action}>
      <Text variant="labelLg" tone="onSurface">
        {t('ncAssign')}
      </Text>
      <TextInput
        value={cherche}
        onChangeText={setCherche}
        placeholder={t('messagesSearchPerson')}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('messagesSearchPerson')}
        style={styles.saisie}
      />
      <Row style={[styles.choixLigne, rowDirection]}>
        {proposes.map((c) => (
          <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ selected: qui === c.id }} onPress={() => setQui(c.id)} style={[styles.choix, qui === c.id && styles.choixActif]}>
            <Text variant="labelSm" tone={qui === c.id ? 'onPrimary' : 'onSurface'}>
              {c.prenom} {c.nom}
            </Text>
          </Pressable>
        ))}
      </Row>
      <Row style={[styles.choixLigne, rowDirection]}>
        {[1, 3, 7].map((j) => (
          <Pressable key={j} accessibilityRole="radio" accessibilityState={{ selected: delai === j }} onPress={() => setDelai(j)} style={[styles.choix, delai === j && styles.choixActif]}>
            <Text variant="labelSm" tone={delai === j ? 'onPrimary' : 'onSurface'}>
              {t('ncInDays', { n: j })}
            </Text>
          </Pressable>
        ))}
      </Row>
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
      <Button label={t('ncAssign')} variant="secondary" disabled={!qui} loading={assigner.isPending} onPress={() => void valider()} />
    </View>
  );
}

function Clore({ nc }: { nc: NonConformite }) {
  const { t } = useTranslation();
  const clore = useCloturerAnomalie();
  const [action, setAction] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <View style={styles.action}>
      <TextInput
        value={action}
        onChangeText={setAction}
        placeholder={t('ncAction')}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('ncAction')}
        multiline
        style={[styles.saisie, styles.saisieLongue]}
      />
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
      <Button
        label={t('ncClose')}
        disabled={!action.trim()}
        loading={clore.isPending}
        onPress={async () => {
          setErreur(null);
          try {
            await clore.mutateAsync({ id: nc.id, action: action.trim() });
          } catch (e) {
            setErreur(e instanceof Error ? e.message : t('stateError'));
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  onglets: { borderBottomColor: color.outlineVariant, borderBottomWidth: 1, flexDirection: 'row', gap: space.lg },
  onglet: { borderBottomColor: 'transparent', borderBottomWidth: 2, justifyContent: 'center', marginBottom: -1, minHeight: touchTarget },
  ongletActif: { borderBottomColor: color.primary },
  carte: { gap: space.sm },
  tete: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  infos: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  action: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.sm, paddingTop: space.sm },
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
  saisieLongue: { minHeight: 80, paddingVertical: space.sm, textAlignVertical: 'top' },
  choixLigne: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixActif: { backgroundColor: color.primary, borderColor: color.primary },
});
