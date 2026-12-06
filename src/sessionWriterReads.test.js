// The session writer: reads that cross our own writes, and what stays owed while a read is due.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setup, solving, full, almost } from './sessionWriterHarness.js'
import { A, B, C, server, done } from './writeQueueHarness.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

// The reply for A is lost and its retry read is out; C is saved meanwhile.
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

  it('blocks closing, and warns while its read keeps failing, until it is stamped', async () => {
    const { s, onUnsaved } = await due()
    expect(onUnsaved.mock.calls).toEqual([[true]])
    expect(s.view()).toMatchObject({ solved: false, warning: false })
    await s.down('get_session')
    expect(s.view()).toMatchObject({ solved: false, warning: true })
    await s.wait(1000)
    await s.down('get_session')
    expect(s.view()).toMatchObject({ solved: false, warning: true })
    expect(onUnsaved.mock.calls).toEqual([[true]])
    await s.wait(2000)
    await s.read({ ...full, revision: 4 })
    await s.ok('mark_completed')
    expect(s.view()).toMatchObject({ solved: true, warning: false })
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

describe('a state that followed our write and no longer shows it', () => {
  // B is saved at revision 2, that broadcast is lost, and a friend's erase (revision 3) beats our reply, which
  // is folded over it.
  const undone = async () => {
    const s = solving(almost)
    s.writer.writeLetter(B, 'ב')
    s.writer.receive(server({ ...almost, revision: 3 }))
    s.took()
    await s.ok('set_cell')
    return s
  }
  const erased = { ...almost, revision: 3 }

  it('makes a read due, with no dialog, and the read at the shown revision corrects the letter', async () => {
    const s = await undone()
    expect(s.took()).toEqual(['get_session'])
    expect(s.view()).toMatchObject({ solved: false, warning: false })
    await s.read(erased)
    expect(s.view().cells.filled_cells).toEqual(almost.filled_cells)
    expect(s.view().solved).toBe(false)
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('retries that read until it succeeds', async () => {
    const s = await undone()
    s.took()
    await s.down('get_session')
    await s.wait(1000)
    expect(s.took()).toEqual(['get_session'])
    await s.read(erased)
    expect(s.view().cells.filled_cells).toEqual(almost.filled_cells)
  })
  it('stamps after the read when the newer state was only older than our write', async () => {
    const s = solving(almost)
    s.writer.writeLetter(B, 'ב')
    s.writer.receive(server({ ...almost, revision: 2 }))
    await s.ok('set_cell')
    expect(s.view().cells.filled_cells).toEqual(full.filled_cells)
    s.took()
    await s.read({ ...full, revision: 3 })
    expect(s.took()).toEqual(['mark_completed'])
  })
  it('keeps a letter saved during a read from being replaced by a read at the same revision', async () => {
    const s = await undone()
    s.writer.writeLetter(C, 'ג')
    await s.ok('set_cell')
    s.took()
    await s.read(erased)
    expect(s.view().cells.filled_cells[C]).toBe('ג')
    expect(s.took()).toEqual(['get_session'])
    await s.read({ filled_cells: { [A]: 'א', [C]: 'ג' }, revision: 4 })
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א', [C]: 'ג' })
  })
  it('corrects under a newer write to the cell that is still out, which is then folded', async () => {
    const s = await undone()
    s.writer.writeLetter(B, 'ת')
    await s.read(erased)
    s.took()
    await s.ok('set_cell')
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א', [B]: 'ת' })
    expect(s.took()).toEqual([])
  })
})

describe('a write saved while a read is out', () => {
  const older = { filled_cells: { [A]: 'א' }, revision: 2 }
  const both = { [A]: 'א', [C]: 'ג' }

  it('stays on top of the older state that read returns', async () => {
    const s = await overlapped()
    await s.read(older)
    expect(s.view().cells.filled_cells).toEqual(both)
    expect(s.took()).toEqual(['get_session'])
    await s.down('get_session')
    expect(s.view().cells.filled_cells).toEqual(both)
    await s.wait(2000)
    await s.read({ filled_cells: both, revision: 3 })
    await s.wait(60_000)
    expect(s.took()).toEqual(['get_session'])
    expect(s.view().cells.filled_cells).toEqual(both)
  })
  it("gives way to a friend's later letter at the repeat read, at the revision then shown", async () => {
    const s = await overlapped()
    const friend = { filled_cells: { [A]: 'א', [C]: 'ת' }, revision: 4 }
    await s.read(friend)
    expect(s.view().cells.filled_cells).toEqual(both)
    await s.read(friend)
    expect(s.view().cells.filled_cells).toEqual(friend.filled_cells)
    await s.wait(60_000)
    expect(s.took()).toEqual(['get_session'])
  })
  it('does not count as a change under the next write to the cell', async () => {
    const s = await overlapped()
    s.writer.writeLetter(C, 'ד')
    await s.read(older)
    s.took()
    await s.ok('set_cell')
    expect(s.view().cells.filled_cells).toEqual({ [A]: 'א', [C]: 'ד' })
  })
  it('is re-applied with the check marks saved after it', async () => {
    const s = await overlapped()
    s.writer.check([C], [C])
    await s.ok('set_checked_cells')
    await s.read(older)
    expect(s.view().cells).toMatchObject({ filled_cells: both, checked_cells: { [C]: true } })
  })
  it('is not re-applied when a state that arrived while it was out had changed its cell', async () => {
    const s = await overlapped()
    s.writer.writeLetter(B, 'ב')
    s.writer.receive(server({ filled_cells: { [B]: 'ת', [C]: 'ג' }, revision: 3 }))
    await s.ok('set_cell')
    await s.read({ filled_cells: { [A]: 'א', [B]: 'ת', [C]: 'ג' }, revision: 4 })
    expect(s.view().cells.filled_cells[B]).toBe('ת')
  })
  it('is forgotten once that read has failed', async () => {
    const s = await overlapped()
    await s.down('get_session')
    await s.wait(2000)
    await s.read({ filled_cells: { [A]: 'א', [C]: 'ת' }, revision: 4 })
    expect(s.view().cells.filled_cells[C]).toBe('ת')
  })
  it("is not re-applied over a friend's letter that arrived after it was saved", async () => {
    const s = await overlapped()
    s.writer.receive(server({ filled_cells: { [A]: 'א', [C]: 'ת' }, revision: 4 }))
    await s.read({ filled_cells: { [A]: 'א', [C]: 'ת' }, revision: 5 })
    expect(s.view().cells.filled_cells[C]).toBe('ת')
  })
  it('drops from a saved check only the cells a newer state has changed', async () => {
    const s = await overlapped()
    s.writer.check([B, C], [B, C])
    await s.ok('set_checked_cells')
    s.writer.receive(server({ filled_cells: both, checked_cells: { [B]: true }, revision: 4 }))
    await s.read({ filled_cells: both, revision: 5 })
    expect(s.view().cells.checked_cells).toEqual({ [B]: true })
  })
  // A is retyped and saved too, so nothing but the read for the dropped writes is left to retry.
  const allSaved = async () => {
    const s = await overlapped()
    s.writer.writeLetter(A, 'ב')
    await s.ok('set_cell')
    s.took()
    return s
  }
  const before = server({ filled_cells: { [B]: 'ת' }, revision: 3 })

  it('is read again when the state that changed its cell predates it, even if the read out fails', async () => {
    const s = await allSaved()
    s.writer.receive(before)
    await s.down('get_session')
    await s.wait(1000)
    expect(s.took()).toEqual(['get_session'])
    await s.read({ filled_cells: { [A]: 'ב', [B]: 'ת', [C]: 'ג' }, revision: 4 })
    expect(s.view().cells.filled_cells[C]).toBe('ג')
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
  it('makes no read due when its cell changes after that read has failed', async () => {
    const s = await allSaved()
    await s.down('get_session')
    s.writer.receive(before)
    await s.wait(60_000)
    expect(s.took()).toEqual([])
  })
})
