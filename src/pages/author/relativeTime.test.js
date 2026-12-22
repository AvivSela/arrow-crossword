import { describe, expect, it } from 'vitest'
import { formatAgo } from './relativeTime'

describe('formatAgo', () => {
  it.each([1, 2, 3])('has no bracketed number in Hebrew for %i hours', (n) => {
    expect(formatAgo('he', n, 'hour')).not.toMatch(/[()]/)
  })

  it('writes one and two units in Hebrew', () => {
    expect(formatAgo('he', 1, 'hour')).toBe('לפני שעה')
    expect(formatAgo('he', 2, 'hour')).toBe('לפני שעתיים')
    expect(formatAgo('he', 2, 'day')).toBe('שלשום')
    expect(formatAgo('he', 1, 'minute')).not.toMatch(/\d/)
  })

  it('leaves English alone', () => {
    expect(formatAgo('en', 2, 'hour')).toBe('2 hours ago')
    expect(formatAgo('en', 1, 'hour')).toBe('1 hour ago')
  })
})
