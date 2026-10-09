import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, space } from '@/theme/tokens';

import { matriceQr, svgQr } from '../services/qr';

/** Côté du QR à l'écran, en points ; à l'impression il fait 4 cm. */
const COTE = 200;

/**
 * L'étiquette d'une boîte : le QR que l'instrumentiste scanne en salle, avec
 * le code et le nom lisibles par un humain. Sans elle, une boîte composée dans
 * l'application n'avait aucun QR à scanner.
 */
export function EtiquetteQr({ secret, code, libelle }: { secret: string; code: string; libelle: string }) {
  const { t } = useTranslation();
  const { cote, cases } = useMemo(() => matriceQr(secret), [secret]);
  const module = COTE / cote;

  // Une fenêtre qui ne contient que l'étiquette : on imprime l'étiquette, pas l'écran.
  function imprimer() {
    const fenetre = window.open('', '_blank', 'width=420,height=520');
    if (!fenetre) return;
    const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    fenetre.document.write(
      `<!doctype html><meta charset="utf-8"><title>${echapper(code)}</title>` +
        '<style>body{font-family:monospace;text-align:center;margin:1cm}svg{width:4cm;height:4cm}' +
        'p{margin:2mm 0;font-size:11pt}</style>' +
        `${svgQr(secret, 400)}<p><b>${echapper(code)}</b></p><p>${echapper(libelle)}</p>` +
        '<script>window.onload=()=>{window.print();}</script>',
    );
    fenetre.document.close();
  }

  return (
    <Card style={styles.carte}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t('sterilLabel').toUpperCase()}
      </Text>
      <View
        accessible
        accessibilityLabel={t('sterilLabelQr', { code })}
        style={[styles.qr, { width: COTE + 8 * module, height: COTE + 8 * module, padding: 4 * module }]}
      >
        {Array.from({ length: cote }, (_, y) => (
          <View key={y} style={styles.ligne}>
            {Array.from({ length: cote }, (_, x) => (
              <View
                key={x}
                style={{ width: module, height: module, backgroundColor: cases[y * cote + x] ? color.qrDark : color.qrLight }}
              />
            ))}
          </View>
        ))}
      </View>
      <Text variant="monoData" tone="onSurface">
        {code}
      </Text>
      {Platform.OS === 'web' ? (
        <Button label={t('sterilLabelPrint')} variant="secondary" onPress={imprimer} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  carte: { alignItems: 'flex-start', gap: space.sm },
  // Blanc et noir purs : un lecteur de QR ne lit pas une teinte de la charte.
  qr: { backgroundColor: color.qrLight },
  ligne: { flexDirection: 'row' },
});
