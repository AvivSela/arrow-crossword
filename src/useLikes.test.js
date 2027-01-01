// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useAuth } from './auth/useAuth'
import { likeBoard, listLikedIds, unlikeBoard } from './likes'
import { QUOTA_EXCEEDED } from './supabaseErrors'
import { useLikes } from './useLikes'

vi.mock('./supabaseClient', () => ({ supabase: {} }))
vi.mock('./auth/useAuth', () => ({ useAuth: vi.fn() }))
vi.mock('./likes', async (original) => ({
  ...(await original()),
  listLikedIds: vi.fn(),
  likeBoard: vi.fn(),
  unlikeBoard: vi.fn(),
}))

const signIn = vi.fn()
const auth = (id, loading = false) => vi.mocked(useAuth).mockReturnValue({ user: id ? { id } : null, loading, signIn })

// A promise the test settles by hand.
function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const ids = (...list) => Promise.resolve({ data: list, error: null })
const ok = () => Promise.resolve({ error: null })

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  auth('u1')
  listLikedIds.mockImplementation(() => ids('a'))
  likeBoard.mockImplementation(ok)
  unlikeBoard.mockImplementation(ok)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

// Signed in, with the ids read.
async function loaded() {
  const hook = renderHook(() => useLikes())
  await waitFor(() => expect(hook.result.current.ready).toBe(true))
  return hook
}

const press = (result, id) => act(async () => result.current.toggle(id))

describe('useLikes signed out', () => {
  it('asks the database nothing; a press opens the sign-in prompt for that board only', () => {
    auth(null)
    const { result } = renderHook(() => useLikes())
    expect(result.current.ready).toBe(true)
    act(() => result.current.toggle('a'))
    expect(result.current.promptFor('a')).toBe(true)
    expect(result.current.promptFor('b')).toBe(false)
    act(() => result.current.closePrompt())
    expect(result.current.promptFor('a')).toBe(false)
    expect(result.current.signIn).toBe(signIn)
    expect(listLikedIds).not.toHaveBeenCalled()
    expect(likeBoard).not.toHaveBeenCalled()
  })
})

describe('useLikes loading', () => {
  it('ignores presses while auth is loading', () => {
    auth(null, true)
    const { result } = renderHook(() => useLikes())
    expect(result.current.ready).toBe(false)
    act(() => result.current.toggle('a'))
    expect(result.current.promptFor('a')).toBe(false)
  })

  it('ignores presses and `include` until the ids are in', async () => {
    const read = deferred()
    listLikedIds.mockReturnValue(read.promise)
    const { result } = renderHook(() => useLikes())
    expect(result.current.ready).toBe(false)
    act(() => result.current.toggle('b'))
    act(() => result.current.include(['c']))
    expect(likeBoard).not.toHaveBeenCalled()
    await act(async () => read.resolve({ data: ['a'], error: null }))
    expect(result.current.ready).toBe(true)
    expect(result.current.isLiked('a')).toBe(true)
    expect(result.current.isLiked('b')).toBe(false)
    expect(result.current.isLiked('c')).toBe(false)
  })

  it.each([
    ['a returned error', () => Promise.resolve({ error: { message: 'no' } })],
    ['a rejection', () => Promise.reject(new Error('offline'))],
  ])('reports a failed load from %s', async (_, reply) => {
    listLikedIds.mockImplementation(reply)
    const { result } = renderHook(() => useLikes())
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
    expect(result.current.ready).toBe(false)
    expect(console.error).toHaveBeenCalled()
  })
})

describe('useLikes toggle', () => {
  it('flips at once and ignores another press while the write is out', async () => {
    const write = deferred()
    likeBoard.mockReturnValue(write.promise)
    const { result } = await loaded()
    await press(result, 'b')
    expect(result.current.isLiked('b')).toBe(true)
    await press(result, 'b')
    expect(likeBoard).toHaveBeenCalledTimes(1)
    expect(unlikeBoard).not.toHaveBeenCalled()
    await act(async () => write.resolve({ error: null }))
    await press(result, 'b')
    expect(unlikeBoard).toHaveBeenCalledWith('b')
    expect(result.current.isLiked('b')).toBe(false)
  })

  it.each([
    ['failed', { message: 'no' }],
    ['limit', { code: QUOTA_EXCEEDED }],
  ])('rolls back with "%s"', async (kind, error) => {
    likeBoard.mockImplementationOnce(() => Promise.resolve({ error }))
    const { result } = await loaded()
    await press(result, 'b')
    expect(result.current.isLiked('b')).toBe(false)
    expect(result.current.errorFor('b')).toBe(kind)
    // The next press clears the error and is not held as pending.
    await press(result, 'b')
    expect(result.current.isLiked('b')).toBe(true)
    expect(result.current.errorFor('b')).toBeUndefined()
  })

  it('restores the heart when an unlike fails', async () => {
    unlikeBoard.mockImplementation(() => Promise.reject(new Error('offline')))
    const { result } = await loaded()
    await press(result, 'a')
    expect(result.current.isLiked('a')).toBe(true)
    expect(result.current.errorFor('a')).toBe('failed')
  })
})

describe('useLikes include', () => {
  it('adds boards liked elsewhere, but not one pressed here', async () => {
    const { result } = await loaded()
    await press(result, 'a')
    act(() => result.current.include(['a', 'c']))
    expect(result.current.isLiked('a')).toBe(false)
    expect(result.current.isLiked('c')).toBe(true)
  })
})

describe('useLikes user change', () => {
  it('drops the hearts in the same render, on sign-out and on another user', async () => {
    const seen = []
    const hook = renderHook(() => {
      const likes = useLikes()
      seen.push(likes.isLiked('a'))
      return likes
    })
    await waitFor(() => expect(hook.result.current.ready).toBe(true))

    for (const next of [null, 'u2']) {
      listLikedIds.mockReturnValue(new Promise(() => {}))
      auth(next)
      seen.length = 0
      hook.rerender()
      expect(seen).not.toContain(true)
    }
  })

  it('ignores a late read for the earlier user', async () => {
    const first = deferred()
    listLikedIds.mockReturnValueOnce(first.promise).mockImplementation(() => ids('z'))
    const { result, rerender } = renderHook(() => useLikes())
    auth('u2')
    rerender()
    await waitFor(() => expect(result.current.ready).toBe(true))
    await act(async () => first.resolve({ data: ['a'], error: null }))
    expect(result.current.isLiked('a')).toBe(false)
    expect(result.current.isLiked('z')).toBe(true)
  })

  it('ignores a late write failure for the earlier user', async () => {
    const write = deferred()
    likeBoard.mockReturnValue(write.promise)
    const { result, rerender } = await loaded()
    await press(result, 'b')
    auth('u2')
    rerender()
    await waitFor(() => expect(result.current.ready).toBe(true))
    await act(async () => write.resolve({ error: { message: 'no' } }))
    expect(result.current.errorFor('b')).toBeUndefined()
  })
})
