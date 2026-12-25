import { useCallback } from 'react';
import type { TOptions } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { TranslationKey } from './TranslationKey';

/** Translation options include interpolation values, count, and i18next options. */
export type AppTranslate = (key: TranslationKey, options?: TOptions) => string;

/** Use this hook instead of useTranslation for enum-checked translation keys. */
export function useAppTranslation() {
  const { t, i18n, ready } = useTranslation();
  const translate = useCallback<AppTranslate>((key, options) => options ? t(key, options) : t(key), [t]);
  return { t: translate, i18n, ready };
}