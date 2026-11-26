import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Input, Row, Text, useRowDirection } from '@/components/ui';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';

import { useSignalerNonConformite } from '../qualite';

const CATEGORIES: [string, TranslationKey][] = [
  ['materiel', 'ncMateriel'], ['sterilite', 'ncSterilite'], ['comptage', 'ncComptage'], ['autre', 'ncAutre'],
];
const GRAVITES: ['info' | 'warning' | 'critical', TranslationKey][] = [
  ['info', 'ncInfo'], ['warning', 'ncWarning'], ['critical', 'ncCritique'],
];

/**
 * A problem seen on a tray outside a case (a damaged instrument while composing it,
 * a torn wrap) is reported here, then followed in Non-conformités. During a case the
 * per-op « anomalie » does the same; a critical report alerts the surveillante.
 */
export function SignalerNonConformite({ boiteId }: { boiteId: string }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const signaler = useSignalerNonConformite();
  const [categorie, setCategorie] = useState('materiel');
  const [gravite, setGravite] = useState<'info' | 'warning' | 'critical'>('warning');
  const [description, setDescription] = useState('');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  async function envoyer() {
    setRetour(null);
    try {
      await signaler.mutateAsync({ boiteId, categorie, gravite, description: description.trim() });
      setDescription('');
      setRetour({ ok: true, texte: t('ncReported') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  const puce = (actif: boolean) => [styles.puce, actif && styles.puceActive];

  return (
    <Card style={styles.carte}>
      <Row style={[styles.titre, rowDirection]}>
        <MaterialCommunityIcons name="alert-octagon-outline" size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface">{t('ncReportTitle')}</Text>
      </Row>
      <Row role="radiogroup" style={[styles.puces, rowDirection]}>
        {CATEGORIES.map(([c, label]) => (
          <Pressable key={c} accessibilityRole="radio" aria-checked={categorie === c} onPress={() => setCategorie(c)} style={puce(categorie === c)}>
            <Text variant="labelSm" tone={categorie === c ? 'onPrimary' : 'onSurface'}>{t(label)}</Text>
          </Pressable>
        ))}
      </Row>
      <Row role="radiogroup" style={[styles.puces, rowDirection]}>
        {GRAVITES.map(([g, label]) => (
          <Pressable key={g} accessibilityRole="radio" aria-checked={gravite === g} onPress={() => setGravite(g)} style={puce(gravite === g)}>
            <Text variant="labelSm" tone={gravite === g ? 'onPrimary' : 'onSurface'}>{t(label)}</Text>
          </Pressable>
        ))}
      </Row>
      <Input
        label={t('anomalieDescription')}
        placeholder={t('anomaliePlaceholder')}
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <View>
        <Button
          label={t('ncReportButton')}
          variant={gravite === 'critical' ? 'danger' : 'secondary'}
          loading={signaler.isPending}
          disabled={!description.trim()}
          onPress={() => void envoyer()}
        />
      </View>
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'} role={retour.ok ? 'status' : 'alert'}>
          {retour.texte}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  carte: { gap: space.sm },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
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
});
