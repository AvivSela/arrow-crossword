import { describe, expect, it } from 'vitest'
import { fromRow } from '../../boardDrafts'
import { importArrived, noticeKind, publishGate, restorableCopy, restoreIsConflict, staleClues } from './draftState'

const kind = (over) =>
  noticeKind({ readOnly: false, restorable: null, status: 'saved', sessionRejected: false, ...over })

describe('noticeKind', () => {
  it('shows nothing on a read-only board or while restoring is offered', () => {
    expect(kind({ readOnly: true, status: 'conflict' })).toBeNull()
    expect(kind({ restorable: {}, status: 'deleted' })).toBeNull()
  })

  it('puts a deleted board and a conflict ahead of a rejected session', () => {
    expect(kind({ status: 'deleted', sessionRejected: true })).toBe('deleted')
    expect(kind({ status: 'conflict', sessionRejected: true })).toBe('conflict')
  })

  it('warns about a rejected session only while a save is being tried', () => {
    expect(kind({ status: 'saving', sessionRejected: true })).toBe('sessionRejected')
    expect(kind({ status: 'retrying', sessionRejected: true })).toBe('sessionRejected')
    expect(kind({ status: 'saved', sessionRejected: true })).toBe('saveState')
    expect(kind({ status: 'error', sessionRejected: true })).toBe('saveState')
    expect(kind({ status: 'retrying' })).toBe('saveState')
  })
})

const row = { id: 'b1', title: 'Board', description: 'About', rows: 5, cols: 5, placements: [], updated_at: 't1' }
const server = fromRow(row, new Map())
const local = (draft, over) => ({ draft, dirty: true, base: 't1', ...over })

describe('restorableCopy', () => {
  it('offers nothing without unsaved edits that differ', () => {
    expect(restorableCopy(null, server)).toBeNull()
    expect(restorableCopy(local({ ...server, title: 'Edited' }, { dirty: false }), server)).toBeNull()
    expect(restorableCopy(local(server), server)).toBeNull()
  })

  it('offers a copy that differs only in text the row cannot hold', () => {
    const placement = { id: 'p1', clueId: null, cells: [], snapshot: { clue: '', answer: '' } }
    const draft = (clue) => ({ ...server, placements: [{ ...placement, snapshot: { clue, answer: '' } }] })
    expect(restorableCopy(local(draft('typed')), draft(''))).not.toBeNull()
  })

  it("gives a copy without a description the server's", () => {
    const { description, ...old } = server
    expect(restorableCopy(local({ ...old, title: 'Edited' }), server).draft.description).toBe(description)
    expect(restorableCopy(local(old), server)).toBeNull()
  })
})

describe('importArrived', () => {
  it('applies only a copy made on top of the row as loaded, after an import', () => {
    expect(importArrived({}, { base: 't1' }, row)).toBe(true)
    expect(importArrived({}, { base: 't0' }, row)).toBe(false)
    expect(importArrived({}, null, row)).toBe(false)
    expect(importArrived(undefined, { base: 't1' }, row)).toBe(false)
  })
})

describe('restoreIsConflict', () => {
  const edited = { ...server, title: 'Edited' }

  it('stops a copy of an older save that the row does not hold', () => {
    expect(restoreIsConflict({ draft: edited, base: 't0' }, row, server)).toBe(true)
  })

  it('lets through a current copy, one with no base, and one the row already holds', () => {
    expect(restoreIsConflict({ draft: edited, base: 't1' }, row, server)).toBe(false)
    expect(restoreIsConflict({ draft: edited }, row, server)).toBe(false)
    expect(restoreIsConflict({ draft: server, base: 't0' }, row, server)).toBe(false)
  })
})

describe('staleClues', () => {
  const bank = [
    { id: 'c1', clue: 'new' },
    { id: 'c2', clue: 'same' },
  ]

  it('names the clues whose bank text changed, by clue number', () => {
    const placements = [
      { id: 'p1', clueId: 'c2', snapshot: { clue: 'same' } },
      { id: 'p2', clueId: 'c1', snapshot: { clue: 'old' } },
      { id: 'p3', clueId: 'c1' },
    ]
    expect(staleClues(placements, bank)).toEqual([
      { id: 'p2', n: 2, from: 'old', to: 'new' },
      { id: 'p3', n: 3, from: '', to: 'new' },
    ])
  })

  it('skips a placement with no clue id or an entry the bank no longer has', () => {
    expect(staleClues([{ id: 'p1' }, { id: 'p2', clueId: 'gone', snapshot: { clue: 'x' } }], bank)).toEqual([])
  })
})

describe('publishGate', () => {
  const clear = {
    errors: 0,
    pending: 0,
    status: 'saved',
    publishing: false,
    uploading: false,
    checking: false,
    restoring: false,
  }

  it('allows a saved draft with nothing outstanding', () => {
    expect(publishGate(clear)).toEqual({ confirmDisabled: false, blocked: false })
  })

  it.each([{ errors: 1 }, { pending: 1 }, { publishing: true }, { uploading: true }, { checking: true }])(
    'disables both buttons for %o',
    (over) => {
      expect(publishGate({ ...clear, ...over })).toEqual({ confirmDisabled: true, blocked: true })
    }
  )

  it.each([{ status: 'unsaved' }, { restoring: true }])('disables only Publish for %o', (over) => {
    expect(publishGate({ ...clear, ...over })).toEqual({ confirmDisabled: false, blocked: true })
  })
})
