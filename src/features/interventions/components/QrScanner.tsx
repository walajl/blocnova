import { MaterialIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Input, Text } from '@/components/ui';
import { preparerLecteurQr } from '@/features/interventions/services/lecteurQr';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

export interface QrScannerProps {
  onScan: (payload: string) => void;
  busy?: boolean;
  /** Wording for what is being scanned; defaults to a tray label. */
  labels?: { manual: string; hint: string; camera: string };
}

preparerLecteurQr();

/**
 * Tray QR scanner.
 *
 * The camera reads the label, in the installed app and in the browser alike.
 * The web app used to offer only a typed field, and the QR holds 32 random
 * bytes: on a phone opened in the browser, scanning a tray simply did not
 * work (carnet: « scann plateau ma yemchich »). The typed field stays below
 * the camera in the browser, for a PC without one. It is not a security hole:
 * it takes the QR payload itself, not the tray code, so possessing it still
 * means a real label was read.
 *
 * The browser needs a secure origin for the camera: HTTPS, as on Vercel, and
 * on the hospital server too.
 */
export function QrScanner({ onScan, busy = false, labels }: QrScannerProps) {
  const { t } = useTranslation();
  const l = labels ?? {
    manual: t('preopScanManual'),
    hint: t('preopScanManualHint'),
    camera: t('preopScanHint'),
  };

  if (Platform.OS === 'web') {
    return (
      <View style={styles.web}>
        <CameraScanner onScan={onScan} busy={busy} hint={l.camera} />
        <ManualEntry onScan={onScan} busy={busy} label={l.manual} hint={l.hint} />
      </View>
    );
  }
  return <CameraScanner onScan={onScan} busy={busy} hint={l.camera} />;
}

function CameraScanner({
  onScan,
  busy,
  hint,
}: {
  onScan: (payload: string) => void;
  busy: boolean;
  hint: string;
}) {
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();

  // onBarcodeScanned fires continuously while a code is in frame. Without a
  // lock a single tray would be submitted dozens of times a second.
  const locked = useRef(false);

  if (!permission) {
    return null;
  }

  if (!permission.granted) {
    return (
      <Card style={styles.permission}>
        <MaterialIcons name="photo-camera" size={32} color={color.onSurfaceVariant} />
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.centered}>
          {t('preopCameraPermission')}
        </Text>
        <Button label={t('actionConfirm')} onPress={() => void requestPermission()} />
      </Card>
    );
  }

  return (
    <View style={styles.cameraFrame}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        // DataMatrix too: it is what laser-etched instrument markings use.
        barcodeScannerSettings={{ barcodeTypes: ['qr', 'datamatrix'] }}
        onBarcodeScanned={({ data }) => {
          if (locked.current || busy) return;
          locked.current = true;
          onScan(data);
          // Long enough that the operator sees the result before the next read.
          setTimeout(() => {
            locked.current = false;
          }, 2500);
        }}
      />
      {/* Corner marks rather than a full overlay: staff need to see the tray
          label itself, not a dimmed rectangle over it. */}
      <View style={[styles.corner, styles.cornerTL]} />
      <View style={[styles.corner, styles.cornerTR]} />
      <View style={[styles.corner, styles.cornerBL]} />
      <View style={[styles.corner, styles.cornerBR]} />
      <View style={styles.cameraHint}>
        <Text variant="labelSm" style={styles.cameraHintText}>
          {hint.toUpperCase()}
        </Text>
      </View>
    </View>
  );
}

function ManualEntry({
  onScan,
  busy,
  label,
  hint,
}: {
  onScan: (payload: string) => void;
  busy: boolean;
  label: string;
  hint: string;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');

  return (
    <Card style={styles.manual}>
      <Input
        label={label}
        placeholder={hint}
        icon="qr-code-2"
        mono
        value={value}
        onChangeText={setValue}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        // A USB 2D reader types the label and presses Enter: one gesture on a PC,
        // and the only scan a browser allows on the hospital's plain-http network
        // (the webcam needs https there).
        // Stay focused and start empty: trays and instruments are scanned one after
        // another, and the next reading must not be appended to the last one.
        onSubmitEditing={() => {
          if (value.trim() && !busy) onScan(value.trim());
          setValue('');
        }}
        blurOnSubmit={false}
        returnKeyType="go"
      />
      <Button
        label={t('preopScanValidate')}
        block
        loading={busy}
        disabled={value.trim().length === 0}
        onPress={() => onScan(value.trim())}
      />
    </Card>
  );
}

const CORNER = 28;

const styles = StyleSheet.create({
  web: { gap: space.md },
  permission: { alignItems: 'center', gap: space.md, padding: space.lg },
  centered: { textAlign: 'center' },
  manual: { gap: space.md },
  cameraFrame: {
    aspectRatio: 4 / 3,
    backgroundColor: color.inverseSurface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    width: '100%',
  },
  corner: {
    borderColor: color.primaryFixed,
    height: CORNER,
    position: 'absolute',
    width: CORNER,
  },
  cornerTL: { borderLeftWidth: 3, borderTopWidth: 3, left: 24, top: 24 },
  cornerTR: { borderRightWidth: 3, borderTopWidth: 3, right: 24, top: 24 },
  cornerBL: { borderBottomWidth: 3, borderLeftWidth: 3, bottom: 24, left: 24 },
  cornerBR: { borderBottomWidth: 3, borderRightWidth: 3, bottom: 24, right: 24 },
  cameraHint: {
    alignSelf: 'center',
    backgroundColor: color.surfaceContainerLowest,
    borderRadius: radius.base,
    bottom: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    position: 'absolute',
  },
  cameraHintText: { color: color.onSurface },
});
