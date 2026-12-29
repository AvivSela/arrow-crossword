import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  MAX_CLASH_RENAMES,
  MAX_NAME,
  MAX_PLAYERS,
  initial,
  loses,
  nameError,
  parseIdentity,
  pickFree,
  pickSlots,
  SLOTS,
  resolveClash,
  roster,
} from './playerIdentity'

describe('parseIdentity', () => {
  it('reads the current format', () => {
    expect(parseIdentity(JSON.stringify({ name: 'דנה', clientId: 'c1' }))).toEqual({ name: 'דנה', clientId: 'c1' })
  })

  it('reads the older { n, clientId } format, keeping the number as the name', () => {
    expect(parseIdentity(JSON.stringify({ n: 7, clientId: 'c1' }))).toEqual({ name: '7', clientId: 'c1' })
  })

  it('reads the oldest format, a bare number, with no clientId', () => {
    expect(parseIdentity('42')).toEqual({ name: '42', clientId: null })
  })

  it('cleans spaces and drops an invalid name', () => {
    expect(parseIdentity(JSON.stringify({ name: '  Dana   K ', clientId: 'c' })).name).toBe('Dana K')
    expect(parseIdentity(JSON.stringify({ name: 'a!', clientId: 'c' })).name).toBeNull()
    expect(parseIdentity(JSON.stringify({ name: 'x'.repeat(MAX_NAME + 1), clientId: 'c' })).name).toBeNull()
  })

  it('gives nulls for nothing stored, corrupt or unrelated JSON', () => {
    const none = { name: null, clientId: null }
    expect(parseIdentity(null)).toEqual(none)
    expect(parseIdentity('{oops')).toEqual(none)
    expect(parseIdentity('null')).toEqual(none)
    expect(parseIdentity('"text"')).toEqual(none)
  })
})

describe('loses (the clash tie-break)', () => {
  const a = 'aaa'
  const b = 'bbb'

  it('makes exactly one of two clients with the same name give it up', () => {
    expect(loses('Dana', b, [{ clientId: a, name: 'Dana' }])).toBe(true)
    expect(loses('Dana', a, [{ clientId: b, name: 'Dana' }])).toBe(false)
  })

  it('compares names ignoring case and spacing', () => {
    expect(loses('dana', b, [{ clientId: a, name: ' DANA ' }])).toBe(true)
  })

  it('does nothing without a name, without a clash, or against a different name', () => {
    expect(loses(null, b, [{ clientId: a, name: 'Dana' }])).toBe(false)
    expect(loses('Dana', b, [])).toBe(false)
    expect(loses('Dana', b, [{ clientId: a, name: 'Ron' }])).toBe(false)
  })
})

describe('nameError', () => {
  const others = [{ clientId: 'x', name: 'Ron' }]

  it('accepts a valid free name, and my own name in another case', () => {
    expect(nameError('Dana', '7', others)).toBeNull()
    expect(nameError('דנה 2', '7', others)).toBeNull()
    expect(nameError('RON', 'ron', [])).toBeNull()
  })

  it('rejects an empty name', () => {
    expect(nameError('', '7', others)).toBe('empty')
    expect(nameError('   ', '7', others)).toBe('empty')
    expect(nameError(null, '7', others)).toBe('empty')
  })

  it('rejects a name over the limit, and accepts exactly the limit', () => {
    expect(nameError('x'.repeat(MAX_NAME + 1), '7', others)).toBe('long')
    expect(nameError('x'.repeat(MAX_NAME), '7', others)).toBeNull()
  })

  it('rejects characters other than letters, digits and spaces', () => {
    expect(nameError('a!', '7', others)).toBe('invalid')
    expect(nameError('a_b', '7', others)).toBe('invalid')
  })

  it('rejects a name another player holds, ignoring case and spacing', () => {
    expect(nameError('ron', '7', others)).toBe('taken')
    expect(nameError(' Ron  ', '7', others)).toBe('taken')
  })
})

describe('pickFree', () => {
  it('avoids the taken numbers', () => {
    const taken = new Set(Array.from({ length: 98 }, (_, i) => String(i + 1)))
    expect(pickFree(taken)).toBe('99')
  })

  it('says so when every number is taken', () => {
    const taken = new Set(Array.from({ length: 99 }, (_, i) => String(i + 1)))
    expect(pickFree(taken)).toBeNull()
  })
})

describe('resolveClash', () => {
  const holder = (name) => [{ clientId: 'aaa', name }]

  it('renames exactly one of two players with the same name, to a free number', () => {
    const next = resolveClash('5', 'bbb', holder('5'), 0)
    expect(next).not.toBeNull()
    expect(next).not.toBe('5')
    expect(resolveClash('5', 'aaa', [{ clientId: 'bbb', name: '5' }], 0)).toBeNull()
  })

  it('keeps the name when no number is free', () => {
    const others = Array.from({ length: 99 }, (_, i) => ({ clientId: 'aaa', name: String(i + 1) }))
    expect(resolveClash('5', 'bbb', others, 0)).toBeNull()
  })

  it('stops renaming when the clash follows every new name', () => {
    let mine = 'Dana'
    let used = 0
    for (let round = 0; round < 10; round++) {
      const next = resolveClash(mine, 'bbb', holder(mine), used)
      if (next == null) continue
      mine = next
      used += 1
    }
    expect(used).toBe(MAX_CLASH_RENAMES)
  })
})

describe('roster', () => {
  const state = (...metas) => Object.fromEntries(metas.map((m, i) => [`k${i}`, [m]]))

  it('lists the others once each, sorted by name', () => {
    const others = roster(
      state(
        { clientId: 'c2', name: 'רון' },
        { clientId: 'c1', name: 'דנה' },
        { clientId: 'c2', name: 'רון' },
        { clientId: 'me', name: 'אני' }
      ),
      'me'
    )
    expect(others).toEqual([
      { clientId: 'c1', name: 'דנה' },
      { clientId: 'c2', name: 'רון' },
    ])
  })

  it('returns at most MAX_PLAYERS players', () => {
    const many = Array.from({ length: MAX_PLAYERS + 5 }, (_, i) => ({ clientId: `c${i}`, name: 'דנה' }))
    expect(roster(state(...many), 'me')).toHaveLength(MAX_PLAYERS)
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['a number', 7],
    ['an object that cannot be made text', { toString: 0, valueOf: 0 }],
  ])('drops a player whose clientId is %s', (_, clientId) => {
    expect(roster(state({ clientId, name: 'דנה' }), 'me')).toEqual([])
  })

  it.each([
    ['a bidi override', 'a\u202Eb'],
    ['a direction mark', 'a\u200Fb'],
    ['a control character', 'a\u0001b'],
    ['markup', '<img>'],
    ['too long', 'a'.repeat(MAX_NAME + 1)],
    ['empty', ''],
    ['a number', 7],
    ['an object', { name: 'x' }],
    ['missing', undefined],
  ])('drops a name that is %s', (_, name) => {
    expect(roster(state({ clientId: 'c1', name }), 'me')).toEqual([])
  })
})

describe('pickSlots', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => `player-${String(i).padStart(2, '0')}`)

  it('gives ten players different colours, whatever order they are listed in', () => {
    const slots = pickSlots(ids(10))
    expect(new Set(slots.values()).size).toBe(10)
    expect([...slots]).toEqual([...pickSlots(ids(10).reverse())])
  })

  it('repeats colours after ten and counts a client once', () => {
    const slots = pickSlots([...ids(11), 'player-00'])
    expect(slots.size).toBe(11)
    expect(slots.get('player-10')).toBe(slots.get('player-00'))
  })

  it('has a style for every colour', () => {
    const css = readFileSync(new URL('./solver.css', import.meta.url), 'utf8')
    for (const slot of SLOTS) {
      expect(css).toContain(`.sv-chip--${slot},\n.sv-peer--${slot} {\n  --slot: var(--${slot});`)
    }
  })
})

describe('initial', () => {
  it('is the number, or the first character of a name', () => {
    expect([initial('7'), initial('42'), initial('1234'), initial('דנה'), initial('Noa')]).toEqual([
      '7',
      '42',
      '12',
      'ד',
      'N',
    ])
  })
})
