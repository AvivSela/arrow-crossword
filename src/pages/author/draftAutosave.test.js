import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDraftAutosave, initialView, releaseBoard } from './draftAutosave'

const draft = (title, placements = []) => ({ id: 'b', title, description: '', rows: 2, cols: 2, cells: [], placements })
const ok = (updated_at = 't1') => ({ data: [{ updated_at }], error: null, status: 200 })
const zeroRows = () => ({ data: [], error: null, status: 200 })
const down = () => ({ data: null, error: { message: 'down' }, status: 503 })
const denied = () => ({ data: null, error: { message: 'expired' }, status: 401 })
const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
// A reply the test sends when it chooses.
function held() {
  let send
  const reply = new Promise((resolve) => (send = resolve))
  return { reply, send }
}

let boards = 0
function setup({ open = true, id = `a${++boards}` } = {}) {
  const transport = {
    save: vi.fn(() => ok()),
    reread: vi.fn(() => ({ data: { title: 'other', updated_at: 't9' }, error: null })),
    readStamp: vi.fn(() => ({ data: { updated_at: 't9' }, error: null })),
  }
  const storage = { keep: vi.fn(() => true), removeConflict: vi.fn() }
  const onState = vi.fn()
  const onAccepted = vi.fn()
  const options = { id, updatedAt: 't0', draft: draft('old'), transport, storage, onState, onAccepted }
  const autosave = createDraftAutosave(options)
  if (open) autosave.open()
  const view = () => onState.mock.lastCall?.[0] ?? initialView(options.draft)
  const revive = vi.fn()
  const edit = (title, placements) => autosave.change(draft(title, placements), revive)
  const sent = () => transport.save.mock.calls.map(([patch, base]) => [patch.title, base])
  return { id, autosave, transport, storage, onState, onAccepted, view, revive, edit, sent }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('change', () => {
  it('stores the draft, revives clues, keeps a copy and saves after the debounce', async () => {
    const s = setup()
    s.edit('a')
    expect(s.autosave.draftRef.current.title).toBe('a')
    expect(s.revive).toHaveBeenCalledOnce()
    expect(s.view()).toMatchObject({ status: 'saving', noCopy: false })
    expect(s.storage.keep).toHaveBeenLastCalledWith(s.autosave.draftRef.current, true, 't0', false)
    await advance(1500)
    expect(s.sent()).toEqual([['a', 't0']])
    expect(s.view().status).toBe('saved')
    expect(s.onAccepted).toHaveBeenCalledOnce()
    expect(s.storage.keep).toHaveBeenLastCalledWith(s.autosave.draftRef.current, false, 't1', false)
  })

  it('is dropped without an owner: before open, and once a new load started', () => {
    const s = setup({ open: false })
    expect(s.edit('a')).toBe(false)
    s.autosave.open()
    expect(s.edit('a')).toBeUndefined()
    releaseBoard(s.id)
    expect(s.edit('b')).toBe(false)
    expect(s.autosave.draftRef.current.title).toBe('a')
  })

  it('reports a copy that could not be written', () => {
    const s = setup()
    s.storage.keep.mockReturnValue(false)
    s.edit('a')
    expect(s.view().noCopy).toBe(true)
  })

  it('does not send a blank title', async () => {
    const s = setup()
    s.edit('  ')
    await advance(1500)
    expect(s.transport.save).not.toHaveBeenCalled()
    expect(s.view()).toMatchObject({ status: 'error', detail: { key: 'titleRequired' } })
  })

  it('keeps the copy dirty while it holds text the row cannot', async () => {
    const s = setup()
    s.edit('a', [{ clueCellPos: { r: 0, c: 0 }, path: [], snapshot: { clue: 'x', answer: '' } }])
    await advance(1500)
    expect(s.storage.keep.mock.lastCall[1]).toBe(true)
  })
})

describe('save replies', () => {
  it('waits for the next edit after a refusal', async () => {
    const s = setup()
    s.transport.save.mockReturnValue({ data: null, error: { message: 'no', code: '23514' }, status: 400 })
    s.edit('a')
    await advance(60000)
    expect(s.transport.save).toHaveBeenCalledOnce()
    expect(s.view().status).toBe('error')
  })

  it('retries, stays retrying through edits, and keeps the 401 warning until a save is accepted', async () => {
    const s = setup()
    s.transport.save.mockReturnValueOnce(denied()).mockReturnValueOnce(down())
    s.edit('a')
    await advance(1500)
    expect(s.view()).toMatchObject({ status: 'retrying', sessionRejected: true })
    await advance(2000)
    expect(s.view().sessionRejected).toBe(true)
    s.edit('b')
    expect(s.view().status).toBe('retrying')
    await advance(1500)
    expect(s.view()).toMatchObject({ status: 'saved', sessionRejected: false })
  })

  it('takes zero rows as saved when the row already holds the draft', async () => {
    const s = setup()
    s.transport.save.mockReturnValue(zeroRows())
    s.transport.reread.mockReturnValue({
      data: { title: 'a', description: '', rows: 2, cols: 2, cells: [], placements: [], updated_at: 't5' },
      error: null,
    })
    s.edit('a')
    await advance(1500)
    expect(s.view().status).toBe('saved')
  })

  it.each([
    ['conflict', { data: { title: 'other' }, error: null }],
    ['conflict', { data: null, error: { message: 'down' } }],
    ['deleted', { data: null, error: null }],
  ])('stops at %s', async (status, now) => {
    const s = setup()
    s.transport.save.mockReturnValue(zeroRows())
    s.transport.reread.mockReturnValue(now)
    s.edit('a')
    await advance(1500)
    expect(s.view().status).toBe(status)
    expect(s.storage.keep).toHaveBeenLastCalledWith(s.autosave.draftRef.current, true, 't0', true)
    s.storage.keep.mockClear()
    s.edit('b')
    s.autosave.online()
    await advance(60000)
    expect(s.transport.save).toHaveBeenCalledOnce()
    expect(s.storage.keep).toHaveBeenCalledTimes(status === 'deleted' ? 0 : 1)
  })

  it('drops the reply once a restored copy held autosave, but notes the 401', async () => {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValue(first.reply)
    s.edit('a')
    await advance(1500)
    s.autosave.holdAt('t3')
    expect(s.autosave.halted.current).toBe(true)
    first.send(denied())
    await advance(60000)
    expect(s.view()).toMatchObject({ status: 'conflict', sessionRejected: true })
    expect(s.transport.save).toHaveBeenCalledOnce()
  })
})

describe('flush', () => {
  it('saves at once, and again for an edit made meanwhile', async () => {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValueOnce(first.reply)
    s.edit('a')
    const done = s.autosave.flush()
    s.edit('b')
    first.send(ok())
    await advance(100)
    expect(await done).toBe(true)
    expect(s.sent()).toEqual([
      ['a', 't0'],
      ['b', 't1'],
    ])
  })

  it('waits out a save in flight', async () => {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValue(first.reply)
    s.edit('a')
    await advance(1500)
    const done = s.autosave.flush()
    first.send(ok())
    await advance(100)
    expect(await done).toBe(true)
    expect(s.transport.save).toHaveBeenCalledOnce()
  })

  it('fails on a failed save, and in conflict', async () => {
    const s = setup()
    s.transport.save.mockReturnValue(down())
    s.edit('a')
    expect(await s.autosave.flush()).toBe(false)
    s.autosave.holdAt('t0')
    expect(await s.autosave.flush()).toBe(false)
  })

  it('gives up on a draft it cannot send', async () => {
    const s = setup()
    s.edit('  ')
    expect(await s.autosave.flush()).toBe(false)
  })
})

describe('overwrite', () => {
  async function inConflict() {
    const s = setup()
    s.transport.save.mockReturnValueOnce(zeroRows())
    s.edit('a')
    await advance(1500)
    return s
  }

  it('saves over the row as it is now and drops the conflict copy', async () => {
    const s = await inConflict()
    expect(await s.autosave.overwrite()).toBe(true)
    await advance()
    expect(s.storage.removeConflict).toHaveBeenCalledOnce()
    expect(s.sent()[1]).toEqual(['a', 't9'])
    expect(s.view().status).toBe('saved')
  })

  it('reports a failed read, and a deleted board', async () => {
    const s = await inConflict()
    s.transport.readStamp.mockReturnValueOnce({ data: null, error: { message: 'down' } })
    expect(await s.autosave.overwrite()).toBe(false)
    expect(s.view()).toMatchObject({ status: 'conflict', overwriteFailed: true })
    s.transport.readStamp.mockReturnValueOnce({ data: null, error: null })
    expect(await s.autosave.overwrite()).toBe(false)
    expect(s.view().status).toBe('deleted')
    expect(s.transport.save).toHaveBeenCalledOnce()
  })
})

describe('closing', () => {
  it('sends what is left once, which the next load waits for', async () => {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValueOnce(first.reply)
    s.edit('a')
    s.autosave.close()
    let loaded = false
    Promise.resolve(releaseBoard(s.id)).then(() => (loaded = true))
    await advance()
    expect(loaded).toBe(false)
    first.send(down())
    await advance(60000)
    expect(loaded).toBe(true)
    expect(s.transport.save).toHaveBeenCalledOnce()
  })

  it("sends a late change at once, and doesn't schedule another after it", async () => {
    const s = setup()
    s.autosave.close()
    await advance()
    const first = held()
    s.transport.save.mockReturnValueOnce(first.reply)
    expect(s.edit('a')).toBeUndefined()
    s.autosave.closed.current = true
    s.autosave.draftRef.current = draft('newer')
    first.send(ok())
    await advance(60000)
    expect(s.transport.save).toHaveBeenCalledOnce()
  })

  it('sends the newer edits as the page is hidden, after the save in flight', async () => {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValueOnce(first.reply)
    s.edit('a')
    await advance(1500)
    s.edit('b')
    s.autosave.hidden()
    first.send(ok())
    await advance(100)
    expect(s.sent()).toEqual([
      ['a', 't0'],
      ['b', 't1'],
    ])
  })
})

describe('an edit during a save in flight', () => {
  async function editedInFlight() {
    const s = setup()
    const first = held()
    s.transport.save.mockReturnValueOnce(first.reply)
    s.edit('a')
    await advance(1500)
    s.edit('b')
    return { ...s, first }
  }

  const once = [
    ['a', 't0'],
    ['b', 't1'],
  ]

  it('is not sent again by the debounce after closing', async () => {
    const s = await editedInFlight()
    s.first.send(ok('t1'))
    await advance()
    s.autosave.close()
    await advance(5000)
    expect(s.sent()).toEqual(once)
  })

  it('is not sent again by the debounce after a flush', async () => {
    const s = await editedInFlight()
    s.first.send(ok('t1'))
    await advance()
    expect(await s.autosave.flush()).toBe(true)
    await advance(5000)
    expect(s.sent()).toEqual(once)
  })

  it('waits for the retry backoff if that save fails', async () => {
    const s = await editedInFlight()
    s.first.send(down())
    await advance(1999)
    expect(s.transport.save).toHaveBeenCalledOnce()
    await advance(1)
    expect(s.transport.save).toHaveBeenCalledTimes(2)
  })
})
