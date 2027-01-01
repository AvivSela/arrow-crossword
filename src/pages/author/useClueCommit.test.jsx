// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useClueCommit } from './useClueCommit'

const typed = (over) => ({
  clueCellPos: { r: 0, c: 0 },
  path: [
    { r: 0, c: 1 },
    { r: 0, c: 2 },
  ],
  snapshot: { clue: 'שאלה', answer: 'אב' },
  ...over,
})
const draftOf = (...placements) => ({ id: 'b1', rows: 5, cols: 5, cells: [], placements })

function mount(draft, over = {}) {
  const lastEmitted = { current: draft }
  const props = {
    draft,
    board: { placements: draft.placements.map((_, i) => ({ id: `p${i}` })) },
    sel: 0,
    mode: 'clues',
    readOnly: false,
    lastEmitted,
    emit: vi.fn((next) => (lastEmitted.current = next)),
    onCommitClue: vi.fn(async (pair) => ({ data: { id: 'n1', ...pair } })),
    onDropClue: vi.fn(),
    onPending: vi.fn(),
    ...over,
  }
  const hook = renderHook((p) => useClueCommit(p), { initialProps: props })
  return { ...hook, props }
}

describe('useClueCommit', () => {
  it('saves the draft as last emitted, not as rendered', async () => {
    const { result, props } = mount(draftOf(typed({ clueId: 'old' })))
    props.lastEmitted.current = draftOf(typed({ replacesId: 'old' }))
    await act(() => result.current.commit(0))
    expect(props.onCommitClue).toHaveBeenCalledExactlyOnceWith({ clue: 'שאלה', answer: 'אב' })
    expect(props.emit.mock.lastCall[0].placements[0].clueId).toBe('n1')
    expect(props.onDropClue).toHaveBeenCalledExactlyOnceWith('old')
  })

  it('saves one text once while it is on its way', async () => {
    let reply
    const onCommitClue = vi.fn(() => new Promise((r) => (reply = r)))
    const { result, props } = mount(draftOf(typed(), typed()), { onCommitClue })
    act(() => {
      result.current.commit(0)
      result.current.commit(1)
    })
    expect(onCommitClue).toHaveBeenCalledTimes(1)
    expect(result.current.pending).toEqual(['p0', 'p1'])
    await act(async () => reply({ data: { id: 'n1', clue: 'שאלה', answer: 'אב' } }))
    expect(result.current.committing).toEqual([])
    expect(props.emit).toHaveBeenCalledTimes(1)
  })

  it('returns and keeps why a save failed, until cleared', async () => {
    const onCommitClue = vi.fn(async () => ({ error: { reason: 'clueDuplicate' } }))
    const { result, props } = mount(draftOf(typed()), { onCommitClue })
    let why
    await act(async () => (why = await result.current.commit(0)))
    expect(why).toEqual({ key: 'clueDuplicate' })
    expect(Object.values(result.current.commitErrors)).toEqual([why])
    expect(result.current.pending).toEqual([])
    expect(props.emit).not.toHaveBeenCalled()
    act(() => result.current.clearErrorAt(0))
    expect(result.current.commitErrors).toEqual({})
  })

  it('sweeps the clues changed since opening once they are not being edited', async () => {
    const { rerender, props } = mount(draftOf(typed()))
    const draft = draftOf(typed())
    props.lastEmitted.current = draft
    await act(async () => rerender({ ...props, draft }))
    expect(props.onCommitClue).not.toHaveBeenCalled()
    await act(async () => rerender({ ...props, draft, sel: null }))
    expect(props.onCommitClue).toHaveBeenCalledTimes(1)
  })

  it.each([{ readOnly: true }, { onCommitClue: undefined }])('saves nothing with %o', async (over) => {
    const { result, props } = mount(draftOf(typed()), over)
    await act(() => result.current.commit(0))
    expect(props.emit).not.toHaveBeenCalled()
  })
})
