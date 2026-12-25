// The solver's write queue: pure data and transitions (the SQL mirror, merging, ordering, retries).

import { describe, it, expect } from 'vitest'
import { isSolved } from './boardRender.js'
import {
  applyWrite,
  beginRead,
  checkableKeys,
  unsavedKeys,
  disagrees,
  emptyQueue,
  failedKeys,
  hasPending,
  hasPendingLetters,
  isSolvedView,
  needsRetry,
  needsStamp,
  reconcile,
} from './writeQueue.js'
import { A, B, C, server, done, cellWrite, pencilWrite, checkWrite, session, wire } from './writeQueueHarness.js'

describe('applyWrite mirrors the SQL', () => {
  const full = () =>
    server({ filled_cells: { [A]: 'א' }, pencil_cells: { [B]: 'ב' }, checked_cells: { [A]: true, [B]: true } })

  it('set_cell writes the pen letter and drops the pencil letter and mark', () => {
    expect(applyWrite(full(), cellWrite(B, 'ג'))).toEqual(
      server({ filled_cells: { [A]: 'א', [B]: 'ג' }, checked_cells: { [A]: true } })
    )
  })
  it('set_cell with an empty letter removes the key', () => {
    const next = applyWrite(full(), cellWrite(A, ''))
    expect(next.filled_cells).toEqual({})
    expect(next.checked_cells).toEqual({ [B]: true })
  })
  it('set_pencil_cell writes and clears the pencil letter, leaving the mark', () => {
    expect(applyWrite(full(), pencilWrite(C, 'ד')).pencil_cells).toEqual({ [B]: 'ב', [C]: 'ד' })
    const cleared = applyWrite(full(), pencilWrite(B, ''))
    expect(cleared.pencil_cells).toEqual({})
    expect(cleared.checked_cells).toEqual({ [A]: true, [B]: true })
  })
  it('set_pencil_cell is ignored over a pen letter', () => {
    const state = full()
    expect(applyWrite(state, pencilWrite(A, 'ד'))).toBe(state)
    expect(applyWrite(state, pencilWrite(A, ''))).toBe(state)
  })
  it('set_checked_cells replaces the marks inside the scope only', () => {
    expect(applyWrite(full(), checkWrite([A, C], [C])).checked_cells).toEqual({ [B]: true, [C]: true })
  })
  it('mark_completed stamps once', () => {
    const rpc = { rpc: 'mark_completed', args: {} }
    expect(applyWrite(server(), rpc, 'now').completed_at).toBe('now')
    expect(applyWrite(done(), rpc, 'later').completed_at).toBe(done().completed_at)
  })
  it('ignores every write to a completed session', () => {
    const state = done()
    for (const write of [cellWrite(A, 'א'), pencilWrite(A, 'א'), checkWrite([A], [A])])
      expect(applyWrite(state, write)).toBe(state)
  })
  it('keeps the revision and never mutates, and tolerates absent maps', () => {
    const state = { filled_cells: {}, completed_at: null, revision: 7 }
    const next = applyWrite(state, cellWrite(A, 'א'))
    expect(next.revision).toBe(7)
    expect(state.filled_cells).toEqual({})
    expect(applyWrite(state, checkWrite([A], [A])).checked_cells).toEqual({ [A]: true })
    expect(applyWrite(state, pencilWrite(B, 'ב')).pencil_cells).toEqual({ [B]: 'ב' })
  })
})

describe('merging writes to one cell', () => {
  it('a pen write replaces the letter intent and removes the check intent', () => {
    const s = session()
    s.pencil(A, 'א')
    s.check([A], [A])
    s.pen(A, 'ב')
    expect(wire(s.send())).toEqual([cellWrite(A, 'ב')])
    expect(s.view().checked_cells).toEqual({})
    expect(s.view().pencil_cells).toEqual({})
  })
  it('a pen erase is a pen write', () => {
    const s = session({ filled_cells: { [A]: 'א' }, checked_cells: { [A]: true } })
    s.pen(A, '')
    expect(s.view()).toMatchObject({ filled_cells: {}, checked_cells: {} })
    expect(wire(s.send())).toEqual([cellWrite(A, '')])
  })
  it('pencil after a pending pen erase sends both, in order', () => {
    const s = session({ filled_cells: { [A]: 'א' } })
    s.pen(A, '')
    s.pencil(A, 'ב')
    expect(s.view()).toMatchObject({ filled_cells: {}, pencil_cells: { [A]: 'ב' } })
    const sent = s.send()
    expect(wire(sent)).toEqual([cellWrite(A, '')])
    s.settle(sent[0])
    const [guess] = s.send()
    expect(wire([guess])).toEqual([pencilWrite(A, 'ב')])
    s.settle(guess)
    expect(hasPending(s.queue)).toBe(false)
    expect(s.confirmed).toMatchObject({ filled_cells: {}, pencil_cells: { [A]: 'ב' } })
  })
  it('a later pencil value keeps the pending erase; erasing the pencil leaves only the erase', () => {
    const s = session({ filled_cells: { [A]: 'א' } })
    s.pen(A, '')
    s.pencil(A, 'ב')
    s.pencil(A, 'ג')
    expect(s.view().pencil_cells).toEqual({ [A]: 'ג' })
    s.pencil(A, '')
    const [erase] = s.send()
    s.settle(erase)
    expect(s.send()).toEqual([])
    expect(hasPending(s.queue)).toBe(false)
  })
  it('a pencil write replaces the pending pencil value and leaves the check intent', () => {
    const s = session()
    s.check([A], [])
    s.pencil(A, 'א')
    s.pencil(A, 'ב')
    expect(wire(s.send())).toEqual([pencilWrite(A, 'ב')])
    expect(s.queue.checks[A]).toBeDefined()
  })
  it('a pencil write over a pen letter in the view is dropped', () => {
    const s = session()
    s.pen(A, 'א')
    s.pencil(A, 'ב')
    expect(wire(s.send())).toEqual([cellWrite(A, 'א')])
    expect(s.view().pencil_cells).toEqual({})
  })
  it('a new write on a failed cell goes at once, from a new base, and stays marked', () => {
    const s = session()
    s.pen(A, 'א')
    s.settle(s.send()[0], 'transient')
    expect(s.send()).toEqual([])
    s.confirmed = server({ filled_cells: { [A]: 'ת' }, revision: 2 })
    s.pen(A, 'ב')
    expect(failedKeys(s.queue)).toEqual([A])
    const [again] = s.send()
    expect(wire([again])).toEqual([cellWrite(A, 'ב')])
    s.settle(again, 'transient')
    // Both the new base (the friend's letter) and the first attempt count as ours to overwrite.
    for (const letter of ['ת', 'א']) {
      expect(reconcile(beginRead(s.queue), server({ filled_cells: { [A]: letter } })).notices).toEqual([])
    }
  })
  it('a new write on a failed cell waits while the cell is busy', () => {
    const s = session()
    s.pen(A, 'א')
    s.settle(s.send()[0], 'transient')
    s.retry()
    const [retried] = s.send()
    s.pen(A, 'ב')
    expect(s.send()).toEqual([])
    s.settle(retried)
    expect(failedKeys(s.queue)).toEqual([A])
    const [next] = s.send()
    expect(wire([next])).toEqual([cellWrite(A, 'ב')])
    s.settle(next)
    expect(failedKeys(s.queue)).toEqual([])
  })
})

describe('ordering', () => {
  it('keeps one request in flight per cell and different cells concurrent', () => {
    const s = session()
    s.pen(A, 'א')
    s.pen(B, 'ב')
    const [first, other] = s.send()
    expect(wire([first, other])).toEqual([cellWrite(A, 'א'), cellWrite(B, 'ב')])
    s.pen(A, 'ג')
    expect(s.send()).toEqual([])
    s.settle(first)
    expect(s.view().filled_cells).toEqual({ [A]: 'ג', [B]: 'ב' })
    expect(wire(s.send())).toEqual([cellWrite(A, 'ג')])
  })
  it('ignores a reply for a request that is no longer in flight', () => {
    const s = session()
    s.pen(A, 'א')
    const [first] = s.send()
    s.settle(first, 'transient')
    const before = s.queue
    s.settle(first)
    expect(s.queue).toBe(before)
    expect(s.confirmed.filled_cells).toEqual({})
  })
  it('batches checks, holding back cells with an unsaved or busy letter', () => {
    const s = session()
    s.pen(A, 'א')
    s.check([A, B, C], [A, B])
    const [letter, batch] = s.send()
    expect(wire([letter, batch])).toEqual([cellWrite(A, 'א'), checkWrite([B, C], [B])])
    s.pen(B, 'ב')
    expect(s.send()).toEqual([])
    s.settle(letter)
    const [late] = s.send()
    expect(wire([late])).toEqual([checkWrite([A], [A])])
    s.settle(batch)
    expect(wire(s.send())).toEqual([cellWrite(B, 'ב')])
  })
  it('folds a confirmed batch and keeps a check made again while it was in flight', () => {
    const s = session()
    s.check([A, B], [A])
    const [batch] = s.send()
    s.check([A], [A])
    s.settle(batch)
    expect(s.confirmed.checked_cells).toEqual({ [A]: true })
    expect(wire(s.send())).toEqual([checkWrite([A], [A])])
  })
  it('sends a mark made for a newer letter after that letter, even if an older mark was in flight', () => {
    const s = session()
    s.check([A], [A])
    const [old] = s.send()
    s.pen(A, 'ב')
    s.check([A], [A])
    s.settle(old)
    const [letter] = s.send()
    expect(wire([letter])).toEqual([cellWrite(A, 'ב')])
    s.settle(letter)
    expect(wire(s.send())).toEqual([checkWrite([A], [A])])
  })
})

describe('check failures', () => {
  it('drops the check intent when the letter fails', () => {
    const s = session()
    s.pen(A, 'א')
    s.check([A], [A])
    s.settle(s.send()[0], 'transient')
    expect(s.queue.checks).toEqual({})
    expect(s.view().checked_cells).toEqual({})
    expect(s.notices).toEqual(['checkFailed'])
  })
  it('skips cells whose letter failed to save', () => {
    const s = session()
    s.pen(A, 'א')
    s.pen(B, 'ב')
    const [first] = s.send()
    s.settle(first, 'transient')
    expect(checkableKeys(s.queue, [A, B, C])).toEqual([B, C])
    s.check([A, B], [A, B])
    expect(Object.keys(s.queue.checks)).toEqual([B])
  })
  it('lists the cells with a letter not yet saved, sent or not', () => {
    const s = session()
    s.pen(A, 'א')
    s.pen(B, 'ב')
    s.send()
    expect(unsavedKeys(s.queue, [A, B, C])).toEqual([A, B])
  })
  it('still takes a clear for a cell whose letter failed', () => {
    const s = session()
    s.pen(A, 'א')
    s.settle(s.send()[0], 'transient')
    s.check([A], [])
    expect(Object.keys(s.queue.checks)).toEqual([A])
  })
  it('rolls a mark back on a transient failure and retries a clear (the response may be lost)', () => {
    const s = session()
    s.check([A, B], [A])
    s.settle(s.send()[0], 'transient')
    expect(s.notices).toEqual(['checkFailed'])
    expect(s.view().checked_cells).toEqual({})
    expect(needsRetry(s.queue)).toBe(true)
    expect(s.send()).toEqual([])
    // The mark did land: the clear removes it.
    s.confirmed = server({ checked_cells: { [A]: true }, revision: 2 })
    expect(s.view().checked_cells).toEqual({})
    s.retry()
    const [clear] = s.send()
    expect(wire([clear])).toEqual([checkWrite([A, B], [])])
    s.settle(clear)
    expect(s.confirmed.checked_cells).toEqual({})
    expect(hasPending(s.queue)).toBe(false)
  })
  it('keeps retrying a clear on transient failures, silently', () => {
    const s = session({ checked_cells: { [A]: true } })
    s.check([A], [])
    s.settle(s.send()[0], 'transient')
    s.retry()
    s.settle(s.send()[0], 'transient')
    expect(needsRetry(s.queue)).toBe(true)
    expect(s.notices).toEqual([])
  })
  it('drops a permanently rejected check, with a notice only for a mark', () => {
    const s = session()
    s.check([A], [A])
    s.settle(s.send()[0], 'permanent')
    expect(s.notices).toEqual(['checkFailed'])
    expect(hasPending(s.queue)).toBe(false)
    s.check([A], [])
    s.settle(s.send()[0], 'permanent')
    expect(s.notices).toEqual(['checkFailed'])
    expect(hasPending(s.queue)).toBe(false)
  })
  it.each(['transient', 'permanent'])('keeps a newer check when an older one fails (%s)', (outcome) => {
    const s = session()
    s.check([A], [A])
    const [old] = s.send()
    s.check([A], [A])
    s.settle(old, outcome)
    expect(wire(s.send())).toEqual([checkWrite([A], [A])])
  })
})

describe('permanent letter rejection', () => {
  it('drops the intent, so the view falls back to the server', () => {
    const s = session({ filled_cells: { [A]: 'ת' } })
    s.pen(A, 'א')
    s.check([A], [A])
    s.settle(s.send()[0], 'permanent')
    expect(s.notices).toEqual(['rejected', 'checkFailed'])
    expect(s.view().filled_cells).toEqual({ [A]: 'ת' })
    expect(hasPending(s.queue)).toBe(false)
  })
  it('drops only the rejected value and tries the newer one', () => {
    const s = session()
    s.pen(A, 'א')
    const [old] = s.send()
    s.pen(A, 'ב')
    s.settle(old, 'permanent')
    expect(s.notices).toEqual(['rejected'])
    expect(wire(s.send())).toEqual([cellWrite(A, 'ב')])
  })
  it('drops a pencil that depended on a rejected erase of a pen letter', () => {
    const s = session({ filled_cells: { [A]: 'א' } })
    s.pen(A, '')
    const [erase] = s.send()
    s.pencil(A, 'ב')
    s.settle(erase, 'permanent')
    expect(hasPending(s.queue)).toBe(false)
  })
  it('still tries the pencil when the rejected erase had no pen letter to remove', () => {
    const s = session()
    s.pen(A, '')
    const [erase] = s.send()
    s.pencil(A, 'ב')
    s.settle(erase, 'permanent')
    expect(wire(s.send())).toEqual([pencilWrite(A, 'ב')])
  })
})

describe('retry and conflicts', () => {
  const failed = (initial, write) => {
    const s = session(initial)
    write(s)
    s.settle(s.send()[0], 'transient')
    return s
  }

  it('keeps a failed letter in view and sends nothing until a read', () => {
    const s = failed({}, (t) => t.pen(A, 'א'))
    expect(s.view().filled_cells).toEqual({ [A]: 'א' })
    expect(failedKeys(s.queue)).toEqual([A])
    expect(needsRetry(s.queue)).toBe(true)
    expect(s.send()).toEqual([])
  })
  it('is not marked before a failure', () => {
    const s = session()
    s.pen(A, 'א')
    s.send()
    expect(failedKeys(s.queue)).toEqual([])
    expect(needsRetry(s.queue)).toBe(false)
  })
  it('sends again when the cell still holds the base', () => {
    const s = failed({ filled_cells: { [A]: 'ת' } }, (t) => t.pen(A, 'א'))
    s.retry()
    expect(wire(s.send())).toEqual([cellWrite(A, 'א')])
    expect(s.notices).toEqual([])
  })
  it('does not write when the read shows the letter landed (lost response)', () => {
    const s = failed({}, (t) => t.pen(A, 'א'))
    s.retry(server({ filled_cells: { [A]: 'א' }, revision: 2 }))
    expect(s.send()).toEqual([])
    expect(hasPending(s.queue)).toBe(false)
    expect(s.notices).toEqual([])
  })
  it('sends over an earlier attempt of ours that landed late', () => {
    const s = session()
    s.pen(A, 'א')
    const [first] = s.send()
    s.pen(A, 'ב')
    s.settle(first, 'transient')
    s.retry(server({ filled_cells: { [A]: 'א' }, revision: 2 }))
    expect(wire(s.send())).toEqual([cellWrite(A, 'ב')])
  })
  it('resends both steps over a landed erase whose response was lost', () => {
    const s = failed({ filled_cells: { [A]: 'א' } }, (t) => {
      t.pen(A, '')
      t.pencil(A, 'ב')
    })
    s.retry(server({ revision: 2 }))
    expect(wire(s.send())).toEqual([cellWrite(A, '')])
    expect(s.notices).toEqual([])
  })
  it.each([
    ['pen', { filled_cells: { [A]: 'ת' } }],
    ['pencil', { pencil_cells: { [A]: 'ת' } }],
  ])('gives way to someone else’s %s letter, with a notice', (_, theirs) => {
    const s = failed({}, (t) => t.pen(A, 'א'))
    s.confirmed = server({ ...theirs, revision: 2 })
    s.retry()
    expect(s.notices).toEqual(['overwritten'])
    expect(s.lost).toEqual([{ key: A, letter: 'א', pencil: false }])
    expect(hasPending(s.queue)).toBe(false)
    expect(s.view()).toEqual(s.confirmed)
  })
  it('one notice covers several overwritten cells', () => {
    const s = session()
    s.pen(A, 'א')
    s.pen(B, 'ב')
    s.send().forEach((r) => s.settle(r, 'transient'))
    s.retry(server({ filled_cells: { [A]: 'ת', [B]: 'ת' } }))
    expect(s.notices).toEqual(['overwritten'])
  })
  it.each([
    ['a pencil letter', {}, (t) => t.pencil(A, 'א'), { letter: 'א', pencil: true }],
    ['an erase', { filled_cells: { [A]: 'ג' } }, (t) => t.pen(A, ''), { letter: '', pencil: false }],
    [
      'a pencil over an erase',
      { filled_cells: { [A]: 'ג' } },
      (t) => {
        t.pen(A, '')
        t.pencil(A, 'ב')
      },
      { letter: 'ב', pencil: true },
    ],
  ])('says what was lost: %s', (_, initial, write, lost) => {
    const s = failed(initial, write)
    s.retry(server({ filled_cells: { [A]: 'ת' }, revision: 2 }))
    expect(s.lost).toEqual([{ key: A, ...lost }])
  })
  it('judges only intents that had failed before the read started', () => {
    const s = session()
    s.pen(A, 'א')
    s.pen(B, 'ב')
    const [a, b] = s.send()
    s.settle(a, 'transient')
    s.queue = beginRead(s.queue)
    s.settle(b, 'transient')
    s.read(server({ filled_cells: { [A]: 'א', [B]: 'ת' } }))
    expect(failedKeys(s.queue)).toEqual([B])
    expect(s.send()).toEqual([])
    expect(s.notices).toEqual([])
  })
  it('never judges a new decision made while the read was out', () => {
    const s = failed({}, (t) => t.pen(A, 'א'))
    s.queue = beginRead(s.queue)
    s.pen(A, 'ב')
    s.read(server({ filled_cells: { [A]: 'ת' } }))
    expect(wire(s.send())).toEqual([cellWrite(A, 'ב')])
    expect(s.notices).toEqual([])
  })
  it('never judges a first attempt', () => {
    const s = session()
    s.pen(A, 'א')
    s.retry(server({ filled_cells: { [A]: 'ת' } }))
    expect(wire(s.send())).toEqual([cellWrite(A, 'א')])
  })
})

describe('a broadcast', () => {
  const failed = () => {
    const s = session()
    s.pen(A, 'א')
    s.settle(s.send()[0], 'transient')
    return s
  }
  it('disagrees only when it shows someone else’s value in a failed cell, or the end', () => {
    const { queue } = failed()
    expect(disagrees(queue, server({ filled_cells: { [B]: 'ת' } }))).toBe(false)
    expect(disagrees(queue, server({ filled_cells: { [A]: 'א' } }))).toBe(false)
    expect(disagrees(queue, server({ filled_cells: { [A]: 'ת' } }))).toBe(true)
    expect(disagrees(queue, done())).toBe(true)
  })
  it('does not disagree with pending writes that have not failed', () => {
    const s = session()
    s.pen(A, 'א')
    expect(disagrees(s.queue, server({ filled_cells: { [A]: 'ת' } }))).toBe(false)
    expect(disagrees(s.queue, done())).toBe(false)
  })
})

describe('a completed session', () => {
  it('drops all intents on a read, with a notice when a letter differs', () => {
    const s = session()
    s.pen(A, 'א')
    const [sent] = s.send()
    s.pen(B, 'ב')
    s.check([C], [C])
    s.read(done())
    expect(s.notices).toEqual(['finished'])
    expect(hasPending(s.queue)).toBe(false)
    s.confirmed = done()
    s.settle(sent, 'transient')
    expect(hasPending(s.queue)).toBe(false)
    expect(s.notices).toEqual(['finished'])
    expect(s.send()).toEqual([])
  })
  it('drops silently when the letters are already there', () => {
    const s = session()
    s.pen(A, 'א')
    s.check([B], [B])
    s.read(done({ filled_cells: { [A]: 'א' } }))
    expect(s.notices).toEqual([])
    expect(hasPending(s.queue)).toBe(false)
  })
  it('reports an accepted write that the finished session ignored', () => {
    const s = session()
    s.pen(A, 'א')
    const [sent] = s.send()
    s.confirmed = done({ revision: 2 })
    s.settle(sent)
    expect(s.notices).toEqual(['finished'])
    expect(hasPending(s.queue)).toBe(false)
  })
  it('says nothing when the finished session has the accepted letter', () => {
    const s = session()
    s.pen(A, 'א')
    const [sent] = s.send()
    s.confirmed = done({ filled_cells: { [A]: 'א' }, revision: 2 })
    s.settle(sent)
    expect(s.notices).toEqual([])
    expect(hasPending(s.queue)).toBe(false)
  })
})

describe('what is pending', () => {
  it('separates letters from check intents', () => {
    const s = session()
    expect(hasPending(s.queue)).toBe(false)
    s.check([A], [])
    expect(hasPending(s.queue)).toBe(true)
    expect(hasPendingLetters(s.queue)).toBe(false)
    s.pen(B, 'ב')
    expect(hasPendingLetters(s.queue)).toBe(true)
  })
})

describe('solved and stamp', () => {
  const board = {
    placements: [
      {
        path: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
        ],
        snapshot: { answer: 'אב' },
      },
    ],
  }
  const solved = (filled) => isSolved(board, filled)
  const full = { filled_cells: { [A]: 'א', [B]: 'ב' } }

  it('needs every letter confirmed, not just shown', () => {
    const s = session({ filled_cells: { [A]: 'א' } })
    s.pen(B, 'ב')
    expect(solved(s.view().filled_cells)).toBe(true)
    expect(isSolvedView(s.queue, s.confirmed, solved)).toBe(false)
    expect(needsStamp(s.queue, s.confirmed, solved)).toBe(false)
    s.settle(s.send()[0])
    expect(isSolvedView(s.queue, s.confirmed, solved)).toBe(true)
    expect(needsStamp(s.queue, s.confirmed, solved)).toBe(true)
  })
  it('waits for any pending letter, even in another cell', () => {
    const s = session(full)
    s.pen(C, 'ג')
    expect(isSolvedView(s.queue, s.confirmed, solved)).toBe(false)
    expect(needsStamp(s.queue, s.confirmed, solved)).toBe(false)
  })
  it('does not wait for check intents', () => {
    const s = session(full)
    s.check([A], [])
    expect(isSolvedView(s.queue, s.confirmed, solved)).toBe(true)
    expect(needsStamp(s.queue, s.confirmed, solved)).toBe(true)
  })
  it('a stamped session is solved whatever is pending, and needs no stamp', () => {
    const s = session()
    s.pen(C, 'ג')
    expect(isSolvedView(s.queue, done(), solved)).toBe(true)
    expect(needsStamp(s.queue, done(), solved)).toBe(false)
  })
  it('an unsolved board, or no solved test yet, is neither', () => {
    const q = emptyQueue()
    expect(isSolvedView(q, server(), solved)).toBe(false)
    expect(needsStamp(q, server(full), undefined)).toBe(false)
    expect(isSolvedView(q, server(full), undefined)).toBe(false)
  })
})
