import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { Platform } from 'react-native';

import { translations, type Locale, type TranslationKey } from './translations';

const STORAGE_KEY = 'blocnova.locale';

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
  const [locale, setLocaleState] = useState<Locale>(detectLocale);

  // Remember the choice. Without this the picker resets to the device language
  // on every launch, so an Arabic-reading nurse re-picks Arabic every shift and
  // the setting reads as broken rather than as a preference.
  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (!cancelled && (stored === 'fr' || stored === 'ar')) setLocaleState(stored);
      })
      .catch(() => {
        // Unreadable storage falls back to the device language, which is a
        // worse guess than the stored one but never a broken screen.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The page's language, for screen readers (WCAG 3.1.1): the web build declared itself
  // English, so French was read with an English voice. Only lang: direction stays per row.
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {
      // The switch still applies for this session; only persistence is lost.
    });
  }, []);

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
