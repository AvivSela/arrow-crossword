// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useEditorFocus } from './useEditorFocus'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const draft = { placements: [] }
let focus
const keep = (hook) => (focus = hook)

function Host({ sel = null, value = draft, onHook = keep }) {
  const hook = useEditorFocus({ draft: value, sel, selected: null, uploading: false, message: null })
  onHook(hook)
  const { root, side, clueInput, otherClueButton, undoButton } = hook.refs
  return (
    <div ref={root}>
      <div ref={side} data-testid="side" />
      <input ref={clueInput} aria-label="clue" />
      <button ref={otherClueButton}>other</button>
      <button ref={undoButton}>undo</button>
      <button data-cell="1-2">cell</button>
    </div>
  )
}

const focused = () => document.activeElement.textContent || document.activeElement.getAttribute('aria-label')

describe('useEditorFocus', () => {
  it('focuses the clue field, the other clue button and Undo only after the change has rendered', () => {
    const { rerender } = render(<Host />)
    focus.focusInputNext()
    expect(focused()).not.toBe('clue')
    rerender(<Host sel={0} />)
    expect(focused()).toBe('clue')

    focus.focusOtherClueNext()
    rerender(<Host sel={1} />)
    expect(focused()).toBe('other')

    focus.focusUndoNext()
    rerender(<Host sel={1} value={{ placements: [] }} />)
    expect(focused()).toBe('undo')
  })

  it('focuses a cell, scrolls it into view and flashes it', () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.useFakeTimers()
    render(<Host />)
    focus.focusCell({ r: 1, c: 2 })
    expect(focused()).toBe('cell')
    focus.revealCell({ r: 1, c: 2 })
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' })
    act(() => focus.flashAt({ r: 1, c: 2 }))
    expect(focus.flash).toEqual({ cell: { r: 1, c: 2 }, n: 1 })
    act(() => vi.advanceTimersByTime(1500))
    expect(focus.flash).toBeNull()
    vi.useRealTimers()
  })
})
