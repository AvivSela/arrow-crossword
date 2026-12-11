// Pure helpers: clue bank rules, section colours, Supabase error handling, cx.

import { describe, it, expect, vi } from 'vitest'
import {
  checkClue,
  checkAnswer,
  checkClueInput,
  filterClues,
  offerClues,
  slotCounts,
  lastUsedById,
  nextActive,
  pairKey,
  MAX_CLUE_LENGTH,
  MAX_ANSWER_LENGTH,
} from './clueBankRules.js'
import en from './copy/author.en.js'
import he from './copy/author.he.js'
import { sectionFor } from './sectionColor.js'
import { isBoardLimit, isPermanentWrite, watchWrite } from './supabaseErrors.js'
import { cx } from './cx.js'

describe('checkClue', () => {
  it('trims and accepts', () => expect(checkClue('  רמז ')).toEqual({ value: 'רמז' }))
  it('rejects empty and missing', () => {
    expect(checkClue('   ').error).toBeTruthy()
    expect(checkClue().error).toBeTruthy()
  })
  it('enforces the length limit', () => {
    expect(checkClue('א'.repeat(MAX_CLUE_LENGTH)).value).toBeTruthy()
    expect(checkClue('א'.repeat(MAX_CLUE_LENGTH + 1)).error).toBeTruthy()
  })
  it('rejects control and bidi-override characters', () => {
    expect(checkClue('רמז\u0007').error).toBeTruthy()
    expect(checkClue('רמז‮').error).toBeTruthy()
  })
})

describe('checkAnswer', () => {
  it('trims and accepts Hebrew', () => expect(checkAnswer(' שמש ')).toEqual({ value: 'שמש' }))
  it('accepts a single letter', () => expect(checkAnswer('א')).toEqual({ value: 'א' }))
  it('rejects empty', () => expect(checkAnswer().error).toBeTruthy())
  it('limits clues to 200 characters and answers to 30 letters', () =>
    expect([MAX_CLUE_LENGTH, MAX_ANSWER_LENGTH]).toEqual([200, 30]))
  it('enforces the length limit', () => {
    expect(checkAnswer('א'.repeat(MAX_ANSWER_LENGTH)).value).toBeTruthy()
    expect(checkAnswer('א'.repeat(MAX_ANSWER_LENGTH + 1)).error).toBeTruthy()
  })
  it('keeps single spaces between words', () => {
    expect(checkAnswer('  תפוח \u00a0  עץ ')).toEqual({ value: 'תפוח עץ' })
  })
  it('counts letters, not spaces, toward the limit', () => {
    const words = Array(MAX_ANSWER_LENGTH).fill('א').join(' ')
    expect(checkAnswer(words).value).toBe(words)
    expect(checkAnswer(`${words} א`).reason).toBe('answerTooLong')
  })
  it('rejects non-Hebrew and digits', () => {
    for (const a of ['abc', 'שמ1', 'של-ום']) expect(checkAnswer(a).error).toBeTruthy()
  })
})

describe('checkClueInput', () => {
  it('returns trimmed clue and answer', () => {
    expect(checkClueInput({ clue: ' רמז ', answer: ' שמש ' })).toEqual({ clue: 'רמז', answer: 'שמש' })
  })
  it('rejects missing fields', () => expect(checkClueInput({}).error).toBeTruthy())
  it('reports the clue error first', () => {
    expect(checkClueInput({ clue: '', answer: 'abc' }).error).toMatch(/clue/i)
  })
  it('reports the answer error when the clue is fine', () => {
    expect(checkClueInput({ clue: 'רמז', answer: '' }).error).toMatch(/answer/i)
  })
})

describe('clue problem reasons', () => {
  const problems = [
    checkClue(''),
    checkClue('א'.repeat(MAX_CLUE_LENGTH + 1)),
    checkClue('רמז\u0007'),
    checkAnswer(''),
    checkAnswer('א'.repeat(MAX_ANSWER_LENGTH + 1)),
    checkAnswer('abc'),
  ]
  it('gives each problem its own code', () => expect(new Set(problems.map((p) => p.reason)).size).toBe(6))
  it('has the same words in the English copy and a Hebrew translation', () => {
    for (const { error, reason } of problems) {
      expect(en.messages[reason]).toBe(error)
      expect(he.messages[reason]).toMatch(/[א-ת]/)
    }
  })
})

describe('offerClues', () => {
  const sun = { clue: 'כוכב', answer: 'שמש' }
  const spaced = { clue: 'צמד', answer: 'אב ג' }
  const long = { clue: 'ברכה', answer: 'שלום' }
  const old = { clue: 'לילה', answer: 'ירח', archived_at: '2026-01-01' }
  const bank = [sun, spaced, long, old]
  const offer = (over) => offerClues(bank, { length: 3, query: '', ...over })

  const entries = (over) => offer(over).shown.map((o) => o.entry)
  const pattern = [null, 'ב', null]

  it('offers unarchived entries by letter count, ignoring spaces', () => {
    expect(entries()).toEqual([sun, spaced])
    expect(offer()).toMatchObject({ total: 2, clashes: 0, empty: null })
  })
  it('offers every length without a path', () => expect(entries({ length: 0 })).toEqual([sun, spaced, long]))
  it('caps the rows but counts them all', () => {
    expect(entries({ limit: 1 })).toEqual([sun])
    expect(offer({ limit: 1 }).total).toBe(2)
  })
  it('hides and counts the entries that clash with the crossings', () => {
    expect(entries({ pattern })).toEqual([spaced])
    expect(offer({ pattern })).toMatchObject({ total: 1, clashes: 1 })
  })
  it('lists clashing entries last when asked, before the cap', () => {
    expect(offer({ pattern, showClashes: true }).shown).toEqual([
      { entry: spaced, fits: true, used: false },
      { entry: sun, fits: false, used: false },
    ])
    expect(entries({ pattern, showClashes: true, limit: 1 })).toEqual([spaced])
  })
  it('flags the entries already on the board', () =>
    expect(offerClues([{ ...sun, id: 's' }], { length: 3, query: '', usedHere: new Set(['s']) }).shown[0].used).toBe(
      true
    ))
  it('says every match clashes', () => expect(offer({ pattern: ['ת', null, null] }).empty).toBe('clash'))
  it('says the bank is empty when only archived entries exist', () =>
    expect(offerClues([old], { length: 3, query: '' }).empty).toBe('bank'))
  it('says nothing fits the length', () => expect(offer({ length: 7, query: 'כוכב' }).empty).toBe('length'))
  it('says nothing matches the query', () => expect(offer({ query: 'zzz' }).empty).toBe('query'))
})

describe('slotCounts', () => {
  const run = (r, n) => Array.from({ length: n }, (_, c) => ({ r, c }))
  const slot = (path, over) => ({ path, snapshot: { clue: '', answer: '' }, ...over })
  const bank = [
    { clue: 'כוכב', answer: 'שמש' },
    { clue: 'צמד', answer: 'אב ג' },
    { clue: 'לילה', answer: 'ירח', archived_at: '2026-01-01' },
  ]

  it('counts the unarchived answers of the slot length, by placement index', () =>
    expect(slotCounts(bank, [slot([]), slot(run(0, 3)), slot(run(1, 5))])).toEqual(
      new Map([
        [1, 2],
        [2, 0],
      ])
    ))
  it('skips linked and half-typed placements', () => {
    const placements = [
      slot(run(0, 3), { clueId: 'c1' }),
      slot(run(1, 3), { snapshot: { clue: 'חצי', answer: '' } }),
      slot(run(2, 3), { snapshot: { clue: '', answer: 'שמ' } }),
      slot(run(3, 3), { snapshot: { clue: ' ', answer: ' ' } }),
    ]
    expect([...slotCounts(bank, placements).keys()]).toEqual([3])
  })
  it('leaves out answers that clash with a crossing letter', () => {
    const crossing = slot([{ r: 0, c: 1 }], { snapshot: { clue: 'אות', answer: 'ב' } })
    expect(slotCounts(bank, [slot(run(0, 3)), crossing]).get(0)).toBe(1)
  })
})

describe('offerClues ranking', () => {
  const entry = (id, created_at) => ({ id, clue: id, answer: 'אבג', created_at })
  const bank = [entry('old', '2026-01-01'), entry('new', '2026-03-01'), entry('mid', '2026-02-01')]
  const order = (over) => offerClues(bank, { length: 3, query: '', ...over }).shown.map((o) => o.entry.id)

  it('puts the newest first', () => expect(order()).toEqual(['new', 'mid', 'old']))
  it('puts recently used before newer, never used entries', () => {
    const lastUsed = new Map([
      ['old', '2026-05-01'],
      ['mid', '2026-04-01'],
    ])
    expect(order({ lastUsed })).toEqual(['old', 'mid', 'new'])
  })
  it('puts entries already on this board after the rest', () =>
    expect(order({ usedHere: new Set(['new']), lastUsed: new Map([['new', '2026-05-01']]) })).toEqual([
      'mid',
      'old',
      'new',
    ]))
  it('keeps the order of equal entries', () =>
    expect(offerClues([entry('a'), entry('b')], { length: 3, query: '' }).shown.map((o) => o.entry.id)).toEqual([
      'a',
      'b',
    ]))
})

describe('lastUsedById', () => {
  const board = (id, updated_at, ...clueIds) => ({ id, updated_at, placements: clueIds.map((clueId) => ({ clueId })) })

  it('takes the newest board holding each clue', () => {
    const boards = [board('a', '2026-01-01', 'x', 'y'), board('b', '2026-02-01', 'x'), board('c', '2025-01-01', 'x')]
    expect(lastUsedById(boards)).toEqual(
      new Map([
        ['x', '2026-02-01'],
        ['y', '2026-01-01'],
      ])
    )
  })
  it('skips pending placements and boards without placements', () =>
    expect(lastUsedById([board('b', '2026-01-01', undefined), { id: 'c' }])).toEqual(new Map()))
})

describe('nextActive', () => {
  const ids = ['a', 'b', 'c']
  it.each([
    [null, 'ArrowDown', 'a'],
    [null, 'ArrowUp', 'c'],
    ['a', 'ArrowDown', 'b'],
    ['c', 'ArrowDown', 'a'],
    ['a', 'ArrowUp', 'c'],
    ['gone', 'ArrowDown', 'a'],
  ])('from %s, %s goes to %s', (from, key, to) => expect(nextActive(ids, from, key)).toBe(to))
  it('has nowhere to go in an empty list', () => expect(nextActive([], null, 'ArrowDown')).toBeNull())
})

describe('filterClues / pairKey', () => {
  const rows = [
    { clue: 'Sun', answer: 'שמש' },
    { clue: 'Moon', answer: 'ירח' },
  ]
  it('returns all rows for a blank query', () => expect(filterClues(rows, '  ')).toBe(rows))
  it('matches clue case-insensitively', () => expect(filterClues(rows, ' sUn ')).toEqual([rows[0]]))
  it('matches answer', () => expect(filterClues(rows, 'ירח')).toEqual([rows[1]]))
  it('matches part of an answer', () => expect(filterClues(rows, 'מש')).toEqual([rows[0]]))
  it('returns nothing for no match', () => expect(filterClues(rows, 'zzz')).toEqual([]))

  const found = (row, query) => filterClues([{ clue: '', answer: '', ...row }], query).length === 1

  it('ignores niqqud on either side', () => {
    expect(found({ clue: 'שָׁלוֹם' }, 'שלום')).toBe(true)
    expect(found({ clue: 'שלום' }, 'שָׁלוֹם')).toBe(true)
  })
  it('matches a presentation form', () => expect(found({ clue: '\uFB2A' }, 'ש')).toBe(true))
  it.each(['ךכ', 'םמ', 'ןנ', 'ףפ', 'ץצ'])('treats the pair %s as one letter', ([final, regular]) => {
    expect(found({ answer: `א${final}` }, `א${regular}`)).toBe(true)
    expect(found({ answer: `א${regular}` }, `א${final}`)).toBe(true)
  })
  it('matches a final letter typed mid-word', () => expect(found({ clue: 'מכתב' }, 'מך')).toBe(true))
  it.each(['אבג', 'אב ג', 'א ב ג'])('ignores answer spaces for %s', (q) =>
    expect(found({ answer: 'אב ג' }, q)).toBe(true)
  )
  it('keeps spaces significant in clues', () => expect(found({ clue: 'אב ג' }, 'אבג')).toBe(false))
  it('treats a maqaf as a space', () => expect(found({ clue: 'בית\u05BEספר' }, 'בית ספר')).toBe(true))
  it('returns the rows themselves for a marks-only query', () => expect(filterClues(rows, '\u05B8')).toBe(rows))
  it('pairKey distinguishes pairs', () => {
    expect(pairKey(rows[0])).not.toBe(pairKey(rows[1]))
    expect(pairKey({ clue: 'a', answer: 'bc' })).not.toBe(pairKey({ clue: 'ab', answer: 'c' }))
  })
})

describe('sectionFor', () => {
  it('uses an explicit known section', () => {
    expect(sectionFor({ id: 'x', section: 'tomato' }).name).toBe('tomato')
    expect(sectionFor({ id: 'x', section: 'sunshine' }).color).toBe('var(--sunshine)')
  })
  it('hashes the id into the pool, deterministically', () => {
    const a = sectionFor({ id: 'board-1' })
    expect(sectionFor({ id: 'board-1' })).toEqual(a)
    expect(['teal', 'sky', 'pink']).toContain(a.name)
  })
  it('ignores unknown sections and prototype keys', () => {
    expect(['teal', 'sky', 'pink']).toContain(sectionFor({ id: 'x', section: 'toString' }).name)
  })
})

describe('isBoardLimit', () => {
  it('matches the quota code', () => expect(isBoardLimit({ code: '54000' })).toBe(true))
  it('matches a board-limit message', () => expect(isBoardLimit({ message: 'Board Limit reached' })).toBe(true))
  it('rejects other errors', () => {
    expect(isBoardLimit({ message: 'boom' })).toBe(false)
    expect(isBoardLimit({})).toBe(false)
  })
})

describe('watchWrite', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0))
  it('calls onOk on success', async () => {
    const onOk = vi.fn()
    const onError = vi.fn()
    watchWrite('w', Promise.resolve({ error: null }), onError, onOk)
    await flush()
    expect(onOk).toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
  it('calls onError for a returned error and logs it', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onError = vi.fn()
    watchWrite('w', Promise.resolve({ error: { message: 'x' } }), onError)
    await flush()
    expect(onError).toHaveBeenCalledWith({ message: 'x' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
  it('calls onError for a rejection, and tolerates missing callbacks', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onError = vi.fn()
    watchWrite('w', Promise.reject(new Error('net')), onError)
    watchWrite('w', Promise.reject(new Error('net')))
    watchWrite('w', Promise.resolve({ error: null }))
    await flush()
    expect(onError).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})

describe('cx', () => {
  it('joins truthy values only', () => expect(cx('a', false, null, undefined, '', 'b')).toBe('a b'))
})

describe('isPermanentWrite', () => {
  const reply = (status, code) => ({ status, error: { code, message: 'boom' } })

  it.each([
    [400, 'P0001'],
    [403, '42501'],
    [409, '23505'],
    [413, '54000'],
    [422, 'PGRST000'],
  ])('is permanent for status %i with code %s', (status, code) => {
    expect(isPermanentWrite(reply(status, code))).toBe(true)
  })

  it.each([
    ['a rejected promise', { error: new TypeError('Failed to fetch') }],
    ['status 0: offline or timed out', reply(0, '')],
    ['2xx with an unparsable body', reply(200, undefined)],
    ['401: expired token', reply(401, 'PGRST301')],
    ['404: function missing during a deploy', reply(404, 'PGRST202')],
    ['408', reply(408, 'X')],
    ['429', reply(429, 'X')],
    ['500', reply(500, 'P0001')],
    ['502', reply(502, 'X')],
    ['503', reply(503, 'PGRST001')],
    ['504', reply(504, 'PGRST003')],
    ['another 4xx with a code', reply(406, 'PGRST116')],
    ['400 without a code', reply(400, undefined)],
    ['403 with an empty code', reply(403, '')],
    ['409 without a code', reply(409, undefined)],
    ['413 without a code: a proxy page', reply(413, undefined)],
    ['422 without a code', reply(422, undefined)],
    ['a rejected status without an error', { status: 400, error: null }],
  ])('is transient for %s', (_row, result) => {
    expect(isPermanentWrite(result)).toBe(false)
  })
})
