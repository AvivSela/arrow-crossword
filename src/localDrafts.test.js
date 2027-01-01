// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  allowDrafts,
  canWriteDrafts,
  clearDraft,
  clearDrafts,
  hasUnsavedDrafts,
  holdUpload,
  readLocal,
  removeConflictCopy,
  writeLocal,
} from './localDrafts'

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
    put('author:draft:x', { draft: {}, dirty: true })
    put('author:draft:y', { draft: {}, dirty: false })
    put('landing:lang', 'en')
    clearDraft('x')
    expect(Object.keys(localStorage).sort()).toEqual(['author:draft:y', 'landing:lang'])
  })

  it('also removes the copy a tab in conflict keeps apart', () => {
    put('author:draft:x', { draft: {}, dirty: false })
    put('author:draft:x:conflict', { draft: {}, dirty: true })
    put('author:draft:xb:conflict', { draft: {}, dirty: true })
    clearDraft('x')
    expect(Object.keys(localStorage)).toEqual(['author:draft:xb:conflict'])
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

describe('writeLocal', () => {
  const draft = { title: 't', placements: [] }
  const read = (k) => JSON.parse(localStorage.getItem(k))

  afterEach(() => {
    allowDrafts()
    vi.restoreAllMocks()
  })

  it('writes the copy under the board key', () => {
    expect(writeLocal('a', draft, true, 'base')).toBe(true)
    expect(Object.keys(localStorage)).toEqual(['author:draft:a'])
    expect(read('author:draft:a')).toEqual({ draft, dirty: true, base: 'base' })
  })

  it('writes a conflicted copy apart', () => {
    expect(writeLocal('a', draft, false, 'base', true)).toBe(true)
    expect(Object.keys(localStorage)).toEqual(['author:draft:a:conflict'])
  })

  it('writes nothing when signed out, and does not count it as a failure', () => {
    clearDrafts()
    expect(writeLocal('a', draft, true, 'base')).toBe(true)
    expect(localStorage.length).toBe(0)
  })

  it('returns false when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(writeLocal('a', draft, true, 'base')).toBe(false)
  })
})

describe('a picture on its way, and a deleted board', () => {
  it('counts as unsaved until every upload is released', () => {
    const first = holdUpload()
    const second = holdUpload()
    expect(first()).toBe(1)
    expect(hasUnsavedDrafts()).toBe(true)
    expect(second()).toBe(0)
    expect(hasUnsavedDrafts()).toBe(false)
  })

  it('keeps a late write from bringing back a deleted board copy', () => {
    clearDraft('gone')
    expect(writeLocal('gone', { placements: [] }, true, 'b')).toBe(true)
    expect(localStorage.length).toBe(0)
  })
})

describe('readLocal', () => {
  const copy = (title, dirty = true) => ({ draft: { title }, dirty })

  it('puts a dirty conflict copy ahead of the shared one', () => {
    put('author:draft:a', copy('shared'))
    put('author:draft:a:conflict', copy('held'))
    expect(readLocal('a').draft.title).toBe('held')
    put('author:draft:a:conflict', copy('held', false))
    expect(readLocal('a').draft.title).toBe('shared')
  })

  it('ignores a missing or unreadable copy', () => {
    expect(readLocal('a')).toBeNull()
    put('author:draft:a', 'not json')
    expect(readLocal('a')).toBeNull()
    put('author:draft:a', { draft: {} })
    expect(readLocal('a')).toBeNull()
  })

  it('removes only the conflict copy', () => {
    put('author:draft:a', copy('shared'))
    put('author:draft:a:conflict', copy('held'))
    removeConflictCopy('a')
    expect(localStorage.getItem('author:draft:a:conflict')).toBeNull()
    expect(readLocal('a').draft.title).toBe('shared')
  })
})
