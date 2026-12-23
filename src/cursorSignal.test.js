import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { peersByCell, readCursor, throttle, withCursor } from './cursorSignal'
import { MAX_PLAYERS } from './playerIdentity'

describe('readCursor', () => {
  it('accepts a cell key or null from a named client', () => {
    expect(readCursor({ clientId: 'a', key: '0,12' })).toEqual({ clientId: 'a', key: '0,12' })
    expect(readCursor({ clientId: 'a', key: null, extra: 1 })).toEqual({ clientId: 'a', key: null })
  })

  it('refuses anything else', () => {
    for (const payload of [
      undefined,
      'a',
      { key: '0,1' },
      { clientId: '', key: '0,1' },
      { clientId: 7, key: '0,1' },
      { clientId: 'a'.repeat(65), key: '0,1' },
      { clientId: 'a' },
      { clientId: 'a', key: '1000,1' },
      { clientId: 'a', key: ['0,1'] },
    ]) {
      expect(readCursor(payload)).toBeNull()
    }
  })
})

describe('withCursor', () => {
  it('sets, moves and removes a cursor without changing the map it was given', () => {
    const one = withCursor(new Map(), { clientId: 'a', key: '0,1' })
    const moved = withCursor(one, { clientId: 'a', key: '0,2' })
    expect([...one]).toEqual([['a', '0,1']])
    expect(withCursor(one, { clientId: 'a', key: '0,1' })).toBe(one)
    expect([...moved]).toEqual([['a', '0,2']])
    expect([...withCursor(moved, { clientId: 'a', key: null })]).toEqual([])
  })

  it('drops the one that moved longest ago when there are too many', () => {
    let map = new Map()
    for (let i = 0; i < MAX_PLAYERS; i++) map = withCursor(map, { clientId: `p${i}`, key: '0,0' })
    map = withCursor(map, { clientId: 'p0', key: '0,1' }) // p0 moved last
    map = withCursor(map, { clientId: 'new', key: '0,0' })
    expect(map.size).toBe(MAX_PLAYERS)
    expect([map.has('p0'), map.has('p1'), map.has('new')]).toEqual([true, false, true])
  })
})

describe('peersByCell', () => {
  it('groups the players who have a cursor by their cell', () => {
    const others = [
      { clientId: 'a', name: 'Dana' },
      { clientId: 'b', name: '42' },
      { clientId: 'c', name: 'Noa' },
    ]
    const cursors = new Map([
      ['a', '0,1'],
      ['b', '0,1'],
      ['gone', '0,2'],
    ])
    const slots = new Map([
      ['a', 'sky'],
      ['b', 'pink'],
    ])
    expect([...peersByCell(others, cursors, slots)]).toEqual([
      [
        '0,1',
        [
          { clientId: 'a', name: 'Dana', mark: 'D', slot: 'sky' },
          { clientId: 'b', name: '42', mark: '42', slot: 'pink' },
        ],
      ],
    ])
  })
})

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('runs at once, then once more when the time is up however often it was called', () => {
    const fn = vi.fn()
    const call = throttle(fn, 200)
    call()
    call()
    call()
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(199)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(2)
    call()
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('can be cancelled', () => {
    const fn = vi.fn()
    const call = throttle(fn, 200)
    call()
    call()
    call.cancel()
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
