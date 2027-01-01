// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import EditorToolbar, { HowToDraw } from './EditorToolbar'

const a = AUTHOR_COPY.en.editor
afterEach(cleanup)

const show = (ui) => render(<AuthorCopyContext value={AUTHOR_COPY.en}>{ui}</AuthorCopyContext>)
const shown = () => document.querySelector('.au-hint:not(.au-hint--off)').textContent

describe('EditorToolbar', () => {
  it('switches modes and shows the hint for the mode and selection', () => {
    const onMode = vi.fn()
    show(<EditorToolbar mode="clues" onMode={onMode} zoom="comfortable" hasSelection />)
    expect(shown()).toBe(a.hintSelected)
    fireEvent.click(screen.getByRole('button', { name: a.cellsMode }))
    expect(onMode).toHaveBeenCalledWith('cells')
  })

  it('disables the modes on a read-only board', () => {
    show(<EditorToolbar mode="cells" zoom="comfortable" readOnly />)
    expect(shown()).toBe(a.hintCells)
    expect(screen.getByRole('button', { name: a.cluesMode }).disabled).toBe(true)
  })

  it('explains how to draw', () => {
    show(<HowToDraw />)
    expect(screen.getByText(a.howToDraw)).toBeTruthy()
  })
})
