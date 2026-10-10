import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Input, Row, Text } from '@/components/ui';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

import { useCreerPatient } from './documents';

/** jj/mm/aaaa, comme on l'écrit en Tunisie ; rend la date ISO, null si vide, undefined si illisible. */
export function lireDate(texte: string): string | null | undefined {
  const t = texte.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  const [, j, mo, a] = m.map(Number) as [number, number, number, number];
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return undefined;
  return d.toISOString().slice(0, 10);
}

/**
 * Carnet : « un bouton pour ajouter les patients ». Replié par défaut : le
 * programme se compose le plus souvent avec des patients déjà connus.
 */
export function NouveauPatient({ onCree }: { onCree: (id: string) => void }) {
  const { t } = useTranslation();
  const creer = useCreerPatient();
  const [ouvert, setOuvert] = useState(false);
  const [mrn, setMrn] = useState('');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [naissance, setNaissance] = useState('');
  const [sexe, setSexe] = useState<'M' | 'F' | null>(null);
  const [allergies, setAllergies] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  if (!ouvert) {
    return <Lien label={t('patNew')} icon="person-add" onPress={() => setOuvert(true)} />;
  }

  const date = lireDate(naissance);

  async function valider() {
    setErreur(null);
    try {
      const p = await creer.mutateAsync({
        mrn: mrn.trim(),
        nom: nom.trim(),
        prenom: prenom.trim(),
        dateNaissance: date ?? null,
        sexe,
        allergies: allergies.split(',').map((a) => a.trim()).filter(Boolean),
      });
      onCree(p.id);
      setOuvert(false);
      setMrn('');
      setNom('');
      setPrenom('');
      setNaissance('');
      setSexe(null);
      setAllergies('');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  return (
    <View style={styles.bloc}>
      <Text variant="titleMd" tone="onSurface">
        {t('patNew')}
      </Text>
      <Input label={`${t('patMrn')} *`} icon="badge" mono value={mrn} onChangeText={setMrn} autoCapitalize="characters" />
      <Row style={styles.ligne}>
        <Input label={`${t('patNom')} *`} value={nom} onChangeText={setNom} autoCapitalize="characters" containerStyle={styles.champ} />
        <Input label={`${t('patPrenom')} *`} value={prenom} onChangeText={setPrenom} containerStyle={styles.champ} />
      </Row>
      <Input
        label={t('patNaissance')}
        placeholder="jj/mm/aaaa"
        mono
        keyboardType="numbers-and-punctuation"
        value={naissance}
        onChangeText={setNaissance}
        error={date === undefined ? t('patDateInvalid') : null}
      />
      <Row style={styles.ligne}>
        {(['F', 'M'] as const).map((s) => (
          <Button
            key={s}
            label={t(s === 'F' ? 'patFemme' : 'patHomme')}
            variant={sexe === s ? 'primary' : 'secondary'}
            onPress={() => setSexe(sexe === s ? null : s)}
          />
        ))}
      </Row>
      <Input
        label={t('patAllergies')}
        placeholder={t('patAllergiesHint')}
        icon="warning-amber"
        value={allergies}
        onChangeText={setAllergies}
      />
      {erreur ? (
        <Text variant="bodyMd" tone="error" accessibilityLiveRegion="polite">
          {erreur}
        </Text>
      ) : null}
      <Row style={styles.ligne}>
        <Button
          label={t('patCreate')}
          loading={creer.isPending}
          disabled={!mrn.trim() || !nom.trim() || !prenom.trim() || date === undefined}
          onPress={() => void valider()}
        />
        <Lien label={t('actionCancel')} icon="close" onPress={() => setOuvert(false)} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: space.sm, maxWidth: 640 },
  ligne: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  champ: { flexBasis: 220, flexGrow: 1 },
});
