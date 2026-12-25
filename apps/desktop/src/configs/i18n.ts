import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import vi from './locales/vi.json';

/** Load the translation resource associated with the selected language. */
const resources = { en: { translation: en }, vi: { translation: vi } };

export type SupportedLanguage = 'en' | 'vi';
export const LANGUAGE_STORAGE_KEY = 'orbit.language';

function isSupportedLanguage(language: string | null): language is SupportedLanguage {
  return language === 'en' || language === 'vi';
}

function initialLanguage(): SupportedLanguage {
  try {
    const saved = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? null;
    return isSupportedLanguage(saved) ? saved : 'vi';
  } catch {
    return 'vi';
  }
}

export const i18n = createInstance();

// Register before initialization so the initial language also updates the document.
i18n.on('languageChanged', (language) => {
  if (!isSupportedLanguage(language)) return;
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage may be unavailable or blocked; language switching still works.
  }
  if (typeof document !== 'undefined') document.documentElement.lang = language;
});

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  fallbackLng: 'vi',
  supportedLngs: ['en', 'vi'],
  keySeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false }, // React escapes text interpolation.
});

export function setLanguage(language: SupportedLanguage) {
  return i18n.changeLanguage(language);
}

export default i18n;