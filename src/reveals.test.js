// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadReveals, pruneReveals, saveReveals, touchReveals } from './reveals'

const DAY = 24 * 60 * 60 * 1000

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.clear()
})

describe('reveals', () => {
  it('keeps the revealed cells per session, merging what another tab stored', () => {
    expect(loadReveals('s1')).toBeNull()
    saveReveals('s1', ['0,1'])
    saveReveals('s1', ['0,2'])
    expect(loadReveals('s1')).toEqual(new Set(['0,1', '0,2']))
    expect(loadReveals('s2')).toBeNull()
  })

  it('remembers a reveal with no cells of its own', () => {
    saveReveals('s1')
    expect(loadReveals('s1')).toEqual(new Set())
  })

  it('reads an unreadable entry as nothing', () => {
    for (const raw of ['{', 'null', '{"cells":1}']) {
      localStorage.setItem('solver:reveals:s1', raw)
      expect(loadReveals('s1')).toBeNull()
    }
  })

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadReveals('s1')).toBeNull()
    expect(() => saveReveals('s1', ['0,2'])).not.toThrow()
    expect(() => touchReveals('s1')).not.toThrow()
  })

  it('prunes entries not visited for 90 days', () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    saveReveals('old', ['0,1'])
    saveReveals('visited', ['0,1'])
    vi.setSystemTime(80 * DAY)
    touchReveals('visited')
    touchReveals('never-revealed')
    localStorage.setItem('solver:reveals:bad', 'x')
    localStorage.setItem('other', 'x')
    pruneReveals(91 * DAY)
    expect(Object.keys(localStorage).sort()).toEqual(['other', 'solver:reveals:visited'])
  })
})
