import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { DessinCatalogue } from '@/features/sterilisation/components/DessinCatalogue';
import { useBoites, useComposition, useInstruments, useInstrumentsAvecDessin } from '@/features/sterilisation/hooks/useSterilisation';
import { plier } from '@/features/sterilisation/services/catalogue';
import type { Instrument } from '@/features/sterilisation/types';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

type Onglet = 'photos' | 'quiz' | 'boites' | 'etapes';
const ONGLETS: [Onglet, TranslationKey][] = [
  ['photos', 'trainPhotos'],
  ['quiz', 'trainQuiz'],
  ['boites', 'trainTrays'],
  ['etapes', 'trainSteps'],
];
const ETAPES: [TranslationKey, TranslationKey][] = [
  ['trainStepReturn', 'trainStepReturnText'],
  ['trainStepPredesinf', 'trainStepPredesinfText'],
  ['trainStepWash', 'trainStepWashText'],
  ['trainStepCheck', 'trainStepCheckText'],
  ['trainStepPack', 'trainStepPackText'],
  ['trainStepSterilise', 'trainStepSteriliseText'],
];

/**
 * Le mode formation (Fiche § 8) : apprendre les instruments sur les dessins du
 * catalogue, s'entraîner à les reconnaître, lire la composition d'une boîte et
 * les étapes du retraitement. Rien n'y est enregistré, rien n'y vaut validation.
 */
export default function FormationScreen() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const [onglet, setOnglet] = useState<Onglet>('photos');
  const { data: instruments } = useInstruments();
  const { data: avecDessin } = useInstrumentsAvecDessin();
  const illustres = useMemo(
    () => (instruments ?? []).filter((i) => avecDessin?.has(i.id)),
    [instruments, avecDessin],
  );

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navFormation')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('trainIntro')}
        </Text>
      </View>
      <Card accent="warning">
        <Text variant="bodyMd" tone="onSurface">
          {t('trainDisclaimer')}
        </Text>
      </Card>
      <Row style={[styles.puces, rowDirection]}>
        {ONGLETS.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: onglet === k }} onPress={() => setOnglet(k)} style={[styles.puce, onglet === k && styles.puceActive]}>
            <Text variant="labelSm" tone={onglet === k ? 'onPrimary' : 'onSurface'}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </Row>
      {!instruments || !avecDessin ? (
        <SkeletonList rows={5} />
      ) : onglet === 'photos' ? (
        <Phototheque instruments={illustres} />
      ) : onglet === 'quiz' ? (
        <Quiz instruments={illustres} />
      ) : onglet === 'boites' ? (
        <FichesBoites />
      ) : (
        <Etapes />
      )}
    </Screen>
  );
}

function Phototheque({ instruments }: { instruments: Instrument[] }) {
  const { t } = useTranslation();
  const [cherche, setCherche] = useState('');
  const [page, setPage] = useState(1);
  const liste = useMemo(() => {
    const terme = plier(cherche.trim());
    return terme ? instruments.filter((i) => plier(`${i.libelle} ${i.categorie ?? ''}`).includes(terme)) : instruments;
  }, [instruments, cherche]);

  return (
    <Card style={styles.gap}>
      <TextInput
        value={cherche}
        onChangeText={(v) => {
          setCherche(v);
          setPage(1);
        }}
        placeholder={t('trainSearch')}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('trainSearch')}
        style={styles.saisie}
      />
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('trainCount', { n: liste.length })}
      </Text>
      <View style={styles.grille}>
        {liste.slice(0, page * 24).map((i) => (
          <View key={i.id} style={styles.vignette}>
            <DessinCatalogue instrumentId={i.id} libelle={i.libelle} taille={128} />
            <Text variant="labelSm" tone="onSurface" numberOfLines={3}>
              {i.libelle}
            </Text>
            {i.categorie ? (
              <Text variant="labelSm" tone="onSurfaceVariant" numberOfLines={1}>
                {i.categorie}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {liste.length > page * 24 ? <Button label={t('trainMore')} variant="secondary" onPress={() => setPage((p) => p + 1)} /> : null}
    </Card>
  );
}

function tirer<T>(liste: T[], n: number): T[] {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copie[i], copie[j]] = [copie[j]!, copie[i]!];
  }
  return copie.slice(0, n);
}

/** Un dessin, quatre noms : le score reste sur l'écran et disparaît avec lui. */
function Quiz({ instruments }: { instruments: Instrument[] }) {
  const { t } = useTranslation();
  const [tour, setTour] = useState(0);
  const [reponse, setReponse] = useState<string | null>(null);
  const [score, setScore] = useState({ justes: 0, total: 0 });
  // Un nouveau tirage à chaque tour ; `tour` en est la seule dépendance voulue.
  const question = useMemo(() => {
    if (instruments.length < 4) return null;
    const choix = tirer(instruments, 4);
    return { bonne: choix[0]!, choix: tirer(choix, 4) };
  }, [tour, instruments.length]);
  if (!question) return <Text tone="onSurfaceVariant">{t('trainQuizEmpty')}</Text>;

  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('trainQuizAsk')}
      </Text>
      <View style={styles.centre}>
        <DessinCatalogue instrumentId={question.bonne.id} libelle="?" taille={220} />
      </View>
      {question.choix.map((c) => {
        const juste = reponse !== null && c.id === question.bonne.id;
        const faux = reponse === c.id && c.id !== question.bonne.id;
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            disabled={reponse !== null}
            onPress={() => {
              setReponse(c.id);
              setScore((s) => ({ justes: s.justes + (c.id === question.bonne.id ? 1 : 0), total: s.total + 1 }));
            }}
            style={[styles.choix, juste && styles.choixJuste, faux && styles.choixFaux]}
          >
            <Text variant="bodyMd" tone="onSurface">
              {juste ? '✓ ' : faux ? '✗ ' : ''}
              {c.libelle}
            </Text>
          </Pressable>
        );
      })}
      <Text variant="monoData" tone="onSurfaceVariant">
        {t('trainScore', { justes: score.justes, total: score.total })}
      </Text>
      {reponse !== null ? (
        <Button
          label={t('trainNext')}
          onPress={() => {
            setReponse(null);
            setTour((n) => n + 1);
          }}
        />
      ) : null}
    </Card>
  );
}

/** La composition de référence de chaque boîte, avec le dessin de chaque instrument. */
function FichesBoites() {
  const { t } = useTranslation();
  const { data: boites, isPending } = useBoites();
  const [choisie, setChoisie] = useState<string | null>(null);
  const { data: composition } = useComposition(choisie ?? undefined);
  const rowDirection = useRowDirection();
  // Une boîte par libellé : les exemplaires d'une même boîte ont la même composition.
  const modeles = useMemo(() => {
    const vus = new Map<string, { id: string; libelle: string; type: string | null }>();
    for (const b of boites ?? []) if (b.type !== 'sachet' && !vus.has(b.libelle)) vus.set(b.libelle, b);
    return [...vus.values()];
  }, [boites]);

  if (isPending) return <SkeletonList rows={4} />;
  return (
    <Card style={styles.gap}>
      <Row style={[styles.puces, rowDirection]}>
        {modeles.map((b) => (
          <Pressable key={b.id} accessibilityRole="radio" accessibilityState={{ selected: choisie === b.id }} onPress={() => setChoisie(b.id)} style={[styles.puce, choisie === b.id && styles.puceActive]}>
            <Text variant="labelSm" tone={choisie === b.id ? 'onPrimary' : 'onSurface'}>
              {b.libelle}
            </Text>
          </Pressable>
        ))}
      </Row>
      {!choisie ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('trainTrayPick')}
        </Text>
      ) : !composition ? (
        <SkeletonList rows={4} />
      ) : (
        composition.map((l, i) => (
          <Row key={l.instrument_id} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
            <DessinCatalogue instrumentId={l.instrument_id} libelle={l.instrument.libelle} taille={64} />
            <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
              {l.instrument.libelle}
            </Text>
            <Text variant="monoData" tone="onSurface">
              × {l.quantite_attendue}
            </Text>
          </Row>
        ))
      )}
    </Card>
  );
}

function Etapes() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  return (
    <Card style={styles.gap}>
      {ETAPES.map(([titre, texte], i) => (
        <Row key={titre} style={[styles.etape, rowDirection, i > 0 && styles.filet]}>
          <Text variant="figure" tone="primary" style={styles.numero}>
            {i + 1}
          </Text>
          <View style={styles.flex}>
            <Text variant="labelLg" tone="onSurface">
              {t(titre)}
            </Text>
            <Text variant="bodyMd" tone="onSurface" style={styles.paragraphe}>
              {t(texte)}
            </Text>
          </View>
        </Row>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  gap: { gap: space.sm },
  centre: { alignItems: 'center' },
  puces: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  puce: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  puceActive: { backgroundColor: color.primary, borderColor: color.primary },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  vignette: { gap: 4, width: 136 },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixJuste: { borderColor: color.primary, borderWidth: 2 },
  choixFaux: { borderColor: color.error, borderWidth: 2 },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
  etape: { alignItems: 'flex-start', flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  numero: { minWidth: 32 },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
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
