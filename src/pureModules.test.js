// Pure helpers: clue bank rules, section colours, Supabase error handling, cx.

import { describe, it, expect, vi } from 'vitest'
import {
  checkClue,
  checkAnswer,
  checkClueInput,
  filterClues,
  pairKey,
  MAX_CLUE_LENGTH,
  MAX_ANSWER_LENGTH,
} from './clueBankRules.js'
import en from './copy/author.en.js'
import he from './copy/author.he.js'
import { sectionFor } from './sectionColor.js'
import { isBoardLimit, watchWrite } from './supabaseErrors.js'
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
  it('rejects empty', () => expect(checkAnswer().error).toBeTruthy())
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

describe('filterClues / pairKey', () => {
  const rows = [
    { clue: 'Sun', answer: 'שמש' },
    { clue: 'Moon', answer: 'ירח' },
  ]
  it('returns all rows for a blank query', () => expect(filterClues(rows, '  ')).toBe(rows))
  it('matches clue case-insensitively', () => expect(filterClues(rows, ' sUn ')).toEqual([rows[0]]))
  it('matches answer', () => expect(filterClues(rows, 'ירח')).toEqual([rows[1]]))
  it('returns nothing for no match', () => expect(filterClues(rows, 'zzz')).toEqual([]))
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
