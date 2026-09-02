import { ModulePending } from '@/components/ModulePending';
import { useTranslation } from '@/i18n';

export default function SterilisationScreen() {
  const { t } = useTranslation();
  return <ModulePending title={t('navSterilisation')} />;
}
