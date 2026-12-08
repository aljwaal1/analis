// Keep Arabic language and direction without inheriting the platform's
// regional default for numeral glyphs (which varies with ICU/CLDR versions).
export const arabicDisplayLocale = 'ar-u-nu-latn';

export function arabicNumberFormat(options = {}) {
  return new Intl.NumberFormat(arabicDisplayLocale, {
    ...options,
    numberingSystem: 'latn',
  });
}

export function reportDateFormat(date) {
  return new Intl.DateTimeFormat(arabicDisplayLocale, {
    numberingSystem: 'latn',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}
