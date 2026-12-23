// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { prunePlayers, renamedElsewhere } from './usePlayers'

vi.mock('./supabaseClient', () => ({ supabase: {} }))

afterEach(() => {
  localStorage.clear()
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
