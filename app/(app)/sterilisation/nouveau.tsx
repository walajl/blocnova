import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  Input,
  Row,
  Screen,
  SkeletonList,
  Text,
  useRowDirection,
} from '@/components/ui';
import { QrScanner } from '@/features/interventions/components/QrScanner';
import { ReconnaissanceCard } from '@/features/sterilisation/components/ReconnaissanceCard';
import { useCreerBoite, useInstruments } from '@/features/sterilisation/hooks/useSterilisation';
import { chercherInstruments } from '@/features/sterilisation/services/catalogue';
import { useTranslation } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

export default function NouvelleBoiteScreen() {
  const rowDirection = useRowDirection();
  const { t } = useTranslation();
  const router = useRouter();
  const { data: instruments, isPending } = useInstruments();
  const creer = useCreerBoite();

  const [code, setCode] = useState('');
  const [libelle, setLibelle] = useState('');
  const [type, setType] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<{ ok: boolean; texte: string } | null>(null);
  const [recognising, setRecognising] = useState(false);
  const [recherche, setRecherche] = useState('');

  const chosen = Object.entries(quantities).filter(([, q]) => q > 0);

  // Une centaine d'instruments : on cherche. Ceux déjà dans la boîte restent en
  // tête et toujours visibles, pour qu'une recherche ne cache jamais un compte.
  const visibles = useMemo(() => {
    const trouves = new Set(chercherInstruments(instruments ?? [], recherche));
    const rang = (id: string) => ((quantities[id] ?? 0) > 0 ? 0 : 1);
    return (instruments ?? [])
      .filter((i) => trouves.has(i) || rang(i.id) === 0)
      .sort((a, b) => rang(a.id) - rang(b.id));
  }, [instruments, recherche, quantities]);

  /**
   * One scan, one instrument, matched on its code — exactly or not at all.
   *
   * Each instrument carries its code (laser-etched DataMatrix or a label), so a
   * scan identifies it with certainty. A camera "AI" that guessed instruments
   * from a photo was tried and withdrawn: it never looked at the image, and it
   * wrote invented instruments into the composition of a sterile tray.
   *
   * Visual recognition came back in 1.2.0 on different terms (see
   * `ReconnaissanceCard`): a real model that does look at the photo, an
   * accuracy measured on the hospital's own photos and shown on screen, and
   * nothing added to the tray until the agent confirms. The scan stays the
   * certain path; the photo is the convenient one.
   */
  function onScan(payload: string) {
    const lu = payload.trim().toUpperCase();
    const ins = (instruments ?? []).find((i) => i.code.toUpperCase() === lu);
    if (!ins) {
      setScanned({ ok: false, texte: t('sterilScanUnknown', { code: payload.trim() }) });
      return;
    }
    const n = (quantities[ins.id] ?? 0) + 1;
    setQuantities((p) => ({ ...p, [ins.id]: (p[ins.id] ?? 0) + 1 }));
    setScanned({ ok: true, texte: t('sterilScanAdded', { instrument: ins.libelle, n }) });
  }

  async function submit() {
    setError(null);
    try {
      await creer.mutateAsync({
        code: code.trim(),
        libelle: libelle.trim(),
        type: type.trim() || null,
        instruments: chosen.map(([instrument_id, quantite_attendue]) => ({
          instrument_id,
          quantite_attendue,
        })),
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, rowDirection]}>
        <MaterialIcons name="arrow-back" size={20} color={color.onSurfaceVariant} />
        <Text variant="labelSm" tone="onSurfaceVariant">
          {t('actionBack').toUpperCase()}
        </Text>
      </Pressable>

      <Text variant="headlineMd" tone="onSurface">
        {t('sterilNewTray')}
      </Text>

      <Card style={styles.section}>
        <Input
          label={t('sterilTrayCode')}
          placeholder="TRAY-1101-ORT"
          icon="qr-code-2"
          mono
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Input
          label={t('sterilTrayLabel')}
          placeholder="Plateau orthopédie #401"
          icon="inventory-2"
          value={libelle}
          onChangeText={setLibelle}
        />
        <Input
          label={t('sterilTrayType')}
          placeholder="ORT"
          icon="category"
          mono
          value={type}
          onChangeText={setType}
          autoCapitalize="characters"
        />
        {/* The QR payload is not entered here. It is generated by the server so
            a label cannot be forged or duplicated by anyone using the app. */}
      </Card>

      <Row style={styles.instrumentsHead}>
        <Text variant="titleMd" tone="onSurface">
          {t('sterilInstruments')}
        </Text>
        <Row style={styles.instrumentsActions}>
          <Button
            label={t(scanning ? 'sterilScanStop' : 'sterilScanInstruments')}
            variant="secondary"
            onPress={() => {
              setScanned(null);
              setRecognising(false);
              setScanning((s) => !s);
            }}
          />
          <Button
            label={t(recognising ? 'iaRecogniseStop' : 'iaRecognise')}
            variant="secondary"
            onPress={() => {
              setScanning(false);
              setRecognising((r) => !r);
            }}
          />
        </Row>
      </Row>

      {recognising ? (
        <ReconnaissanceCard
          instruments={instruments ?? []}
          quantites={quantities}
          onConfirmer={(ins) => setQuantities((p) => ({ ...p, [ins.id]: (p[ins.id] ?? 0) + 1 }))}
        />
      ) : null}

      {/* The scanner sits above the list rather than replacing the form: the
          counts it changes stay in view while scanning. */}
      {scanning ? (
        <Card style={styles.section}>
          <QrScanner
            onScan={onScan}
            labels={{
              manual: t('sterilScanManual'),
              hint: 'INS-PIN-KOC',
              camera: t('sterilScanCamera'),
            }}
          />
          {scanned ? (
            <Text variant="bodyMd" tone={scanned.ok ? 'primary' : 'error'}>{scanned.texte}</Text>
          ) : null}
        </Card>
      ) : null}

      <Input
        label={t('sterilSearch')}
        placeholder={t('sterilSearchHint')}
        icon="search"
        value={recherche}
        onChangeText={setRecherche}
        autoCorrect={false}
      />
      {instruments && recherche.trim() ? (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {visibles.length === 0
            ? t('sterilSearchNone', { q: recherche.trim() })
            : t('sterilSearchCount', { n: visibles.length, total: instruments.length })}
        </Text>
      ) : null}

      {isPending ? (
        <SkeletonList rows={4} />
      ) : (
        <Grid minColumnWidth={320}>
        {visibles.map((ins) => {
          const qty = quantities[ins.id] ?? 0;
          return (
            <Card key={ins.id} style={[styles.row, rowDirection]}>
              <View style={styles.rowText}>
                <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                  {ins.libelle}
                </Text>
                <Text variant="monoData" tone="onSurfaceVariant">
                  {ins.code}
                </Text>
              </View>
              <Row style={styles.stepper}>
                <Step
                  icon="remove"
                  onPress={() =>
                    setQuantities((p) => ({ ...p, [ins.id]: Math.max(0, (p[ins.id] ?? 0) - 1) }))
                  }
                />
                <Text
                  variant="monoData"
                  tone={qty > 0 ? 'onSurface' : 'onSurfaceVariant'}
                  style={styles.count}
                >
                  {qty}
                </Text>
                <Step
                  icon="add"
                  onPress={() => setQuantities((p) => ({ ...p, [ins.id]: (p[ins.id] ?? 0) + 1 }))}
                />
              </Row>
            </Card>
          );
        })}
        </Grid>
      )}

      {error ? (
        <Text variant="bodyMd" tone="error">
          {error}
        </Text>
      ) : null}

      <Button
        label={t('actionValidate')}
        block
        loading={creer.isPending}
        disabled={!code.trim() || !libelle.trim() || chosen.length === 0}
        onPress={() => void submit()}
      />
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

const styles = StyleSheet.create({
  instrumentsHead: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    justifyContent: 'space-between',
  },
  // `flexShrink` et `maxWidth` : sans eux cette rangée garde la largeur de ses
  // deux boutons côte à côte (592 px), ne passe jamais à la ligne, et le second
  // bouton sort de l'écran d'un téléphone.
  instrumentsActions: { flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', gap: space.sm, maxWidth: '100%' },
  back: { alignItems: 'center', flexDirection: 'row', gap: space.xs, paddingVertical: space.xs },
  section: { gap: space.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm, height: '100%' },
  rowText: { flex: 1, gap: 2 },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  stepButton: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.base,
    height: touchTarget,
    justifyContent: 'center',
    width: touchTarget,
  },
  count: { minWidth: 28, textAlign: 'center' },
});
