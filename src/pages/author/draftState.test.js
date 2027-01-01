import { describe, expect, it } from 'vitest'
import { noticeKind } from './draftState'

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
