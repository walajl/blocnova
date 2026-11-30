import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { Section } from '@/features/dashboard/components/Elements';
import { useCollegues } from '@/features/messages/messages';
import { peut } from '@/features/navigation/capabilities';
import { formatDate } from '@/features/sterilisation/components/FicheBoite';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useBoites } from '@/features/sterilisation/hooks/useSterilisation';
import { plier } from '@/features/sterilisation/services/catalogue';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import {
  useAnnulerReservation,
  useConsommation,
  useCouts,
  useJournalBoite,
  useModifierComposition,
  usePrendreBoite,
  useRemplacementsPossibles,
  useRemplacer,
  useReservations,
  useReserver,
  useTaches,
  type EvenementBoite,
} from '../qualite';

type Retour = { ok: boolean; texte: string } | null;
const heure = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dinars = (n: number) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;

/** Fait le geste, dit le résultat : le message de la base tel quel en cas de refus. */
function useRetour() {
  const { t } = useTranslation();
  const [retour, setRetour] = useState<Retour>(null);
  async function faire(geste: () => Promise<unknown>, apres?: () => void) {
    setRetour(null);
    try {
      await geste();
      apres?.();
      setRetour({ ok: true, texte: t('stockSaved') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }
  const affiche = retour ? (
    <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
      {retour.texte}
    </Text>
  ) : null;
  return { faire, affiche };
}

function Saisie(props: { valeur: string; onChange: (v: string) => void; label: string }) {
  return (
    <TextInput
      value={props.valeur}
      onChangeText={props.onChange}
      placeholder={props.label}
      placeholderTextColor={color.placeholder}
      accessibilityLabel={props.label}
      style={styles.saisie}
    />
  );
}

// --- Réservations d'une intervention -------------------------------------------

/**
 * Les boîtes réservées pour l'intervention. La base refuse une boîte que tient
 * déjà une autre intervention du jour ; « en secours » ne l'engage pas.
 */
export function ReservationsCard({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data: reservations, isPending } = useReservations(interventionId);
  const annuler = useAnnulerReservation();
  const { faire, affiche } = useRetour();
  const [remplacer, setRemplacer] = useState<string | null>(null);
  const gere = peut(role, 'reserver');

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('resaTitle').toUpperCase()}
      </Text>
      {isPending ? (
        <SkeletonList rows={2} />
      ) : (reservations ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('resaNone')}
        </Text>
      ) : (
        (reservations ?? []).map((r, i) => (
          <View key={r.boite_id} style={i > 0 ? styles.filet : undefined}>
            <Row style={[styles.ligne, rowDirection]}>
              <View style={styles.flex}>
                <Text variant="bodyMd" tone="onSurface">
                  {r.boite?.libelle ?? '—'}
                </Text>
                <Text variant="monoData" tone="onSurfaceVariant">
                  {r.boite?.code}
                </Text>
              </View>
              {r.secours ? <StatusChip label={t('resaSpare')} tone="neutral" glyph="+" /> : null}
            </Row>
            {gere ? (
              <Row style={[styles.actions, rowDirection]}>
                <Lien label={t('resaReplace')} icon="swap-horiz" onPress={() => setRemplacer(remplacer === r.boite_id ? null : r.boite_id)} />
                <Lien
                  label={t('resaCancel')}
                  icon="close"
                  loading={annuler.isPending}
                  onPress={() => void faire(() => annuler.mutateAsync({ cas: interventionId, boiteId: r.boite_id }))}
                />
              </Row>
            ) : null}
            {remplacer === r.boite_id ? (
              <RemplacerBoite interventionId={interventionId} boiteId={r.boite_id} fini={() => setRemplacer(null)} />
            ) : null}
          </View>
        ))
      )}
      {affiche}
      {gere ? <Reserver interventionId={interventionId} dejaPrises={(reservations ?? []).map((r) => r.boite_id)} /> : null}
    </Card>
  );
}

function Reserver({ interventionId, dejaPrises }: { interventionId: string; dejaPrises: string[] }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: boites } = useBoites();
  const reserver = useReserver();
  const { faire, affiche } = useRetour();
  const [cherche, setCherche] = useState('');
  const [secours, setSecours] = useState(false);
  const proposees = useMemo(() => {
    const terme = plier(cherche.trim());
    if (!terme) return [];
    return (boites ?? [])
      .filter((b) => !dejaPrises.includes(b.id) && !['indisponible', 'perime', 'contamine'].includes(b.statut))
      .filter((b) => plier(`${b.code} ${b.libelle} ${b.type ?? ''}`).includes(terme))
      .slice(0, 6);
  }, [boites, cherche, dejaPrises]);

  return (
    <View style={[styles.gap, styles.filet]}>
      <Text variant="labelLg" tone="onSurface">
        {t('resaAdd')}
      </Text>
      <Saisie valeur={cherche} onChange={setCherche} label={t('resaSearch')} />
      <Pressable
        accessibilityRole="checkbox"
        aria-checked={secours}
        onPress={() => setSecours((v) => !v)}
        style={[styles.coche, rowDirection]}
      >
        <MaterialCommunityIcons name={secours ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={secours ? color.primary : color.outline} />
        <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
          {t('resaSpareHint')}
        </Text>
      </Pressable>
      {proposees.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          disabled={reserver.isPending}
          onPress={() => void faire(() => reserver.mutateAsync({ cas: interventionId, boiteId: b.id, secours }), () => setCherche(''))}
          style={[styles.choixLigne, rowDirection]}
        >
          <Text variant="monoData" tone="onSurface">
            {b.code}
          </Text>
          <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={1}>
            {b.libelle}
          </Text>
          <Text variant="labelSm" tone="primary">
            {t('resaDo')}
          </Text>
        </Pressable>
      ))}
      {affiche}
    </View>
  );
}

function RemplacerBoite({ interventionId, boiteId, fini }: { interventionId: string; boiteId: string; fini: () => void }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: possibles, isPending } = useRemplacementsPossibles(boiteId);
  const remplacer = useRemplacer();
  const { faire, affiche } = useRetour();
  const [choix, setChoix] = useState<string | null>(null);
  const [motif, setMotif] = useState('');

  return (
    <View style={[styles.gap, styles.encart]}>
      <Text variant="labelLg" tone="onSurface">
        {t('replTitle')}
      </Text>
      {isPending ? (
        <SkeletonList rows={2} />
      ) : (possibles ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="error">
          {t('replNone')}
        </Text>
      ) : (
        (possibles ?? []).map((p) => (
          <Pressable
            key={p.boite_id}
            accessibilityRole="radio"
            aria-checked={choix === p.boite_id}
            onPress={() => setChoix(p.boite_id)}
            style={[styles.choixLigne, rowDirection, choix === p.boite_id && styles.choixActif]}
          >
            <MaterialCommunityIcons name={choix === p.boite_id ? 'radiobox-marked' : 'radiobox-blank'} size={22} color={color.primary} />
            <View style={styles.flex}>
              <Text variant="bodyMd" tone="onSurface">
                {p.libelle} {p.sachet ? `· ${t('replPouch', { n: p.instruments_communs })}` : ''}
              </Text>
              <Text variant="monoData" tone="onSurfaceVariant">
                {p.code}
                {p.emplacement ? ` · ${p.emplacement}` : ''}
                {p.date_expiration ? ` · ${formatDate(p.date_expiration)}` : ''}
              </Text>
            </View>
          </Pressable>
        ))
      )}
      <Saisie valeur={motif} onChange={setMotif} label={t('replReason')} />
      {affiche}
      <Button
        label={t('replValidate')}
        disabled={!choix || !motif.trim()}
        loading={remplacer.isPending}
        onPress={() => void faire(() => remplacer.mutateAsync({ cas: interventionId, ancienne: boiteId, nouvelle: choix!, motif }), fini)}
      />
    </View>
  );
}

// --- Composition modifiable -------------------------------------------------------

/** Changer une quantité ou retirer un instrument, toujours avec un motif : la base garde chaque version. */
export function CompositionModifiable({
  boiteId,
  lignes,
}: {
  boiteId: string;
  lignes: { instrument_id: string; quantite_attendue: number; instrument: { libelle: string } }[];
}) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const modifier = useModifierComposition();
  const { faire, affiche } = useRetour();
  const [ouvert, setOuvert] = useState(false);
  const [ligne, setLigne] = useState<string | null>(null);
  const [quantite, setQuantite] = useState('');
  const [motif, setMotif] = useState('');
  if (!peut(role, 'composer')) return null;
  if (!ouvert) return <Lien label={t('compoEdit')} icon="edit" onPress={() => setOuvert(true)} />;
  const n = Number.parseInt(quantite, 10);

  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('compoEdit')}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {t('compoIntro')}
      </Text>
      {lignes.map((l) => (
        <Pressable
          key={l.instrument_id}
          accessibilityRole="radio"
          aria-checked={ligne === l.instrument_id}
          onPress={() => {
            setLigne(l.instrument_id);
            setQuantite(String(l.quantite_attendue));
          }}
          style={[styles.choixLigne, ligne === l.instrument_id && styles.choixActif]}
        >
          <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
            {l.instrument.libelle}
          </Text>
          <Text variant="monoData" tone="onSurface">
            × {l.quantite_attendue}
          </Text>
        </Pressable>
      ))}
      {ligne ? (
        <>
          <Saisie valeur={quantite} onChange={setQuantite} label={t('compoQty')} />
          <Saisie valeur={motif} onChange={setMotif} label={t('compoReason')} />
          {affiche}
          <Button
            label={t('compoSave')}
            disabled={!(n >= 0) || !motif.trim()}
            loading={modifier.isPending}
            onPress={() =>
              void faire(() => modifier.mutateAsync({ boiteId, instrumentId: ligne, quantite: n, motif }), () => {
                setLigne(null);
                setMotif('');
              })
            }
          />
        </>
      ) : null}
    </Card>
  );
}

// --- Historique d'une boîte -----------------------------------------------------------

const EVENEMENT: Record<EvenementBoite['quoi'], TranslationKey> = {
  statut: 'evtStatus',
  retraitement: 'evtReprocessing',
  cycle: 'evtCycle',
  intervention: 'evtCase',
  emplacement: 'evtPlace',
  non_conformite: 'evtNc',
  cloture_nc: 'evtNcClosed',
  composition: 'evtComposition',
  remplacement: 'evtReplaced',
};

export function JournalBoite({ boiteId }: { boiteId: string }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: evenements, isPending } = useJournalBoite(boiteId);
  const { data: collegues } = useCollegues();
  const nom = (id: string | null) => {
    const p = collegues?.find((c) => c.id === id);
    return p ? `${p.prenom} ${p.nom}` : null;
  };

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('evtTitle').toUpperCase()}
      </Text>
      {isPending ? (
        <SkeletonList rows={4} />
      ) : (evenements ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('evtNone')}
        </Text>
      ) : (
        (evenements ?? []).slice(0, 60).map((e, i) => (
          <Row key={`${e.quand}-${i}`} style={[styles.evenement, rowDirection, i > 0 && styles.filet]}>
            <Text variant="monoData" tone="onSurfaceVariant" style={styles.quand}>
              {heure(e.quand)}
            </Text>
            <View style={styles.flex}>
              <Text variant="labelLg" tone="onSurface">
                {t(EVENEMENT[e.quoi])}
              </Text>
              {e.detail ? (
                <Text variant="bodyMd" tone="onSurface">
                  {e.detail}
                </Text>
              ) : null}
              {nom(e.par) ? (
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {nom(e.par)}
                </Text>
              ) : null}
            </View>
          </Row>
        ))
      )}
    </Card>
  );
}

// --- Tâches de la stérilisation -------------------------------------------------------

/** Les boîtes à traiter, la plus urgente d'abord ; « Je m'en occupe » évite que deux agents fassent la même. */
export function TachesSterilisation() {
  const { t } = useTranslation();
  const { role, profile } = useAuth();
  const rowDirection = useRowDirection();
  const { data: taches, isPending } = useTaches();
  const { data: collegues } = useCollegues();
  const prendre = usePrendreBoite();
  const peutPrendre = peut(role, 'retraiter');
  const { faire, affiche } = useRetour();

  return (
    <Section icone="clipboard-list-outline" titre={t('tasksTitle')}>
      {affiche}
      {isPending ? (
        <SkeletonList rows={4} />
      ) : (taches ?? []).length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('tasksNone')}
        </Text>
      ) : (
        (taches ?? []).slice(0, 12).map((tache, i) => {
          const qui = collegues?.find((c) => c.id === tache.pris_par);
          const moi = tache.pris_par === profile?.id;
          return (
            <Row key={tache.boite_id} style={[styles.tache, rowDirection, i > 0 && styles.filet]}>
              <View style={styles.flex}>
                <Text variant="bodyMd" tone="onSurface">
                  <Text variant="monoData" tone="onSurface">
                    {tache.code}
                  </Text>{' '}
                  {tache.libelle}
                </Text>
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {t(`tasksStatus_${tache.statut}` as TranslationKey)}
                  {tache.etape ? ` · ${tache.etape}` : ''}
                  {tache.besoin_le ? ` · ${t('tasksNeeded', { date: heure(tache.besoin_le) })}` : ''}
                </Text>
                {qui ? (
                  <Text variant="labelSm" tone="primary">
                    {t('tasksTakenBy', { nom: `${qui.prenom} ${qui.nom}` })}
                  </Text>
                ) : null}
              </View>
              {tache.immobilisee ? <StatusChip label={t('tasksStuck')} tone="warning" glyph="⏳" /> : null}
              {peutPrendre ? (
                <Lien
                  label={t(moi ? 'tasksRelease' : 'tasksTake')}
                  icon={moi ? 'undo' : 'pan-tool'}
                  loading={prendre.isPending && prendre.variables === tache.boite_id}
                  onPress={() => void faire(() => prendre.mutateAsync(tache.boite_id))}
                />
              ) : null}
            </Row>
          );
        })
      )}
    </Section>
  );
}

// --- Coûts -------------------------------------------------------------------------------

/** Les 30 derniers jours : ce qui est sorti du stock et ce qu'a coûté chaque intervention, aux prix saisis. */
export function CoutsPeriode() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const debut = aujourdhui(-30);
  const fin = aujourdhui(0);
  const { data: couts, isPending } = useCouts(debut, fin);
  const { data: conso } = useConsommation(debut, fin);
  const total = (couts ?? []).reduce((s, c) => s + Number(c.cout), 0);
  const sansPrix = (couts ?? []).some((c) => c.lignes_sans_prix > 0);
  const sorties = (conso ?? []).filter((c) => c.sorties > 0).slice(0, 10);

  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('costTitle')}
      </Text>
      {isPending ? (
        <SkeletonList rows={3} />
      ) : (
        <>
          <Text variant="figure" tone="onSurface">
            {dinars(total)}
          </Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('costIntro', { n: (couts ?? []).length })}
          </Text>
          {sansPrix ? (
            <Text variant="bodyMd" tone="error">
              {t('costMissingPrice')}
            </Text>
          ) : null}
          {sorties.map((c, i) => (
            <Row key={c.consommable_id} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
                {c.libelle}
              </Text>
              <Text variant="monoData" tone="onSurface">
                {c.sorties}
              </Text>
              <Text variant="monoData" tone="onSurfaceVariant" style={styles.montant}>
                {c.cout === null ? '—' : dinars(Number(c.cout))}
              </Text>
            </Row>
          ))}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  encart: { backgroundColor: color.background, borderRadius: radius.xl, padding: space.md },
  coche: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  choixLigne: {
    alignItems: 'center',
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixActif: { borderColor: color.primary },
  evenement: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
  quand: { minWidth: 96 },
  tache: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingVertical: space.xs },
  montant: { minWidth: 110, textAlign: 'right' },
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
