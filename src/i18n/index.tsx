import * as Localization from 'expo-localization';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { translations, type Locale, type TranslationKey } from './translations';

export { localeLabels, type Locale, type TranslationKey } from './translations';

type Params = Record<string, string | number>;

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Translate a key, optionally interpolating `{{name}}` placeholders. */
  t: (key: TranslationKey, params?: Params) => string;
  /** True for Arabic. Components use this for text alignment and row direction. */
  isRTL: boolean;
}

const I18nContext = createContext<I18nValue | null>(null);

/** French unless the device is explicitly set to Arabic. */
function detectLocale(): Locale {
  const preferred = Localization.getLocales()[0]?.languageCode;
  return preferred === 'ar' ? 'ar' : 'fr';
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(detectLocale);

  const t = useCallback(
    (key: TranslationKey, params?: Params) => interpolate(translations[locale][key], params),
    [locale],
  );

  const value = useMemo<I18nValue>(
    () => ({ locale, setLocale, t, isRTL: locale === 'ar' }),
    [locale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useTranslation must be used within an I18nProvider');
  }
  return value;
}
