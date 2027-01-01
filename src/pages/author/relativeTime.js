// @ts-check
// Formats a past time offset in the given language. Hebrew `Intl.RelativeTimeFormat` writes the singular and dual
// forms with the number in brackets ("לפני שעה (1)", "לפני שעתיים (2)") even with `numeric: 'auto'`; the number is
// redundant there, so it is stripped.
/** @param {string} lang @param {number} count @param {Intl.RelativeTimeFormatUnit} unit */
export function formatAgo(lang, count, unit) {
  const text = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-count, unit)
  return text.replace(/\s*\(\d+\)/g, '')
}
