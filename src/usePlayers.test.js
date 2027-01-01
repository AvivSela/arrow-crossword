// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { CURSOR_MS } from './cursorSignal'
import { realtime } from './realtimeHarness'
import { supabase } from './supabaseClient'
import { prunePlayers, renamedElsewhere, usePlayers } from './usePlayers'

vi.mock('./supabaseClient', () => ({ supabase: {} }))

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000
const put = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
const get = (k) => JSON.parse(localStorage.getItem(k))

describe('prunePlayers', () => {
  it('removes entries unused for over 30 days and keeps the rest', () => {
    put('player:old', { name: '1', clientId: 'a', seen: NOW - 31 * DAY })
    put('player:recent', { name: '2', clientId: 'b', seen: NOW - 30 * DAY })
    prunePlayers(NOW)
    expect(Object.keys(localStorage)).toEqual(['player:recent'])
  })

  it('starts the period now for entries saved without a time, in every old format', () => {
    put('player:a', { name: 'Dana', clientId: 'c' })
    put('player:b', { n: 7, clientId: 'c' })
    put('player:c', '42')
    prunePlayers(NOW)
    expect(get('player:a')).toEqual({ name: 'Dana', clientId: 'c', seen: NOW })
    expect(get('player:b')).toEqual({ name: '7', clientId: 'c', seen: NOW })
    expect(get('player:c')).toEqual({ name: '42', clientId: null, seen: NOW })
  })

  it('removes entries with no readable name and leaves other keys alone', () => {
    put('player:bad', '{oops')
    put('player:empty', {})
    put('landing:lang', 'en')
    prunePlayers(NOW)
    expect(Object.keys(localStorage)).toEqual(['landing:lang'])
  })

  it('does not throw when storage is unavailable', () => {
    put('player:a', { name: '1' })
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => prunePlayers(NOW)).not.toThrow()
  })
})

describe('renamedElsewhere', () => {
  const stored = (name, clientId = 'me') => JSON.stringify({ name, clientId, seen: NOW })

  it('returns the new name when my other tab stored one', () => {
    expect(renamedElsewhere(stored('Dana'), 'me', 'Noa')).toBe('Dana')
  })

  it('ignores my own name, another player, a removal and an invalid name', () => {
    expect(renamedElsewhere(stored('noa '), 'me', 'Noa')).toBeNull()
    expect(renamedElsewhere(stored('Dana', 'other'), 'me', 'Noa')).toBeNull()
    expect(renamedElsewhere(null, 'me', 'Noa')).toBeNull()
    expect(renamedElsewhere(stored('<b>'), 'me', 'Noa')).toBeNull()
  })
})

describe('usePlayers', () => {
  const KEY = 'player:s1'
  let server

  beforeEach(() => {
    server = realtime()
    Object.assign(supabase, server)
    // The first free number.
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  const mount = (solved = false) => renderHook((p) => usePlayers('s1', p.solved), { initialProps: { solved } })
  const channel = () => server.latest()
  const join = () => act(() => channel().status('SUBSCRIBED'))
  const sync = (...members) => act(() => channel().sync(members))
  // A mounted, joined player with a stored identity.
  const joined = (name = 'Noa', clientId = 'me', solved = false) => {
    put(KEY, { name, clientId })
    const hook = mount(solved)
    join()
    return hook
  }

  describe('identity', () => {
    it('reuses the stored one, refreshes it and announces it on joining', () => {
      vi.spyOn(Date, 'now').mockReturnValue(NOW)
      const { result } = joined()
      expect(result.current).toMatchObject({ name: 'Noa', clientId: 'me', notice: null, others: [] })
      expect(get(KEY)).toEqual({ name: 'Noa', clientId: 'me', seen: NOW })
      expect(channel().track.mock.calls).toEqual([[{ clientId: 'me', name: 'Noa' }]])
      expect(channel().options.config.presence.key).toBe('me')
    })

    it('picks a free number on the first sync and stores it', () => {
      const { result } = mount()
      join()
      expect(result.current.name).toBeNull()
      expect(channel().track).not.toHaveBeenCalled()
      sync(['other', '1'])
      expect(result.current.name).toBe('2')
      expect(result.current.others).toEqual([{ clientId: 'other', name: '1' }])
      expect(get(KEY)).toMatchObject({ name: '2', clientId: result.current.clientId })
      expect(channel().track).toHaveBeenCalledWith({ clientId: result.current.clientId, name: '2' })
    })

    it('still picks a number when all are taken', () => {
      const { result } = mount()
      join()
      sync(...Array.from({ length: 99 }, (_, i) => [`c${i}`, String(i + 1)]))
      expect(result.current.name).toBe('1')
    })

    it('works with storage blocked and no crypto.randomUUID', () => {
      const blocked = () => {
        throw new Error('blocked')
      }
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        vi.spyOn(Storage.prototype, method).mockImplementation(blocked)
      }
      vi.spyOn(crypto, 'randomUUID').mockImplementation(blocked)
      const { result, rerender } = mount()
      join()
      sync()
      expect(result.current.name).toBe('1')
      expect(result.current.clientId).toMatch(/^[0-9a-z]+-/)
      expect(() => rerender({ solved: true })).not.toThrow()
    })
  })

  describe('name clash', () => {
    it('renames the larger clientId, says so, and keeps the stored name', () => {
      const { result } = joined('Noa', 'z')
      sync(['a', 'noa'])
      expect(result.current.name).toBe('1')
      expect(result.current.notice).toEqual({ from: 'Noa', to: '1' })
      expect(channel().track).toHaveBeenLastCalledWith({ clientId: 'z', name: '1' })
      expect(get(KEY).name).toBe('Noa')
    })

    it("keeps the smaller clientId's name", () => {
      const { result } = joined('Noa', 'a')
      sync(['z', 'Noa'])
      expect(result.current.name).toBe('Noa')
      expect(result.current.notice).toBeNull()
    })

    it('gives up after MAX_CLASH_RENAMES', () => {
      const { result } = joined('Noa', 'z')
      sync(['a', 'Noa'])
      sync(['a', '1'])
      expect(result.current.name).toBe('2')
      sync(['a', '2'])
      expect(result.current.name).toBe('2')
    })
  })

  describe('rename', () => {
    const rename = (result, raw) => {
      let error
      act(() => {
        error = result.current.rename(raw)
      })
      return error
    }

    it('returns why a name cannot be used, and changes nothing', () => {
      const { result } = joined()
      sync(['a', 'Dana'])
      expect(rename(result, ' ')).toBe('empty')
      expect(rename(result, 'x'.repeat(13))).toBe('long')
      expect(rename(result, '<b>')).toBe('invalid')
      expect(rename(result, 'dana')).toBe('taken')
      expect(result.current.name).toBe('Noa')
    })

    it('stores and announces the cleaned name and clears the notice', () => {
      const { result } = joined('Noa', 'z')
      sync(['a', 'Noa'])
      expect(rename(result, '  Gal  ')).toBeNull()
      expect(result.current.name).toBe('Gal')
      expect(result.current.notice).toBeNull()
      expect(get(KEY).name).toBe('Gal')
      expect(channel().track).toHaveBeenLastCalledWith({ clientId: 'z', name: 'Gal' })
    })

    it('stores nothing once solved', () => {
      const { result } = joined('Noa', 'me', true)
      expect(rename(result, 'Gal')).toBeNull()
      expect(result.current.name).toBe('Gal')
      expect(localStorage.getItem(KEY)).toBeNull()
    })
  })

  describe('solved', () => {
    it('removes the stored identity', () => {
      const { rerender } = joined()
      rerender({ solved: true })
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('also removes one picked after the game was already solved', () => {
      mount(true)
      join()
      sync()
      expect(localStorage.getItem(KEY)).toBeNull()
    })
  })

  describe('another tab', () => {
    const changed = (newValue, key = KEY) =>
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
      })
    const value = JSON.stringify({ name: 'Gal', clientId: 'me' })

    it('renames me here too', () => {
      const { result } = joined()
      changed(value)
      expect(result.current.name).toBe('Gal')
      expect(channel().track).toHaveBeenLastCalledWith({ clientId: 'me', name: 'Gal' })
    })

    it('is ignored for another key, someone else, and a solved game', () => {
      const { result, rerender } = joined()
      changed(value, 'player:s2')
      changed(JSON.stringify({ name: 'Gal', clientId: 'x' }))
      rerender({ solved: true })
      changed(value)
      expect(result.current.name).toBe('Noa')
    })
  })

  describe('cursors', () => {
    const at = (key) => ['cursor', { clientId: 'me', key }]
    const sent = () => channel().send.mock.calls.map(([m]) => [m.event, m.payload])
    const move = (result, key) => act(() => result.current.sendCursor(key))
    const wait = (ms) => act(() => vi.advanceTimersByTime(ms))
    const hear = (clientId, key) => act(() => channel().broadcast('cursor', { clientId, key }))

    beforeEach(() => vi.useFakeTimers())

    it('says nothing while alone or before joining', () => {
      put(KEY, { name: 'Noa', clientId: 'me' })
      const { result } = mount()
      move(result, '0,1')
      join()
      move(result, '0,2')
      expect(sent()).toEqual([])
    })

    it('sends at most one move per CURSOR_MS, with the latest cell', () => {
      const { result } = joined()
      sync(['a', 'Dana'])
      move(result, '0,1')
      move(result, '0,1')
      move(result, '0,2')
      move(result, '0,3')
      expect(sent()).toEqual([at('0,1')])
      wait(CURSOR_MS)
      expect(sent()).toEqual([at('0,1'), at('0,3')])
    })

    it('repeats where I am to a newcomer, but not when nobody arrived', () => {
      const { result } = joined()
      move(result, '0,1')
      sync(['a', 'Dana'])
      // The move alone counts towards the throttle, so the repeat waits its turn.
      wait(CURSOR_MS)
      expect(sent()).toEqual([at('0,1')])
      wait(CURSOR_MS)
      sync(['a', 'Dana'])
      expect(sent()).toHaveLength(1)
    })

    it("keeps the others', ignoring mine and invalid ones, until they leave", () => {
      const { result } = joined()
      sync(['a', 'Dana'], ['b', 'Gal'])
      hear('a', '0,1')
      hear('b', '0,2')
      hear('me', '0,3')
      hear('c', 'nonsense')
      expect([...result.current.cursors]).toEqual([
        ['a', '0,1'],
        ['b', '0,2'],
      ])
      sync(['b', 'Gal'])
      expect([...result.current.cursors]).toEqual([['b', '0,2']])
    })

    it("forgets the others' and repeats mine on rejoining", () => {
      const { result } = joined()
      sync(['a', 'Dana'])
      move(result, '0,1')
      hear('a', '0,2')
      wait(CURSOR_MS)
      join()
      expect(result.current.cursors.size).toBe(0)
      expect(sent()).toEqual([at('0,1'), at('0,1')])
    })

    it('stops on unmount: no pending send, and the channel is left', () => {
      const { result, unmount } = joined()
      sync(['a', 'Dana'])
      move(result, '0,1')
      move(result, '0,2')
      const left = channel()
      unmount()
      wait(CURSOR_MS)
      expect(left.send).toHaveBeenCalledTimes(1)
      expect(left.untrack).toHaveBeenCalled()
      expect(server.removeChannel).toHaveBeenCalledWith(left)
      // A late sync or join from the removed channel does nothing.
      left.track.mockClear()
      left.sync([['b', 'Noa']])
      left.status('SUBSCRIBED')
      expect(left.track).not.toHaveBeenCalled()
    })
  })
})
