import { describe, expect, it } from 'vitest'
import { ipuzFileName } from './downloadText'

describe('ipuzFileName', () => {
  it('keeps a Hebrew title', () => {
    expect(ipuzFileName('תשבץ לחג, חלק 2')).toBe('תשבץ לחג, חלק 2.ipuz')
  })

  it('removes what file systems refuse, and dots and spaces at the ends', () => {
    expect(ipuzFileName(' .. a\\b/c:d*e?f"g<h>i|j. ')).toBe('abcdefghij.ipuz')
  })

  it.each(['\\/:*?"<>|', ' . . ', '', '   ', '\u200f'])('falls back to board.ipuz for %j', (title) => {
    expect(ipuzFileName(title)).toBe('board.ipuz')
  })
})
