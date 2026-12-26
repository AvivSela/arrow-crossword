import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setup } from './sessionWriterHarness.js'
import * as q from './writeQueue.js'
import { applyWrite, cellRequest } from './solverState.js'

const state = (over = {}) => ({ filled_cells: {}, completed_at: null, ...over })
const reveal = (queue, confirmed) => q.enqueueLetter(queue, confirmed, '0,1', 'ש', false, false, true)
const recorded = state({ filled_cells: { '0,1': 'ש' }, revealed_cells: { '0,1': true } })

describe('a revealed letter in the write queue', () => {
  it('is sent as reveal_cell and shows as recorded at once', () => {
    const queue = reveal(q.emptyQueue(), state())
    expect(q.overlay(queue, state())).toMatchObject(recorded)
    expect(q.nextRequests(queue, state()).requests[0].rpc).toBe('reveal_cell')
  })

  it('leaves a recorded letter alone under set_cell', () => {
    expect(applyWrite(recorded, cellRequest('set_cell', '0,1', '')).filled_cells).toEqual({ '0,1': 'ש' })
  })

  // The queue after its write failed and a retry round read `read`.
  const retried = (queue, read) => {
    const sent = q.nextRequests(queue, state())
    const failed = q.settle(sent.queue, state(), sent.requests[0], 'transient').queue
    return q.reconcile(q.beginRead(failed), read)
  }

  it('is sent again when the same letter was only typed', () => {
    const { queue } = retried(reveal(q.emptyQueue(), state()), state({ filled_cells: { '0,1': 'ש' } }))
    expect(q.nextRequests(queue, state()).requests[0].rpc).toBe('reveal_cell')
  })

  it('is done once the cell is recorded', () => {
    expect(retried(reveal(q.emptyQueue(), state()), recorded).queue.letters).toEqual({})
  })

  it('asks for a read when the same letter, typed, arrived while it was out', () => {
    const sent = q.nextRequests(reveal(q.emptyQueue(), state()), state())
    const typed = state({ filled_cells: { '0,1': 'ש' } })
    const crossed = q.observe(sent.queue, state(), typed)
    expect(q.needsRead(q.settle(crossed, typed, sent.requests[0], 'ok').queue)).toBe(true)
  })

  it('gives up a letter the database locked out, and asks for a read', () => {
    const sent = q.nextRequests(q.enqueueLetter(q.emptyQueue(), state(), '0,1', 'ת'), state())
    const { queue, confirmed } = q.settle(sent.queue, state(), sent.requests[0], 'locked')
    expect(queue.letters).toEqual({})
    expect(confirmed.filled_cells).toEqual({})
    expect(q.needsRead(queue)).toBe(true)
  })

  it('keeps a newer letter over one the database locked out', () => {
    const sent = q.nextRequests(q.enqueueLetter(q.emptyQueue(), state(), '0,1', 'ת'), state())
    const newer = q.enqueueLetter(sent.queue, state(), '0,1', 'ש')
    expect(q.settle(newer, state(), sent.requests[0], 'locked').queue.letters['0,1'].pen).toBe('ש')
  })

  it('wins over a failed typed letter, which is reported as lost', () => {
    const typed = q.enqueueLetter(q.emptyQueue(), state(), '0,1', 'ת')
    const { queue, lost } = retried(typed, recorded)
    expect(queue.letters).toEqual({})
    expect(lost).toEqual([{ key: '0,1', letter: 'ת', pencil: false }])
  })
})

describe('the writer revealing a letter', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends reveal_cell', () => {
    const s = setup()
    s.writer.revealLetter('0,1', 'ש')
    expect(s.took()).toEqual(['reveal_cell 0,1 ש'])
  })

  it('reads the row when set_cell answers that the cell is revealed', async () => {
    const s = setup()
    s.writer.writeLetter('0,1', 'ת')
    s.took()
    await s.answer('set_cell', { error: { code: 'PT409', message: 'cell is revealed' }, status: 409 })
    expect(s.took()).toEqual(['get_session'])
    await s.read({ ...recorded, revision: 2 })
    expect(s.view().cells.filled_cells).toEqual({ '0,1': 'ש' })
  })

  it('does nothing before the session has loaded or once it is finished', () => {
    const early = setup(null)
    early.writer.revealLetter('0,1', 'ש')
    const over = setup({ completed_at: 'then' })
    over.writer.revealLetter('0,1', 'ש')
    expect([...early.took(), ...over.took()]).toEqual([])
  })
})
