import { ModulePending } from '@/components/ModulePending';
import { useTranslation } from '@/i18n';

export default function InterventionsScreen() {
  const { t } = useTranslation();
  return <ModulePending title={t('navInterventions')} />;
}
