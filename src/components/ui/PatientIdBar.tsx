import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet } from 'react-native';

import { Row } from './Layout';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

import { Text } from './Text';

export interface PatientIdBarProps {
  nom: string;
  prenom: string;
  /** Medical record number. Always rendered monospaced. */
  mrn: string;
  allergies?: string[];
}

/**
 * Patient identity banner, pinned above every step of the surgical workflow.
 *
 * Wrong-patient and wrong-site errors are among the most serious never-events in
 * surgery, so identity stays on screen rather than living one navigation step away.
 *
 * The MRN uses the monospace ramp because proportional digits make transpositions
 * easy to miss, and allergies are rendered in crimson with an icon because that is
 * the field most likely to be scanned in a hurry.
 */
export function PatientIdBar({ nom, prenom, mrn, allergies = [] }: PatientIdBarProps) {
  const { t } = useTranslation();
  const hasAllergies = allergies.length > 0;

  return (
    <Row style={styles.bar}>
      <Row style={styles.identity}>
        {/* An identity, not a section title: kept out of the heading list. */}
        <Text variant="titleMd" tone="inverseOnSurface" numberOfLines={1} role="none">
          {nom.toUpperCase()} {prenom}
        </Text>
        <Text variant="monoData" tone="inverseOnSurface" style={styles.mrn}>
          {mrn}
        </Text>
      </Row>

      <Row style={styles.allergies}>
        <MaterialIcons
          name={hasAllergies ? 'warning' : 'check-circle'}
          size={16}
          color={hasAllergies ? color.tertiaryFixedDim : color.primaryFixedDim}
        />
        <Text
          variant="labelSm"
          numberOfLines={2}
          style={[styles.shrink, { color: hasAllergies ? color.tertiaryFixedDim : color.primaryFixedDim }]}
        >
          {(hasAllergies ? allergies.join(' · ') : t('patientNoAllergy')).toUpperCase()}
        </Text>
      </Row>
    </Row>
  );
}

const styles = StyleSheet.create({
  // Wraps rather than overflows: on a phone the allergy line used to run off
  // the screen edge — the one field that must never be cut off.
  bar: {
    alignItems: 'center',
    flexWrap: 'wrap',
    backgroundColor: color.inverseSurface,
    borderRadius: radius.base,
    gap: space.xs,
    padding: space.md,
  },
  identity: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  mrn: {
    opacity: 0.85,
  },
  allergies: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space.xs,
  },
  shrink: { flexShrink: 1 },
});
