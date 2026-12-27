import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n, LANGUAGE_STORAGE_KEY, setLanguage } from './i18n';
import { TranslationKey } from './TranslationKey';
import type { useAppTranslation } from './useAppTranslation';
import en from './locales/en.json';
import vietnamese from './locales/vi.json';

// Checked by TypeScript, but never invoked as a React hook or executed at runtime.
if (false) {
  const t = null as unknown as ReturnType<typeof useAppTranslation>['t'];
  t(TranslationKey.MonitorDeviceCount, { count: 2, selected: 1 });
  t(TranslationKey.MonitorCapturedAt, { date: new Date(), error: 'error' });
  t(TranslationKey.AssistantStep, { step: 1 });
  t(TranslationKey.AssistantLoopHint, { steps: 15 });
  // @ts-expect-error The typed hook rejects raw keys, even valid ones.
  t('nav.devices');
  // @ts-expect-error Misspelled keys are rejected too.
  t('nav.devces');
}

const initialLanguage = i18n.language;
const resources = { en, vi: vietnamese };
const baseKey = (key: string) => key.replace(/_(one|other)$/, '');

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage(initialLanguage);
});

describe('translation resources', () => {
  it('has identical flat keys and interpolation placeholders in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vietnamese).sort());
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const placeholders = (value: string) =>
        [...value.matchAll(/{{\s*([^},\s]+)[^}]*}}/g)].map((match) => match[1]).sort();
      expect(placeholders(vietnamese[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it('covers each base key exactly once with the enum', () => {
    const enumValues = Object.values(TranslationKey);
    const resourceKeys = [...new Set(Object.keys(en).map(baseKey))].sort();
    expect(new Set(enumValues).size).toBe(enumValues.length);
    expect([...enumValues].sort()).toEqual(resourceKeys);
  });

  it('resolves every enum key in each language without fallback', () => {
    for (const language of Object.keys(resources) as (keyof typeof resources)[]) {
      for (const key of Object.values(TranslationKey)) {
        const options = {
          lng: language,
          fallbackLng: false as const,
          count: 2,
          selected: 1,
          device: 'Pixel',
          error: 'offline',
          step: 1,
          steps: 15,
          detail: 'line 1',
          expected: 'com.example.app',
          actual: 'com.example.other',
          date: new Date('2024-01-02T03:04:05Z'),
        };
        expect(i18n.exists(key, options), `${language}: ${key}`).toBe(true);
        const translated = i18n.t(key, options);
        expect(translated, `${language}: ${key}`).not.toBe(key);
        expect(translated, `${language}: ${key}`).not.toMatch(/{{.*?}}/);
      }
    }
  });

  it('selects plural forms and interpolates counts in both languages', () => {
    expect(i18n.t(TranslationKey.MonitorDeviceCount, { lng: 'en', count: 1, selected: 0 }))
      .toBe('1 device found · 0 selected');
    expect(i18n.t(TranslationKey.MonitorDeviceCount, { lng: 'en', count: 2, selected: 1 }))
      .toBe('2 devices found · 1 selected');
    expect(i18n.t(TranslationKey.MonitorCompactDeviceCount, { lng: 'en', count: 1, selected: 1 }))
      .toBe('1 device · 1 selected');
    expect(i18n.t(TranslationKey.MonitorCompactDeviceCount, { lng: 'en', count: 2, selected: 1 }))
      .toBe('2 devices · 1 selected');
    for (const count of [1, 2]) {
      expect(i18n.t(TranslationKey.MonitorDeviceCount, { lng: 'vi', count, selected: 1 }))
        .toBe(`Tìm thấy ${count} thiết bị · 1 đã chọn`);
      expect(i18n.t(TranslationKey.MonitorCompactDeviceCount, { lng: 'vi', count, selected: 1 }))
        .toBe(`${count} thiết bị · 1 đã chọn`);
    }
  });

  it('interpolates device, error, and formatted date values', () => {
    expect(i18n.t(TranslationKey.MonitorSelectDevice, { lng: 'en', device: 'Pixel' })).toBe('Select Pixel');
    expect(i18n.t(TranslationKey.MonitorListError, { lng: 'vi', error: 'offline' }))
      .toBe('Không thể tìm thiết bị: offline');
    const date = new Date('2024-01-02T03:04:05Z');
    for (const language of ['en', 'vi'] as const) {
      const result = i18n.t(TranslationKey.MonitorCapturedAt, { lng: language, date });
      expect(result).not.toContain('{{');
      expect(result).toContain(new Intl.DateTimeFormat(language).format(date));
    }
  });

  it('falls back to Vietnamese for an unsupported language', () => {
    expect(i18n.t(TranslationKey.NavDevices, { lng: 'fr' })).toBe(vietnamese['nav.devices']);
  });

  it.each([
    ['en', 'en'],
    ['vi', 'vi'],
    ['unknown', 'vi'],
    [null, 'vi'],
  ])('restores saved language %s as %s', async (saved, expected) => {
    vi.resetModules();
    const getItem = vi.fn(() => saved);
    vi.stubGlobal('localStorage', { getItem, setItem: vi.fn() });
    const fresh = await import('./i18n');
    expect(getItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY);
    expect(fresh.i18n.language).toBe(expected);
  });

  it('initializes with Vietnamese when storage is blocked', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    const fresh = await import('./i18n');
    expect(fresh.i18n.language).toBe('vi');
  });

  it('persists language changes and tolerates unavailable storage', async () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    await setLanguage('en');
    expect(setItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY, 'en');
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('blocked'); } });
    await expect(setLanguage('vi')).resolves.toBeDefined();
    expect(i18n.language).toBe('vi');
  });
});