// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dropOldReveals } from './reveals'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('dropOldReveals', () => {
  it('removes only the old reveal entries', () => {
    localStorage.setItem('solver:reveals:a', '1')
    localStorage.setItem('solver:reveals:b', '1')
    localStorage.setItem('other', '1')
    dropOldReveals()
    expect(Object.keys(localStorage)).toEqual(['other'])
  })

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked')
    })
    localStorage.setItem('solver:reveals:a', '1')
    expect(() => dropOldReveals()).not.toThrow()
  })
})
