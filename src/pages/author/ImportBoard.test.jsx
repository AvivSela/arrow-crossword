// @vitest-environment jsdom
// The import preview's lines and the refusals, in both languages. Choosing a file, focus and layout are in
// e2e/ipuz.spec.js.

import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import { ImportFile, ImportPreview } from './ImportBoard'

afterEach(cleanup)

const show = (lang, ui) => render(<AuthorCopyContext value={AUTHOR_COPY[lang]}>{ui}</AuthorCopyContext>)

const preview = ({ clues = 3, leftOut, ...over } = {}) => ({
  title: 'לוח',
  draft: { rows: 4, cols: 6, placements: Array(clues).fill({}) },
  leftOut: { fields: [], formatting: false, pictures: [], titleCut: false, descriptionCut: false, ...leftOut },
  bankCount: clues,
  pendingCount: 0,
  ...over,
})
const lines = (lang, over) => {
  cleanup()
  show(lang, <ImportPreview preview={preview(over)} onImport={() => {}} onCancel={() => {}} />)
  return [...document.querySelectorAll('form p')].map((p) => p.textContent)
}

const EXPECTED = {
  en: {
    clean: [
      '4×6, 3 clues',
      '3 clues from this file will be in My clues. Any you already have are reused, and archived ones are restored.',
    ],
    one: [
      '4×6, 1 clue',
      '1 clue from this file will be in My clues. If you already have it, it is reused, and restored if it was archived.',
      '1 clue is incomplete or not valid. It is imported, and can be fixed in the editor.',
      "The picture in clue 4 can't be used here and will be left out.",
    ],
    many: [
      '2 clues are incomplete or not valid. They are imported, and can be fixed in the editor.',
      "Pictures in clues 4 and 9 can't be used here and will be left out.",
    ],
    flags: [
      'Text formatting, such as bold, will be left out.',
      'The title was too long and was shortened.',
      'The description was too long and was shortened.',
    ],
    fields: "These parts of the file aren't supported and will be left out:",
    more: 'and 3 more',
    clue: (n, text) => `Clue ${n} ("${text}")`,
  },
  he: {
    clean: [
      '4×6, 3 הגדרות',
      '3 הגדרות מהקובץ יהיו ב"ההגדרות שלי". הגדרות שכבר נמצאות שם לא יוכפלו, והגדרות מהארכיון ישוחזרו.',
    ],
    one: [
      '4×6, הגדרה אחת',
      'הגדרה אחת מהקובץ תהיה ב"ההגדרות שלי". אם היא כבר נמצאת שם היא לא תוכפל, ואם היא בארכיון היא תשוחזר.',
      'הגדרה אחת לא מלאה או לא תקינה. היא תיובא, ואפשר לתקן אותה בעורך.',
      'אי אפשר להשתמש כאן בתמונה של הגדרה 4, והיא לא תיובא.',
    ],
    many: [
      '2 הגדרות לא מלאות או לא תקינות. הן ייובאו, ואפשר לתקן אותן בעורך.',
      'אי אפשר להשתמש כאן בתמונות של הגדרות 4 ו-9, והן לא ייובאו.',
    ],
    flags: ['עיצוב הטקסט, כמו הדגשה, לא ייובא.', 'הכותרת הייתה ארוכה מדי וקוצרה.', 'התיאור היה ארוך מדי וקוצר.'],
    fields: 'החלקים האלה בקובץ לא נתמכים ולא ייובאו:',
    more: 'ועוד 3',
    clue: (n, text) => `הגדרה ${n} («${text}»)`,
  },
}

const REFUSALS = 'ipuzTooBig fileUnreadable ipuzNotJson ipuzVersion ipuzKind ipuzSize ipuzInvalid ipuzTooMany'.split(
  ' '
)
const CLUE_REFUSALS = ['ipuzNoPositions', 'ipuzTooLong', 'ipuzOutside']

for (const lang of ['he', 'en']) {
  const t = EXPECTED[lang]

  describe(`ImportPreview (${lang})`, () => {
    it('shows only the size and the bank line for a clean file', () => {
      expect(lines(lang)).toEqual(t.clean)
      expect(screen.getByRole('textbox').value).toBe('לוח')
    })

    it('words one clue and one picture in the singular', () => {
      expect(lines(lang, { clues: 1, pendingCount: 1, leftOut: { pictures: [4] } })).toEqual(t.one)
    })

    it('words several in the plural', () => {
      expect(lines(lang, { pendingCount: 2, leftOut: { pictures: [4, 9] } }).slice(2)).toEqual(t.many)
    })

    it('leaves out the bank line when no clue can go to the bank', () => {
      expect(lines(lang, { bankCount: 0 })).toEqual(t.clean.slice(0, 1))
    })

    it('says what else is left out or shortened', () => {
      const leftOut = { formatting: true, titleCut: true, descriptionCut: true }
      expect(lines(lang, { leftOut }).slice(2)).toEqual(t.flags)
    })

    it("lists the parser's own field names beside the file's", () => {
      const fields = ['author', 'numbers', 'zones', 'solution']
      expect(lines(lang, { leftOut: { fields } }).at(-1)).toBe(`${t.fields} author, numbers, zones, solution`)
      expect([...document.querySelectorAll('bdi[dir="ltr"]')].map((b) => b.textContent)).toEqual(fields)
    })

    it('shows at most 10 names, cut to 40 characters, and counts the rest without the blank ones', () => {
      const long = `${'a'.repeat(39)}😀`
      const fields = [' ', long, ...Array.from({ length: 12 }, (_, i) => `f${i}`), '\u200f']
      const line = lines(lang, { leftOut: { fields } }).at(-1)
      const shown = ['a'.repeat(39), ...Array.from({ length: 9 }, (_, i) => `f${i}`)]
      expect(line).toBe(`${t.fields} ${shown.join(', ')} ${t.more}`)
    })

    it('has no fields line when every name is blank', () => {
      // The second is blank once cut.
      expect(lines(lang, { leftOut: { fields: [' ', `${' '.repeat(40)}x`] } })).toEqual(t.clean)
    })
  })

  describe(`ImportFile refusals (${lang})`, () => {
    const refuse = (refusal) => {
      show(lang, <ImportFile refusal={refusal} onFile={() => {}} />)
      return screen.getByRole('alert').textContent
    }
    const { messages } = AUTHOR_COPY[lang]

    it.each(REFUSALS)('%s has its text', (key) => {
      expect(messages[key]).toBeTruthy()
      expect(refuse({ key })).toBe(messages[key])
    })

    it.each(CLUE_REFUSALS)('%s names the clue by number and text', (key) => {
      expect(messages[key]).toBeTruthy()
      expect(refuse({ key, clue: { n: 12, text: 'כוכב יום' } })).toBe(`${t.clue(12, 'כוכב יום')}: ${messages[key]}`)
    })
  })
}
