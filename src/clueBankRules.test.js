import { describe, expect, it } from 'vitest'
import { checkClue, checkClueInput, hasVisibleText, isEmptySlot, pairKey } from './clueBankRules.js'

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
