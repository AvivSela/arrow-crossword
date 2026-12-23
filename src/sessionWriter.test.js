// The session writer: sending, the confirmed state, time limits and retry rounds.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setup, OK, DOWN, BUSY } from './sessionWriterHarness.js'
import { A, B, server, done } from './writeQueueHarness.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('before the session has loaded', () => {
  it('is not ready and ignores writes', () => {
    const s = setup(null)
    expect(s.view().ready).toBe(false)
    s.writer.writeLetter(A, 'א')
    s.writer.check([A], [A])
    s.writer.kick()
    expect(s.took()).toEqual([])
  })
  it('takes a dismissal or the solved test early', () => {
    const s = setup(null)
    s.writer.setSolvedTest(() => true)
    s.writer.dismiss('rejected')
    expect(s.view()).toMatchObject({ ready: false, solved: false })
    expect(s.took()).toEqual([])
  })
  it('applies the first state whatever its revision', () => {
    const s = setup(null)
    s.writer.receive({ filled_cells: { [A]: 'א' }, completed_at: null, revision: 0 })
    expect(s.view().ready).toBe(true)
    expect(s.view().cells).toMatchObject({ filled_cells: { [A]: 'א' }, pencil_cells: {}, checked_cells: {} })
  })
})

describe('a session deleted on the server', () => {
  it('is reported as gone when a read finds no row, not when the read fails', async () => {
    const s = setup()
    s.writer.refresh()
    await s.down('get_session')
    expect(s.view().gone).toBe(false)
    await s.wait(1000)
    await s.answer('get_session', { data: null, error: null, status: 200 })
    expect(s.view().gone).toBe(true)
  })
})

describe('a server that limits writes', () => {
  it('keeps the letter, says it is throttled, and retries until it is saved', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.answer('set_cell', BUSY)
    expect(s.view()).toMatchObject({ warning: true, throttled: true, notices: [] })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    await s.wait(1000)
    await s.read()
    await s.ok('set_cell')
    expect(s.view()).toMatchObject({ warning: false, throttled: false })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
  })
  it('does not call an ordinary failure throttling', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.down('set_cell')
    expect(s.view()).toMatchObject({ warning: true, throttled: false })
  })
})

describe('sending', () => {
  it('shows a write at once and keeps it after success, with no broadcast', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    expect(s.took()).toEqual(['set_cell 0,0 א'])
    await s.ok('set_cell')
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    expect(s.view().warning).toBe(false)
    expect(s.took()).toEqual([])
  })
  it('keeps one request per cell, and different cells concurrent', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.writeLetter(A, 'ב')
    s.writer.writeLetter(A, 'ג')
    s.writer.writeLetter(B, 'ד')
    expect(s.took()).toEqual(['set_cell 0,0 א', 'set_cell 0,1 ד'])
    await s.ok('set_cell')
    expect(s.took()).toEqual(['set_cell 0,0 ג'])
  })
  it('sends a pencil letter', () => {
    const s = setup()
    s.writer.writeLetter(A, 'א', true)
    expect(s.view().cells.pencil_cells).toEqual({ [A]: 'א' })
    expect(s.took()).toEqual(['set_pencil_cell 0,0 א'])
  })
  it('sends checks, and marks the wrong cells at once', async () => {
    const s = setup({ filled_cells: { [A]: 'א' } })
    s.writer.check([A], [A])
    expect(s.view().cells.checked_cells).toEqual({ [A]: true })
    expect(s.took()).toEqual(['set_checked_cells'])
    await s.ok('set_checked_cells')
    expect(s.view().cells.checked_cells).toEqual({ [A]: true })
  })
  it('rolls back a rejected letter with a notice that stays until dismissed', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.refuse('set_cell')
    expect(s.view().cells.filled_cells).toEqual({})
    expect(s.view().notices).toEqual(['rejected'])
    expect(s.view().warning).toBe(false)
    expect(s.log).toHaveBeenCalledWith('set_cell failed', expect.objectContaining({ code: 'P0001' }))
    s.writer.writeLetter(A, 'ב')
    await s.refuse('set_cell')
    expect(s.view().notices).toEqual(['rejected'])
    s.writer.dismiss('rejected')
    expect(s.view().notices).toEqual([])
  })
  it('drops a rejected check clear and logs it', async () => {
    const s = setup({ filled_cells: { [A]: 'א' }, checked_cells: { [A]: true } })
    s.writer.check([A], [])
    await s.refuse('set_checked_cells')
    expect(s.view()).toMatchObject({ warning: false, notices: [] })
    expect(s.log).toHaveBeenCalled()
    await s.wait(60_000)
    expect(s.took()).toEqual(['set_checked_cells'])
  })
})

describe('subscribe and snapshot', () => {
  it('gives the same snapshot until something changes, and tells subscribers', () => {
    const s = setup()
    const heard = vi.fn()
    const stop = s.writer.subscribe(heard)
    const first = s.view()
    expect(s.view()).toBe(first)
    s.writer.writeLetter(A, 'א')
    expect(heard).toHaveBeenCalled()
    expect(s.view()).not.toBe(first)
    heard.mockClear()
    stop()
    s.writer.writeLetter(B, 'ב')
    expect(heard).not.toHaveBeenCalled()
  })
})

describe('the revision guard', () => {
  it.each([1, 2])('ignores a state of revision %i once revision 2 is shown', (revision) => {
    const s = setup()
    s.writer.receive(server({ revision: 2, filled_cells: { [A]: 'א' } }))
    const shown = s.view()
    s.writer.receive(server({ revision, filled_cells: { [A]: 'ת' } }))
    expect(s.view()).toBe(shown)
  })
  it('keeps a folded letter when a read that started before it returns', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.ok('set_cell')
    s.writer.receive(server())
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
  })
  it('applies a greater revision', () => {
    const s = setup()
    s.writer.receive(server({ revision: 2, filled_cells: { [A]: 'ת' } }))
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'ת' })
  })
})

describe('the time limit', () => {
  it('fails and aborts a write after 10 s, and ignores the late reply', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    const sent = s.open('set_cell')
    await s.wait(9999)
    expect(sent.signal.aborted).toBe(false)
    expect(s.view().warning).toBe(false)
    await s.wait(1)
    expect(sent.signal.aborted).toBe(true)
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [A] })
    sent.resolve(OK)
    await s.wait(0)
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [A] })
  })
  it('fails a read after 10 s, writes nothing and ignores the late reply', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.down('set_cell')
    await s.wait(1000)
    s.took()
    const read = s.open('get_session')
    await s.wait(10_000)
    expect(read.signal.aborted).toBe(true)
    read.resolve({ data: server({ revision: 5, filled_cells: { [A]: 'ת' } }), error: null, status: 200 })
    await s.wait(0)
    expect(s.view()).toMatchObject({ pendingCells: [A], notices: [] })
    expect(s.took()).toEqual([])
    await s.wait(2000)
    expect(s.took()).toEqual(['get_session'])
  })
  it.each(['rejects', 'throws'])('treats a transport that %s as transient', async (how) => {
    const write = () => {
      if (how === 'throws') throw new Error('x')
      return Promise.reject(new Error('x'))
    }
    const s = setup({}, { transport: { read: write, write } })
    s.writer.writeLetter(A, 'א')
    await s.wait(0)
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [A], notices: [] })
  })
  it('logs to the console unless told otherwise', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = setup({}, { log: undefined })
    s.writer.writeLetter(A, 'א')
    await s.down('set_cell')
    expect(error).toHaveBeenCalledWith('set_cell failed', DOWN.error)
    error.mockRestore()
  })
  it('takes injected timers', () => {
    const timers = { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() }
    const s = setup({}, { timers })
    s.writer.writeLetter(A, 'א')
    expect(timers.setTimeout).toHaveBeenCalledWith(expect.any(Function), 10_000)
  })
})

// A writer whose write to A has failed.
const failed = async (initial) => {
  const s = setup(initial)
  s.writer.writeLetter(A, 'א')
  await s.down('set_cell')
  s.took()
  return s
}

describe('retry rounds', () => {
  const quietFor = async (s, ms) => {
    await s.wait(ms - 1)
    expect(s.took()).toEqual([])
    await s.wait(1)
    expect(s.took()).toEqual(['get_session'])
  }

  it('reads first, then writes, and clears the warning on success', async () => {
    const s = await failed()
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [A] })
    await quietFor(s, 1000)
    await s.read()
    expect(s.took()).toEqual(['set_cell 0,0 א'])
    expect(s.view().warning).toBe(true)
    await s.ok('set_cell')
    expect(s.view()).toMatchObject({ warning: false, pendingCells: [] })
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('backs off 1, 2, 4, 8, 16, then every 30 s while the read fails', async () => {
    const s = await failed()
    for (const seconds of [1, 2, 4, 8, 16, 30, 30]) {
      await quietFor(s, seconds * 1000)
      await s.down('get_session')
    }
  })
  it('backs off the same way while reads work and the write keeps failing', async () => {
    const s = await failed()
    for (const seconds of [1, 2, 4]) {
      await quietFor(s, seconds * 1000)
      await s.read()
      await s.down('set_cell')
      s.took()
    }
  })
  it('starts over at 1 s once everything is saved', async () => {
    const s = await failed()
    await quietFor(s, 1000)
    await s.down('get_session')
    await quietFor(s, 2000)
    await s.read()
    await s.ok('set_cell')
    s.writer.writeLetter(B, 'ב')
    await s.down('set_cell')
    s.took()
    await quietFor(s, 1000)
  })
  it('uses one timer for several failures', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.writeLetter(B, 'ב')
    await s.down('set_cell')
    await s.down('set_cell')
    s.took()
    await s.wait(1000)
    expect(s.took()).toEqual(['get_session'])
    await s.read()
    expect(s.took()).toEqual(['set_cell 0,0 א', 'set_cell 0,1 ב'])
  })
  it.each([
    ['fails', DOWN],
    ['returns no row', { data: null, error: null, status: 200 }],
  ])('writes nothing when the read %s', async (_how, reply) => {
    const s = await failed()
    await s.wait(1000)
    await s.answer('get_session', reply)
    expect(s.took()).toEqual(['get_session'])
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [A] })
    await quietFor(s, 2000)
  })
  it('sends a new write to a failed cell at once', async () => {
    const s = await failed()
    s.writer.writeLetter(A, 'ב')
    expect(s.took()).toEqual(['set_cell 0,0 ב'])
    expect(s.view().pendingCells).toEqual([A])
  })
  it('kick() retries at once and resets the backoff', async () => {
    const s = await failed()
    for (const seconds of [1, 2, 4]) {
      await quietFor(s, seconds * 1000)
      await s.down('get_session')
    }
    s.writer.kick()
    expect(s.took()).toEqual(['get_session'])
    await s.down('get_session')
    await quietFor(s, 1000)
  })
  it('kick() does nothing when nothing needs a retry', async () => {
    const s = setup()
    s.writer.kick()
    s.writer.writeLetter(A, 'א')
    s.writer.kick()
    expect(s.took()).toEqual(['set_cell 0,0 א'])
  })
  it('runs one round at a time', async () => {
    const s = await failed()
    await s.wait(1000)
    s.writer.kick()
    s.writer.kick()
    await s.wait(5000)
    expect(s.took()).toEqual(['get_session'])
  })
  it('runs again at once if kicked during a round whose read fails', async () => {
    const s = await failed()
    await s.wait(1000)
    s.writer.kick()
    s.took()
    await s.down('get_session')
    expect(s.took()).toEqual(['get_session'])
    await s.down('get_session')
    await quietFor(s, 1000)
  })
  it('does not run again if the kicked round succeeds', async () => {
    const s = await failed()
    await s.wait(1000)
    s.writer.kick()
    s.took()
    await s.read()
    expect(s.took()).toEqual(['set_cell 0,0 א'])
  })
})

describe('what a read and a broadcast may drop', () => {
  it('never drops an intent on a broadcast; a disagreeing one makes the read happen now', async () => {
    const s = await failed()
    s.writer.receive(server({ revision: 2, filled_cells: { [A]: 'ת' } }))
    expect(s.view()).toMatchObject({ pendingCells: [A], notices: [] })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    expect(s.took()).toEqual(['get_session'])
    await s.read({ revision: 2, filled_cells: { [A]: 'ת' } })
    expect(s.view()).toMatchObject({ pendingCells: [], warning: false, notices: ['overwritten'] })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'ת' })
    expect(s.took()).toEqual([])
  })
  it('waits for the timer after a broadcast about another cell', async () => {
    const s = await failed()
    s.writer.receive(server({ revision: 2, filled_cells: { [B]: 'ת' } }))
    expect(s.took()).toEqual([])
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א', [B]: 'ת' })
  })
  it('ignores a disagreeing broadcast that is not newer', async () => {
    const s = await failed()
    s.writer.receive(server({ revision: 1, filled_cells: { [A]: 'ת' } }))
    expect(s.took()).toEqual([])
  })
  it('does not write a letter whose lost response the read shows', async () => {
    const s = await failed()
    await s.wait(1000)
    s.took()
    await s.read({ revision: 2, filled_cells: { [A]: 'א' } })
    expect(s.took()).toEqual([])
    expect(s.view()).toMatchObject({ pendingCells: [], warning: false, notices: [] })
  })
  it('judges by the shown state when a newer broadcast overtook the read', async () => {
    const s = await failed()
    await s.wait(1000)
    s.writer.receive(server({ revision: 3, filled_cells: { [A]: 'ת' } }))
    await s.read({ revision: 2 })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'ת' })
    expect(s.view()).toMatchObject({ pendingCells: [], notices: ['overwritten'] })
  })
  it('reconciles a read whose revision is already shown', async () => {
    const s = await failed()
    await s.wait(1000)
    s.took()
    await s.read()
    expect(s.took()).toEqual(['set_cell 0,0 א'])
  })
  it('drops everything on a completed session, with a notice', async () => {
    const s = await failed()
    s.writer.receive(done({ revision: 2 }))
    expect(s.took()).toEqual(['get_session'])
    await s.read(done({ revision: 2 }))
    expect(s.view()).toMatchObject({ pendingCells: [], warning: false, solved: true, notices: ['finished'] })
  })
})

describe('a write accepted over a cell that changed meanwhile', () => {
  const crossed = async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.receive(server({ revision: 3, filled_cells: { [A]: 'ת' } }))
    s.took()
    await s.ok('set_cell')
    return s
  }

  it('reads at once, without a warning, and shows what the server holds', async () => {
    const s = await crossed()
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().warning).toBe(false)
    await s.read({ revision: 4, filled_cells: { [A]: 'א' } })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א' })
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('retries that read with backoff until it succeeds', async () => {
    const s = await crossed()
    s.took()
    await s.down('get_session')
    expect(s.took()).toEqual([])
    await s.wait(1000)
    expect(s.took()).toEqual(['get_session'])
    await s.down('get_session')
    await s.wait(2000)
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().warning).toBe(false)
    await s.read({ revision: 3, filled_cells: { [A]: 'ת' } })
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('reads again at once when another one happened during the read', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.writeLetter(B, 'ב')
    s.writer.receive(server({ revision: 3, filled_cells: { [A]: 'ת', [B]: 'ת' } }))
    await s.ok('set_cell')
    s.writer.receive(server({ revision: 4, filled_cells: {} }))
    await s.ok('set_cell')
    s.took()
    await s.read({ revision: 4 })
    expect(s.took()).toEqual(['get_session'])
  })
})

describe('check marks', () => {
  it('sends a mark only after the letter it judges', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.check([A], [A])
    expect(s.took()).toEqual(['set_cell 0,0 א'])
    await s.ok('set_cell')
    expect(s.took()).toEqual(['set_checked_cells'])
  })
  it('rolls back a failed mark with a notice, and retries the clear', async () => {
    const s = setup({ filled_cells: { [A]: 'א' } })
    s.writer.check([A], [A])
    await s.down('set_checked_cells')
    expect(s.view()).toMatchObject({ warning: true, pendingCells: [], notices: ['checkFailed'] })
    expect(s.view().cells.checked_cells).toEqual({})
    s.took()
    await s.wait(1000)
    await s.read()
    expect(s.took()).toEqual(['get_session', 'set_checked_cells'])
    expect(s.calls.at(-1).request.args).toEqual({ p_keys: [], p_scope: [A] })
    await s.ok('set_checked_cells')
    expect(s.view()).toMatchObject({ warning: false, notices: ['checkFailed'] })
  })
  it('keeps a shared mark when checking it again fails', async () => {
    const s = setup({ filled_cells: { [A]: 'א' }, checked_cells: { [A]: true } })
    s.writer.check([A], [A])
    await s.down('set_checked_cells')
    expect(s.view().cells.checked_cells).toEqual({ [A]: true })
    expect(s.view().notices).toEqual([])
    s.took()
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('lists the cells whose letter is not saved yet', () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    expect(s.writer.unsaved([A, B])).toEqual([A])
  })
  it('does not judge a cell whose letter failed to save', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    await s.down('set_cell')
    expect(s.writer.checkable([A, B])).toEqual([B])
  })
})
