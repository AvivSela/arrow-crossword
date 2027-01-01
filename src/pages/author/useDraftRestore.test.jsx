// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fromRow } from '../../boardDrafts'
import { conflictKey, localKey } from '../../localDrafts'
import { useDraftRestore } from './useDraftRestore'

const row = { id: 'b1', title: 'Board', description: '', rows: 5, cols: 5, placements: [], updated_at: 't1' }
const serverDraft = fromRow(row, new Map())
const edited = { ...serverDraft, id: 'typed', title: 'Edited' }

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const put = (key, base = 't1') => localStorage.setItem(key, JSON.stringify({ draft: edited, dirty: true, base }))

function setup({ readOnly = false, state = null } = {}) {
  const wrapper = ({ children }) => (
    <MemoryRouter initialEntries={[{ pathname: '/author/b1', state }]}>{children}</MemoryRouter>
  )
  return renderHook(() => ({ ...useDraftRestore({ row, serverDraft, readOnly }), location: useLocation() }), {
    wrapper,
  }).result
}

const autosave = () => {
  const halted = { current: false }
  return {
    halted,
    holdAt: vi.fn(() => {
      halted.current = true
    }),
    change: vi.fn(),
  }
}

describe('useDraftRestore', () => {
  it('offers the browser copy and starts from the server draft', () => {
    put(localKey('b1'))
    const result = setup()
    expect(result.current.restorable.draft.title).toBe('Edited')
    expect(result.current.initialDraft).toBe(serverDraft)
    expect(result.current.notice).toBeNull()
  })

  it('offers nothing on a read-only board', () => {
    put(localKey('b1'))
    expect(setup({ readOnly: true }).current.restorable).toBeNull()
  })

  it("applies an import's copy, keeps its notice and clears the router state", () => {
    put(localKey('b1'))
    const imported = { pictures: [], textKept: false }
    const result = setup({ state: { imported } })
    expect(result.current.restorable).toBeNull()
    expect(result.current.initialDraft).toMatchObject({ id: 'b1', title: 'Edited' })
    expect(result.current.notice).toEqual(imported)
    expect(result.current.location.state).toBeNull()
    act(() => result.current.dismissNotice())
    expect(result.current.notice).toBeNull()
  })

  it('discards the offer along with the conflict copy', () => {
    put(conflictKey('b1'))
    const result = setup()
    act(() => result.current.discard())
    expect(result.current.restorable).toBeNull()
    expect(localStorage.getItem(conflictKey('b1'))).toBeNull()
  })

  it("restores under the board's own id and drops the conflict copy", () => {
    put(conflictKey('b1'))
    const result = setup()
    const save = autosave()
    act(() => result.current.restore(save))
    expect(save.holdAt).not.toHaveBeenCalled()
    expect(save.change).toHaveBeenCalledWith({ ...edited, id: 'b1' })
    expect(localStorage.getItem(conflictKey('b1'))).toBeNull()
    expect(result.current.restorable).toBeNull()
  })

  it('holds a copy of an older save at a conflict and keeps the conflict copy', () => {
    put(conflictKey('b1'), 't0')
    const result = setup()
    const save = autosave()
    act(() => result.current.restore(save))
    expect(save.holdAt).toHaveBeenCalledWith('t0')
    expect(save.change).toHaveBeenCalled()
    expect(localStorage.getItem(conflictKey('b1'))).not.toBeNull()
  })
})
