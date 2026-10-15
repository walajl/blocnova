import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Row, StatusChip, Text } from '@/components/ui';
import { Lien } from '@/features/sterilisation/components/Lien';
import { useTranslation, type TranslationKey } from '@/i18n';
import { space } from '@/theme/tokens';

import { useMarquerAbsence, type Absence, type MotifAbsence } from './absences';

export const MOTIFS: { cle: MotifAbsence; label: TranslationKey }[] = [
  { cle: 'maladie', label: 'absMaladie' },
  { cle: 'conge', label: 'absConge' },
  { cle: 'formation', label: 'absFormation' },
  { cle: 'autre', label: 'absAutre' },
];

/** L'état d'une personne pour le jour choisi, et les gestes de la surveillante. */
export function AbsenceLigne({
  profileId,
  jour,
  absence,
  peutMarquer,
}: {
  profileId: string;
  jour: string;
  absence: Absence | undefined;
  peutMarquer: boolean;
}) {
  const { t } = useTranslation();
  const marquer = useMarquerAbsence(jour);
  const [choix, setChoix] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function poser(motif: MotifAbsence | null) {
    setErreur(null);
    try {
      await marquer.mutateAsync({ profileId, motif });
      setChoix(false);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  const libelle = absence ? t(MOTIFS.find((m) => m.cle === absence.motif)?.label ?? 'absAutre') : null;

  return (
    <View style={styles.bloc}>
      <Row style={styles.ligne}>
        {absence ? (
          <StatusChip tone="warning" glyph="!" label={`${t('absAbsent')} · ${libelle}`} />
        ) : (
          <StatusChip tone="success" glyph="✓" label={t('absPresent')} />
        )}
        {peutMarquer && !choix ? (
          absence ? (
            <Lien label={t('absCancel')} icon="undo" loading={marquer.isPending} onPress={() => void poser(null)} />
          ) : (
            <Lien label={t('absMark')} icon="event-busy" onPress={() => setChoix(true)} />
          )
        ) : null}
      </Row>
      {choix ? (
        <Row style={styles.ligne}>
          {MOTIFS.map((m) => (
            <Button
              key={m.cle}
              label={t(m.label)}
              variant="secondary"
              loading={marquer.isPending && marquer.variables?.motif === m.cle}
              onPress={() => void poser(m.cle)}
            />
          ))}
          <Lien label={t('actionCancel')} icon="close" onPress={() => setChoix(false)} />
        </Row>
      ) : null}
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', gap: space.sm, maxWidth: '100%' },
});
