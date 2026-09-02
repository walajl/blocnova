import { ModulePending } from '@/components/ModulePending';
import { useTranslation } from '@/i18n';

export default function AgendaScreen() {
  const { t } = useTranslation();
  return <ModulePending title={t('navAgenda')} />;
}
