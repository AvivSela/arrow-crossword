// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import { useEditorActions } from './useEditorActions'

const placement = (r, c, over = {}) => ({
  clueCellPos: { r, c },
  path: [],
  snapshot: { clue: '', answer: '' },
  ...over,
})
const draftOf = (...placements) => ({
  id: 'b1',
  rows: 4,
  cols: 4,
  cells: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({ role: 'open' }))),
  placements,
})

function mount(draft, over = {}) {
  const focus = Object.fromEntries(
    ['showForm', 'flashAt', 'focusCell', 'focusInput', 'focusInputNext'].map((name) => [name, vi.fn()])
  )
  const props = {
    draft,
    mode: 'clues',
    sel: null,
    selected: null,
    readOnly: false,
    lastEmitted: { current: draft },
    emit: vi.fn(),
    focus,
    undo: { forget: vi.fn(), rememberMove: vi.fn() },
    setMode: vi.fn(),
    setSel: vi.fn(),
    setSheetOpen: vi.fn(),
    ...over,
  }
  const wrapper = ({ children }) => <AuthorCopyContext value={AUTHOR_COPY.en}>{children}</AuthorCopyContext>
  const hook = renderHook((p) => useEditorActions(p), { initialProps: props, wrapper })
  return { ...hook, props }
}

describe('useEditorActions', () => {
  it('opens the sheet on a phone for an empty slot picked in the grid', () => {
    const { result, props } = mount(draftOf(placement(0, 0, { path: [{ r: 0, c: 1 }] })), { phone: true })
    result.current.pickInGrid(0)
    expect(props.setSheetOpen).toHaveBeenCalledWith(true)
  })

  it('shows a clue from the list in clues mode without the sheet', () => {
    const { result, props } = mount(draftOf(placement(1, 1)), { phone: true })
    result.current.showClue(0)
    expect(props.setMode).toHaveBeenCalledWith('clues')
    expect(props.focus.flashAt).toHaveBeenCalledWith({ r: 1, c: 1 })
    expect(props.setSheetOpen).not.toHaveBeenCalled()
  })

  it('says why a move was refused, until another clue is selected', () => {
    const draft = draftOf(placement(0, 0), placement(1, 1, { path: [{ r: 1, c: 2 }] }))
    const { result, rerender, props } = mount(draft, { sel: 0, selected: draft.placements[0] })
    act(() => result.current.move(0, { r: 1, c: 2 }))
    expect(result.current.refusal).toEqual({ key: 'moveLetters' })
    expect(props.emit).not.toHaveBeenCalled()
    rerender({ ...props, sel: 1, selected: draft.placements[1] })
    expect(result.current.refusal).toBeNull()
  })

  it('paints the draft as last emitted', () => {
    const { result, props } = mount(draftOf())
    const latest = draftOf()
    latest.cells[0][0] = { role: 'block' }
    props.lastEmitted.current = latest
    result.current.paintCells([{ r: 1, c: 1 }], 'block')
    expect(props.emit.mock.lastCall[0].cells[0][0].role).toBe('block')
    expect(props.emit.mock.lastCall[0].cells[1][1].role).toBe('block')
  })

  it('keeps the size when dropping clues is declined', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { result, props } = mount(draftOf(placement(3, 3)))
    expect(result.current.resize(2, 2)).toBe(false)
    expect(props.emit).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
