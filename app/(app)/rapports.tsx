import { Platform, StyleSheet, View } from 'react-native';

import { Button, Screen, SkeletonList, Text } from '@/components/ui';
import { codeCycle, TableauCycles } from '@/features/dashboard/components/DashboardAgent';
import { Section } from '@/features/dashboard/components/Elements';
import { useCycles } from '@/features/sterilisation/hooks/useSterilisation';
import type { CycleAutoclave } from '@/features/sterilisation/types';
import { useTranslation } from '@/i18n';
import { space } from '@/theme/tokens';

/**
 * Le registre des cycles, prêt à imprimer pour le classeur du service : chaque
 * cycle, son autoclave, ses heures, ses deux indicateurs et ses boîtes. Une
 * fenêtre qui ne contient que le registre, comme l'étiquette d'une boîte.
 */
export default function RapportsScreen() {
  const { t } = useTranslation();
  const { data: cycles, isPending } = useCycles();

  function imprimer(liste: CycleAutoclave[]) {
    const fenetre = window.open('', '_blank', 'width=900,height=700');
    if (!fenetre) return;
    const e = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' }) : '—');
    const ind = (v: boolean | null) => (v === null ? '—' : v ? t('reportsOk') : t('reportsKo'));
    const lignes = liste
      .map(
        (c) =>
          `<tr><td>${e(codeCycle(c))}</td><td>${e(c.autoclave?.code ?? '')}</td><td>${e(date(c.debut))}</td>` +
          `<td>${e(date(c.fin))}</td><td>${e(ind(c.validation_physico_chimique))}</td><td>${e(ind(c.test_biologique))}</td>` +
          `<td>${e((c.cycle_boites ?? []).map((cb) => cb.boite?.code ?? '').join(', '))}</td></tr>`,
      )
      .join('');
    fenetre.document.write(
      `<!doctype html><meta charset="utf-8"><title>${e(t('reportsCycleRegister'))}</title>` +
        '<style>body{font-family:sans-serif;margin:1.5cm}table{border-collapse:collapse;width:100%;font-size:10pt}' +
        'th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}</style>' +
        `<h1>${e(t('reportsCycleRegister'))}</h1><p>${e(new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' }))}</p>` +
        `<table><tr><th>${e(t('colCode'))}</th><th>${e(t('colAutoclave'))}</th><th>${e(t('colDebut'))}</th>` +
        `<th>${e(t('colFin'))}</th><th>${e(t('reportsPhysico'))}</th><th>${e(t('reportsBio'))}</th>` +
        `<th>${e(t('navBoites'))}</th></tr>${lignes}</table>` +
        '<script>window.onload=()=>{window.print();}</script>',
    );
    fenetre.document.close();
  }

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navRapports')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('reportsIntro')}
        </Text>
      </View>
      <Section
        icone="file-document-outline"
        titre={`${t('reportsCycleRegister')} · ${t('reportsPeriod', { n: cycles?.length ?? 0 })}`}
        action={
          Platform.OS === 'web' && cycles ? (
            <Button label={t('reportsPrint')} onPress={() => imprimer(cycles)} />
          ) : null
        }
      >
        {isPending ? <SkeletonList rows={6} /> : <TableauCycles cycles={cycles ?? []} />}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
});
