import { ar, fr, localeLabels, translations } from '../translations';

/**
 * TypeScript already forces `ar` to cover every key in `fr`. These tests catch
 * what the type system cannot: a key that exists but was left as an empty
 * string, or an Arabic entry that is still the untranslated French.
 *
 * A blank label in an operating theatre is a real failure — staff cannot act on
 * a button with no text.
 */
describe('translations', () => {
  const frKeys = Object.keys(fr) as (keyof typeof fr)[];

  it('defines both supported locales', () => {
    expect(Object.keys(translations).sort()).toEqual(['ar', 'fr']);
    expect(Object.keys(localeLabels).sort()).toEqual(['ar', 'fr']);
  });

  it('covers every French key in Arabic', () => {
    expect(Object.keys(ar).sort()).toEqual(frKeys.slice().sort());
  });

  it('leaves no empty strings in either locale', () => {
    for (const key of frKeys) {
      expect(fr[key].trim()).not.toBe('');
      expect(ar[key].trim()).not.toBe('');
    }
  });

  it('actually translates rather than copying the French through', () => {
    // Some entries legitimately match across locales — a product name, a
    // placeholder built from a Latin-script example code. Everything else
    // being identical would mean a forgotten translation.
    const allowedIdentical = new Set<string>(['appName']);

    const untranslated = frKeys.filter(
      (key) => !allowedIdentical.has(key) && fr[key] === ar[key],
    );

    expect(untranslated).toEqual([]);
  });

  it('writes Arabic in Arabic script', () => {
    const arabicScript = /[؀-ۿ]/;
    // Hints embed a Latin example (matricule, URL), so they are exempt from the
    // script check while still needing a translation, covered by the test above.
    const latinByDesign = new Set<string>(['authIdentifierHint', 'settingsServerHint']);

    for (const key of frKeys) {
      if (latinByDesign.has(key)) continue;
      expect(arabicScript.test(ar[key])).toBe(true);
    }
  });

  it('keeps interpolation placeholders consistent across locales', () => {
    const placeholders = (value: string) => (value.match(/\{\{(\w+)\}\}/g) ?? []).sort();

    for (const key of frKeys) {
      // A placeholder present in one locale but not the other renders as
      // literal "{{count}}" to whichever staff member reads that language.
      expect(placeholders(ar[key])).toEqual(placeholders(fr[key]));
    }
  });
});
