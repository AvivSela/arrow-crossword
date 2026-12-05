// The session writer: reads that cross our own writes, and what stays owed while a read is due.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setup, solving, full, almost } from './sessionWriterHarness.js'
import { A, B, C, server, done } from './writeQueueHarness.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a read that failed earlier', () => {
  // A mark on the last wrong cell fails, and so does the retry read.
  it('does not hold back the read before the stamp once nothing else needs a retry', async () => {
    const onUnsaved = vi.fn()
    const s = solving({ filled_cells: { [A]: 'א', [B]: 'ת' } }, { onUnsaved })
    s.writer.check([B], [B])
    await s.down('set_checked_cells')
    await s.wait(1000)
    await s.down('get_session')
    s.took()
    s.writer.writeLetter(B, 'ב')
    await s.ok('set_cell')
    expect(s.took()).toEqual(['set_cell 0,1 ב', 'get_session'])
    await s.read({ ...full, revision: 2 })
    await s.ok('mark_completed')
    expect(s.view()).toMatchObject({ completedAt: 'now', warning: false })
    expect(onUnsaved).toHaveBeenLastCalledWith(false)
  })
})

describe('a write of ours that succeeds while a read is out', () => {
  // The retry read for A is out, and C is saved meanwhile.
  const overlapped = async () => {
    const s = solving({})
    s.writer.writeLetter(A, 'א')
    await s.down('set_cell')
    await s.wait(1000)
    s.writer.writeLetter(C, 'ג')
    await s.ok('set_cell')
    s.took()
    return s
  }
  const without = { filled_cells: { [B]: 'ת' }, revision: 2 }
  const withC = { filled_cells: { [A]: 'א', [B]: 'ת', [C]: 'ג' }, revision: 4 }

  it('is read again when the read does not have it', async () => {
    const s = await overlapped()
    await s.read(without)
    expect(s.took()).toEqual(['set_cell 0,0 א', 'get_session'])
    await s.ok('set_cell')
    await s.read(withC)
    // A landed during the second read, so a third one confirms it, and that is the end.
    expect(s.took()).toEqual(['get_session'])
    await s.read(withC)
    await s.wait(60_000)
    expect(s.took()).toEqual([])
    expect(s.view().cells.filled_cells).toEqual(withC.filled_cells)
  })
  it('is read again after the read for a skipped fold', async () => {
    const s = setup()
    s.writer.writeLetter(A, 'א')
    s.writer.receive({ filled_cells: { [A]: 'ת' }, completed_at: null, revision: 3 })
    await s.ok('set_cell')
    s.writer.writeLetter(B, 'ב')
    await s.ok('set_cell')
    s.took()
    await s.read({ filled_cells: { [A]: 'א' }, revision: 4 })
    expect(s.took()).toEqual(['get_session'])
    await s.read({ ...full, revision: 5 })
    await s.wait(60_000)
    expect(s.took()).toEqual([])
    expect(s.view().cells.filled_cells).toEqual(full.filled_cells)
  })
  it('keeps the stamp off the read before it', async () => {
    const s = solving(full)
    s.writer.check([A], [])
    await s.ok('set_checked_cells')
    s.took()
    await s.read({ ...full, revision: 2 })
    expect(s.took()).toEqual(['get_session'])
    expect(s.view()).toMatchObject({ solved: true, warning: false })
    await s.read({ ...full, revision: 2 })
    expect(s.took()).toEqual(['mark_completed'])
  })
  it('stamps on a solved state that overtook the read before it', async () => {
    const s = solving(full)
    s.writer.receive({ ...full, completed_at: null, revision: 3 })
    s.took()
    await s.read({ ...almost, revision: 2 })
    expect(s.took()).toEqual(['mark_completed'])
  })
  it('shows no dialog that the read could take back', async () => {
    const s = solving()
    s.writer.check([A], [A])
    await s.down('set_checked_cells')
    await s.wait(1000)
    s.writer.writeLetter(B, 'ב')
    await s.ok('set_cell')
    expect(s.view().solved).toBe(false)
    await s.read({ ...almost, revision: 2 })
    expect(s.view().solved).toBe(false)
  })
  it('adds no read when the read fails', async () => {
    const s = await overlapped()
    await s.down('get_session')
    expect(s.took()).toEqual([])
    await s.wait(2000)
    expect(s.took()).toEqual(['get_session'])
    await s.read({ filled_cells: { [C]: 'ג' }, revision: 2 })
    expect(s.took()).toEqual(['set_cell 0,0 א'])
    await s.ok('set_cell')
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('needs no other read once the game is finished', async () => {
    const s = await overlapped()
    await s.read(done({ revision: 3 }))
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
})

describe('a dialog already shown', () => {
  // The stamp failed, and a check clear is saved while its retry read is out.
  const crossed = async () => {
    const s = solving(full)
    await s.read(full)
    await s.down('mark_completed')
    await s.wait(1000)
    s.writer.check([A], [])
    await s.ok('set_checked_cells')
    s.took()
    return s
  }
  const open = { solved: true, warning: true }
  const edit = (s) => {
    s.writer.writeLetter(A, 'ת')
    return s.took()
  }

  it('stays through the superseded read and the repeat one, even if that fails', async () => {
    const s = await crossed()
    expect(s.view()).toMatchObject(open)
    expect(edit(s)).toEqual([])
    await s.read({ ...full, revision: 2 })
    expect(s.took()).toEqual(['get_session'])
    expect(s.view()).toMatchObject(open)
    expect(edit(s)).toEqual([])
    await s.down('get_session')
    expect(s.view()).toMatchObject(open)
    expect(edit(s)).toEqual([])
    await s.wait(2000)
    await s.read({ ...full, revision: 2 })
    expect(s.took()).toEqual(['get_session', 'mark_completed'])
  })
  it('goes when the superseded read shows another letter', async () => {
    const s = await crossed()
    await s.read({ ...almost, revision: 2 })
    expect(s.view().solved).toBe(false)
  })
  it('stays when a clear lands on a cell whose mark changed meanwhile', async () => {
    const s = solving(full)
    s.writer.check([A], [])
    s.writer.receive(server({ ...full, checked_cells: { [A]: true }, revision: 2 }))
    s.took()
    await s.ok('set_checked_cells')
    expect(s.view().solved).toBe(true)
  })
})

describe('a finished game', () => {
  // A mark fails while the stamp is out, and the stamp lands while the retry read is out.
  const stamped = async () => {
    const s = solving(full)
    await s.read(full)
    s.writer.check([A], [A])
    await s.down('set_checked_cells')
    await s.wait(1000)
    await s.ok('mark_completed')
    s.took()
    return s
  }
  const finished = { completedAt: 'now', solved: true }

  it('is not reopened by a read from before the stamp, which is made again', async () => {
    const s = await stamped()
    await s.read({ ...full, revision: 2 })
    expect(s.view()).toMatchObject(finished)
    expect(s.took()).toEqual(['get_session'])
    await s.read(done({ ...full, revision: 3 }))
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('is not reopened by a late broadcast from before the stamp', async () => {
    const s = await stamped()
    await s.read(done({ ...full, revision: 3 }))
    s.writer.receive(server({ ...almost, revision: 4 }))
    expect(s.view()).toMatchObject({ completedAt: done().completed_at, solved: true })
    expect(s.took()).toEqual([])
  })
})

describe('a full board with a read due', () => {
  // C's fold is skipped, so a read is due; then B fills the board.
  const due = async () => {
    const onUnsaved = vi.fn()
    const s = solving(almost, { onUnsaved })
    s.writer.writeLetter(C, 'ג')
    s.writer.writeLetter(B, 'ב')
    s.writer.receive({ filled_cells: { [A]: 'א', [C]: 'ת' }, completed_at: null, revision: 3 })
    await s.ok('set_cell')
    await s.ok('set_cell')
    return { s, onUnsaved }
  }

  it('still blocks closing, with no warning, until it is stamped', async () => {
    const { s, onUnsaved } = await due()
    expect(onUnsaved.mock.calls).toEqual([[true]])
    await s.down('get_session')
    expect(onUnsaved.mock.calls).toEqual([[true]])
    expect(s.view()).toMatchObject({ solved: false, warning: false })
    await s.wait(1000)
    await s.read({ ...full, revision: 4 })
    await s.ok('mark_completed')
    expect(onUnsaved.mock.calls).toEqual([[true], [false]])
  })
  it('keeps the warning of a failed stamp', async () => {
    const onUnsaved = vi.fn()
    const s = solving(full, { onUnsaved })
    await s.read(full)
    await s.down('mark_completed')
    await s.wait(1000)
    s.writer.check([A], [])
    await s.ok('set_checked_cells')
    await s.read({ ...full, revision: 2 })
    expect(s.view()).toMatchObject({ solved: true, warning: true })
    expect(onUnsaved.mock.calls).toEqual([[true]])
    await s.read({ ...full, revision: 2 })
    await s.ok('mark_completed')
    expect(s.view()).toMatchObject({ solved: true, warning: false })
  })
  it('does not block closing when the read due is for a board that is not full', async () => {
    const onUnsaved = vi.fn()
    const s = solving(almost, { onUnsaved })
    s.writer.writeLetter(C, 'ג')
    s.writer.receive({ filled_cells: { [C]: 'ת' }, completed_at: null, revision: 3 })
    await s.ok('set_cell')
    expect(onUnsaved.mock.calls).toEqual([[true], [false]])
  })
})
