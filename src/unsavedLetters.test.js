// @vitest-environment jsdom
// Letters kept across a reload, on their own and through a session writer.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { pruneUnsaved, unsavedLetters } from './unsavedLetters.js'
import { setup, DOWN } from './sessionWriterHarness.js'
import { A, B, server, done } from './writeQueueHarness.js'

const KEY = 'solver:unsaved:s1'
const DAY = 24 * 60 * 60 * 1000
const stored = () => JSON.parse(localStorage.getItem(KEY))?.cells ?? null
const intent = (pen, over) => ({ pen, base: '/', seen: [], failed: false, held: false, ...over })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.clear()
})

// A page that types `א` offline, then another that opens the same session.
async function reload(row = {}) {
  const before = setup({}, { kept: unsavedLetters('s1') })
  before.writer.writeLetter(A, 'א')
  await before.answer('set_cell', DOWN)
  const after = setup(null, { kept: unsavedLetters('s1') })
  after.writer.receive(server(row))
  return after
}

describe('a writer after a reload', () => {
  it('shows the kept letter as unsaved, reads, then sends it and forgets it', async () => {
    const s = await reload()
    expect(s.view()).toMatchObject({ pendingCells: [A], warning: true })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    expect(s.took()).toEqual(['get_session'])
    await s.read()
    expect(s.took()).toEqual(['set_cell 0,0 א'])
    await s.ok('set_cell')
    expect(stored()).toBeNull()
    expect(s.view()).toMatchObject({ pendingCells: [], warning: false, notices: [] })
  })

  it('leaves a mark on a letter that had landed before the reload', async () => {
    const row = { filled_cells: { [A]: 'א' }, checked_cells: { [A]: true }, revision: 2 }
    const s = await reload(row)
    await s.read(row)
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().cells.checked_cells).toEqual({ [A]: true })
    expect(stored()).toBeNull()
  })

  it("keeps a friend's change to the cell, and says so", async () => {
    const row = { filled_cells: { [A]: 'ב' }, revision: 2 }
    const s = await reload(row)
    await s.read(row)
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'ב' })
    expect(s.view().notices).toEqual(['overwritten'])
    expect(stored()).toBeNull()
  })

  it('drops the letter of a session finished meanwhile, and says so', async () => {
    const row = done({ revision: 2 })
    const s = await reload(row)
    await s.answer('get_session', { data: row, error: null, status: 200 })
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().notices).toEqual(['finished'])
    expect(stored()).toBeNull()
  })

  it('takes a later state without restoring again', async () => {
    const s = await reload()
    await s.read()
    await s.ok('set_cell')
    localStorage.setItem(KEY, JSON.stringify({ cells: { [B]: intent('ג') }, saved: Date.now() }))
    s.writer.receive(server({ revision: 9 }))
    expect(s.view().pendingCells).toEqual([])
  })

  it('forgets a letter the server refuses', async () => {
    const s = setup({}, { kept: unsavedLetters('s1') })
    s.writer.writeLetter(A, 'א')
    expect(stored()).toEqual({ [A]: { pen: 'א', base: '/', seen: ['א/'] } })
    await s.answer('set_cell', { error: { code: 'P0001', message: 'no' }, status: 400 })
    expect(stored()).toBeNull()
  })

  it('works with storage blocked', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked')
      })
    }
    const s = await reload()
    expect(s.view().cells.filled_cells).toEqual({})
    expect(s.took()).toEqual([])
    s.writer.writeLetter(A, 'א')
    await s.ok('set_cell')
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
  })
})

describe('two tabs on one session', () => {
  it('each writes and removes only its own cells', () => {
    const one = unsavedLetters('s1')
    const two = unsavedLetters('s1')
    one.save({ [A]: intent('א') })
    two.save({ [B]: intent('ב') })
    expect(Object.keys(stored())).toEqual([A, B])
    one.save({})
    expect(Object.keys(stored())).toEqual([B])
  })

  it('leaves a cell the other tab has written since', () => {
    const one = unsavedLetters('s1')
    const two = unsavedLetters('s1')
    one.save({ [A]: intent('א') })
    two.save({ [A]: intent('ב') })
    one.save({})
    expect(stored()[A].pen).toBe('ב')
  })
})

describe('stored entries', () => {
  it('ignores what it cannot read', () => {
    for (const raw of ['{', 'null', '{"cells":{"0,0":{"pen":1,"base":"/","seen":[]}}}', '{"cells":{"0,0":null}}']) {
      localStorage.setItem(KEY, raw)
      expect(unsavedLetters('s1').load()).toBeNull()
    }
  })

  it('are removed 90 days after the last change', () => {
    unsavedLetters('s1').save({ [A]: intent('א') })
    localStorage.setItem('other', 'x')
    pruneUnsaved(Date.now() + 90 * DAY)
    expect(stored()).not.toBeNull()
    pruneUnsaved(Date.now() + 90 * DAY + 1)
    expect(stored()).toBeNull()
    expect(localStorage.getItem('other')).toBe('x')
  })

  it('does not throw while pruning blocked storage', () => {
    unsavedLetters('s1').save({ [A]: intent('א') })
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => pruneUnsaved(Date.now())).not.toThrow()
  })
})
