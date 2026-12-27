import { describe, expect, it } from 'vitest'
import { checkClue, checkClueInput, hasVisibleText, isEmptySlot, pairKey, readyToSave } from './clueBankRules.js'

describe('text with nothing to see', () => {
  it('is refused as an empty clue', () => {
    for (const clue of ['\u200B\u200B', '\u200F', ' \u200B\u200F\uFEFF '])
      expect(checkClue(clue).reason).toBe('clueEmpty')
  })

  it('is told apart from text that shows', () => {
    expect(hasVisibleText('\u200Fאב')).toBe(true)
    expect(hasVisibleText('  \u200B')).toBe(false)
    expect(checkClue('\u200B', true)).toEqual({ value: '' })
  })
})

describe('picture clues', () => {
  const image = 'u/a.webp'

  it('need no text, only an answer, and keep the description short', () => {
    expect(checkClueInput({ clue: ' ', answer: 'אב', image })).toEqual({ clue: '', answer: 'אב', image })
    expect(checkClueInput({ clue: 'א'.repeat(101), answer: 'אב', image }).reason).toBe('clueTooLong')
    expect(checkClue('א'.repeat(101)).value).toHaveLength(101)
  })

  it('differ by their picture', () => {
    const pair = { clue: '', answer: 'אב' }
    expect(pairKey({ ...pair, image })).not.toBe(pairKey({ ...pair, image: 'u/b.webp' }))
    expect(pairKey({ ...pair, image: null })).toBe(pairKey(pair))
  })

  it('are not empty slots', () => {
    expect(isEmptySlot({ path: [{ r: 0, c: 0 }], snapshot: { clue: '', answer: '', image } })).toBe(false)
  })
})

describe('readyToSave', () => {
  const across = [
    { r: 0, c: 1 },
    { r: 0, c: 2 },
    { r: 0, c: 3 },
  ]
  const down = [
    { r: 1, c: 2 },
    { r: 0, c: 2 },
  ]
  const placement = (path, answer, extra) => ({
    clueCellPos: { r: 0, c: 0 },
    path,
    snapshot: { clue: 'רמז', answer, ...extra },
  })

  it('takes a valid pair whose answer fills the path', () => {
    expect(readyToSave([placement(across, 'שמש')], 0)).toBe(true)
    expect(readyToSave([placement(across, ' אב  ג ')], 0)).toBe(true)
    expect(readyToSave([placement(across, 'שמש', { clue: '', image: 'u/a.webp' })], 0)).toBe(true)
  })

  it('refuses a missing path, a wrong length and an invalid pair', () => {
    expect(readyToSave([placement([], 'שמש')], 0)).toBe(false)
    expect(readyToSave([placement(across, 'שמ')], 0)).toBe(false)
    expect(readyToSave([placement(across, 'שמש', { clue: ' ' })], 0)).toBe(false)
    expect(readyToSave([placement(across, 'sun')], 0)).toBe(false)
  })

  it('refuses a clash with a crossing answer that fills its path', () => {
    const placements = [placement(across, 'שמש'), placement(down, 'אב')]
    expect(readyToSave(placements, 0)).toBe(false)
    expect(readyToSave([placements[0], placement(down, 'אמ')], 0)).toBe(true)
  })

  it('takes no letters from a half-typed crossing answer', () => {
    expect(readyToSave([placement(across, 'שמש'), placement(down, 'אבג')], 0)).toBe(true)
    expect(readyToSave([placement(across, 'שמש'), placement(down, 'א')], 0)).toBe(true)
  })
})
