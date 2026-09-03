import { MaterialIcons } from '@expo/vector-icons';
import { useState, forwardRef } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { useTranslation } from '@/i18n';
import { color, radius, space, touchTarget, type as typeRamp } from '@/theme/tokens';

import { Text } from './Text';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Validation message. Its presence puts the field into the error state. */
  error?: string | null;
  /** Leading glyph from the MaterialIcons set, e.g. "badge" or "lock". */
  icon?: keyof typeof MaterialIcons.glyphMap;
  /** Renders values in the monospace ramp. Use for MRNs, counts and timings. */
  mono?: boolean;
  containerStyle?: ViewStyle;
}

/**
 * Labelled text field.
 *
 * The error state deliberately carries three independent signals: a crimson border,
 * an icon, and a message. Colour alone is not sufficient — around one man in twelve
 * has a colour vision deficiency, and a surgical team cannot be assumed otherwise.
 * The icon is what makes the state legible to them.
 *
 * Focus is shown by thickening the existing border rather than adding an outline, so
 * nothing around the field shifts position as the user moves between inputs.
 */
export const Input = forwardRef<TextInput, InputProps>(function Input(
  { label, error = null, icon, mono = false, containerStyle, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const { isRTL } = useTranslation();
  const invalid = !!error;

  return (
    <View style={[styles.container, containerStyle]}>
      <Text variant="labelSm" tone="onSurface">
        {label}
      </Text>

      <View
        style={[
          styles.field,
          isRTL && styles.rowRTL,
          focused && styles.fieldFocused,
          invalid && styles.fieldInvalid,
        ]}
      >
        {icon ? (
          <MaterialIcons
            name={icon}
            size={20}
            color={invalid ? color.error : color.onSurfaceVariant}
          />
        ) : null}

        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityState={{ disabled: rest.editable === false }}
          placeholderTextColor={color.outline}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            mono ? typeRamp.monoData : typeRamp.bodyMd,
            { color: color.onSurface, textAlign: isRTL ? 'right' : 'left' },
          ]}
          {...rest}
        />
      </View>

      {invalid ? (
        <View style={[styles.errorRow, isRTL && styles.rowRTL]}>
          <MaterialIcons name="error-outline" size={16} color={color.error} />
          <Text variant="labelSm" tone="error" style={styles.errorText}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: space.xs,
  },
  field: {
    alignItems: 'center',
    backgroundColor: color.surface,
    borderColor: color.outlineVariant,
    borderRadius: radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.sm,
  },
  rowRTL: { flexDirection: 'row-reverse' },
  fieldFocused: {
    borderColor: color.primary,
    borderWidth: 2,
  },
  fieldInvalid: {
    borderColor: color.error,
    borderWidth: 2,
  },
  input: {
    flex: 1,
    paddingVertical: space.sm,
  },
  errorRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.xs,
  },
  errorText: {
    flex: 1,
  },
});
