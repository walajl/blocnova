import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useComposition } from '@/features/sterilisation/hooks/useSterilisation';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

import { useComptagesInstruments, useCompterBoite, type LigneComptee, type MomentComptage } from '../qualite';

const MOMENTS: [MomentComptage, TranslationKey][] = [
  ['initial', 'countInitial'],
  ['intermediaire', 'countIntermediate'],
  ['final', 'countFinal'],
];

/**
 * Le comptage des instruments de chaque boîte associée, au début, en cours
 * (avant de refermer une cavité) et à la fin. Au début et en cours, chaque
 * ligne part du nombre attendu ; on corrige ce qui diffère. Le final part de
 * rien : chaque ligne est comptée. Un écart final ouvre une discordance qui
 * bloque la clôture jusqu'au recompte ou aux mesures prises.
 */
export function ComptageInstruments({
  interventionId,
  boites,
}: {
  interventionId: string;
  boites: { boite_id: string; boite: { code: string; libelle: string } | null }[];
}) {
  const { t } = useTranslation();
  const { data: comptages } = useComptagesInstruments(interventionId);

  return (
    <Card style={styles.carte}>
      <Row style={styles.titre}>
        <MaterialCommunityIcons name="counter" size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface">
          {t('countTitle')}
        </Text>
      </Row>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('countIntro')}
      </Text>
      {boites.length === 0 ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('countNoTray')}
        </Text>
      ) : (
        boites.map((b) => (
          <BoiteAComptee
            key={b.boite_id}
            interventionId={interventionId}
            boiteId={b.boite_id}
            libelle={b.boite ? `${b.boite.code} — ${b.boite.libelle}` : b.boite_id}
            faits={(comptages ?? []).filter((c) => c.boite_id === b.boite_id)}
          />
        ))
      )}
    </Card>
  );
}

function BoiteAComptee({
  interventionId,
  boiteId,
  libelle,
  faits,
}: {
  interventionId: string;
  boiteId: string;
  libelle: string;
  faits: LigneComptee[];
}) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { data: composition } = useComposition(boiteId);
  const compter = useCompterBoite();
  const [moment, setMoment] = useState<MomentComptage>('initial');
  const [comptes, setComptes] = useState<Record<string, number>>({});
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  // The final count starts empty: a number already on screen gets confirmed instead
  // of counted. Each line is entered, or « attendu » tapped once it is complete.
  const vide = moment === 'final';
  const valeurDe = (l: { instrument_id: string; quantite_attendue: number }) =>
    comptes[l.instrument_id] ?? (vide ? undefined : l.quantite_attendue);
  const manque = vide && !!composition?.some((l) => comptes[l.instrument_id] === undefined);

  // Le dernier comptage de chaque moment : son heure et ses écarts.
  const resume = MOMENTS.map(([m, label]) => {
    const lignes = faits.filter((f) => f.moment === m);
    if (lignes.length === 0) return null;
    const dernier = lignes[0]!.compte_at;
    const ecarts = lignes.filter((l) => l.compte_at === dernier && l.compte !== l.attendu).length;
    return { label, dernier, ecarts };
  }).filter(Boolean) as { label: TranslationKey; dernier: string; ecarts: number }[];

  async function enregistrer() {
    if (!composition || manque) return;
    setRetour(null);
    try {
      const ecarts = await compter.mutateAsync({
        interventionId,
        boiteId,
        moment,
        lignes: composition.map((l) => ({ instrument_id: l.instrument_id, compte: comptes[l.instrument_id] ?? l.quantite_attendue })),
      });
      setComptes({});
      setRetour(
        Number(ecarts) === 0
          ? { ok: true, texte: t('countOk') }
          : { ok: false, texte: t(moment === 'final' ? 'countGapFinal' : 'countGap', { n: Number(ecarts) }) },
      );
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <View style={styles.boite}>
      <Text variant="labelLg" tone="onSurface">
        {libelle}
      </Text>
      {resume.map((r) => (
        <Text key={r.label} variant="labelSm" tone={r.ecarts ? 'error' : 'onSurfaceVariant'}>
          {t(r.label)} · {new Date(r.dernier).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })} ·{' '}
          {r.ecarts ? t('countGap', { n: r.ecarts }) : t('countOk')}
        </Text>
      ))}
      <Row style={[styles.moments, rowDirection]}>
        {MOMENTS.map(([m, label]) => (
          <Pressable
            key={m}
            accessibilityRole="radio"
            aria-checked={moment === m}
            onPress={() => {
              setMoment(m);
              setComptes({});
            }}
            style={[styles.moment, moment === m && styles.momentActif]}
          >
            <Text variant="labelLg" tone={moment === m ? 'onPrimary' : 'onSurface'}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </Row>
      {composition ? (
        composition.map((l, i) => {
          const valeur = valeurDe(l);
          const ecart = valeur !== undefined && valeur !== l.quantite_attendue;
          return (
            <Row key={l.instrument_id} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
              <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={2}>
                {l.instrument.libelle}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setComptes((p) => ({ ...p, [l.instrument_id]: l.quantite_attendue }))}
                style={styles.attendu}
              >
                <Text variant="monoData" tone="onSurfaceVariant">
                  {t('countExpected', { n: l.quantite_attendue })}
                </Text>
              </Pressable>
              <Pas icone="minus" onPress={() => setComptes((p) => ({ ...p, [l.instrument_id]: Math.max(0, (valeur ?? 0) - 1) }))} />
              {/* A gap is never colour alone: the number turns red and gets a glyph. */}
              {ecart ? <MaterialCommunityIcons name="alert-circle-outline" size={18} color={color.error} /> : null}
              <Text variant="monoData" tone={ecart ? 'error' : 'onSurface'} style={styles.nombre}>
                {valeur ?? '—'}
              </Text>
              <Pas icone="plus" onPress={() => setComptes((p) => ({ ...p, [l.instrument_id]: (valeur ?? 0) + 1 }))} />
            </Row>
          );
        })
      ) : (
        <SkeletonList rows={3} />
      )}
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
      {manque ? (
        <Text variant="labelSm" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('countEachLine')}
        </Text>
      ) : null}
      <Button label={t('countSave')} loading={compter.isPending} disabled={!composition || manque} onPress={() => void enregistrer()} />
    </View>
  );
}

function Pas({ icone, onPress }: { icone: 'minus' | 'plus'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={icone === 'plus' ? '+1' : '-1'} onPress={onPress} style={styles.pas}>
      <MaterialCommunityIcons name={icone} size={20} color={color.onSurface} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  carte: { gap: space.md },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  paragraphe: { maxWidth: 640 },
  boite: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.sm, paddingTop: space.md },
  moments: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  moment: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  momentActif: { backgroundColor: color.primary, borderColor: color.primary },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget + 4 },
  attendu: { justifyContent: 'center', minHeight: touchTarget, paddingHorizontal: space.xs },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  nombre: { minWidth: 28, textAlign: 'center' },
  pas: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.lg,
    height: touchTarget,
    justifyContent: 'center',
    width: touchTarget,
  },
});
