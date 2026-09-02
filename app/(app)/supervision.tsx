import { ModulePending } from '@/components/ModulePending';
import { useTranslation } from '@/i18n';

export default function SupervisionScreen() {
  const { t } = useTranslation();
  return <ModulePending title={t('navSupervision')} />;
}
