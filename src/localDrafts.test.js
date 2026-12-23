// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { allowDrafts, canWriteDrafts, clearDraft, clearDrafts, hasUnsavedDrafts } from './localDrafts'

afterEach(() => localStorage.clear())

const put = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))

describe('clearDrafts', () => {
  it('removes draft copies and the dev editor copy, and keeps preferences', () => {
    put('author:draft:a', { draft: {}, dirty: false })
    put('author:draft:b', { draft: {}, dirty: true })
    put('author:draft', { rows: 3 })
    put('landing:lang', 'en')
    put('solver:zoom:v1', '2')
    clearDrafts()
    expect(Object.keys(localStorage).sort()).toEqual(['landing:lang', 'solver:zoom:v1'])
  })
})

describe('clearDraft', () => {
  it('removes only the given board copy', () => {
    put('author:draft:a', { draft: {}, dirty: true })
    put('author:draft:b', { draft: {}, dirty: false })
    put('landing:lang', 'en')
    clearDraft('a')
    expect(Object.keys(localStorage).sort()).toEqual(['author:draft:b', 'landing:lang'])
  })

  it('also removes the copy a tab in conflict keeps apart', () => {
    put('author:draft:a', { draft: {}, dirty: false })
    put('author:draft:a:conflict', { draft: {}, dirty: true })
    put('author:draft:ab:conflict', { draft: {}, dirty: true })
    clearDraft('a')
    expect(Object.keys(localStorage)).toEqual(['author:draft:ab:conflict'])
  })
})

describe('hasUnsavedDrafts', () => {
  it('is false with no copies or only clean ones', () => {
    expect(hasUnsavedDrafts()).toBe(false)
    put('author:draft:a', { draft: {}, dirty: false })
    put('author:draft:b', 'not json')
    expect(hasUnsavedDrafts()).toBe(false)
  })

  it('is true when a copy is dirty', () => {
    put('author:draft:a', { draft: {}, dirty: false })
    put('author:draft:b', { draft: {}, dirty: true })
    expect(hasUnsavedDrafts()).toBe(true)
  })

  it('does not throw when storage is blocked', () => {
    const orig = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('blocked')
      },
    })
    try {
      expect(hasUnsavedDrafts()).toBe(false)
      expect(() => clearDrafts()).not.toThrow()
    } finally {
      Object.defineProperty(window, 'localStorage', orig)
    }
  })
})

describe('writing after sign-out', () => {
  it('is refused from the clear until the next sign-in', () => {
    allowDrafts()
    expect(canWriteDrafts()).toBe(true)
    clearDrafts()
    expect(canWriteDrafts()).toBe(false)
    allowDrafts()
    expect(canWriteDrafts()).toBe(true)
  })
})
