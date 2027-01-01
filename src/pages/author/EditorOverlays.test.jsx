// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import EditorOverlays from './EditorOverlays'

vi.mock('./ClueDock', () => ({ default: () => <div>dock</div> }))
vi.mock('./UndoToast', () => ({ default: ({ kind }) => <div>toast {kind}</div> }))

afterEach(cleanup)

const selection = { sel: 0, selected: {}, formOpen: true, sheetOpen: false, undo: { offered: { kind: 'add' } } }
const show = (props) =>
  render(
    <AuthorCopyContext value={AUTHOR_COPY.en}>
      <EditorOverlays selection={selection} actions={{}} {...props} />
    </AuthorCopyContext>
  ).container.textContent

describe('EditorOverlays', () => {
  it('shows the dock for an open form and the undo offer', () => {
    expect(show()).toBe('docktoast add')
  })

  it('has neither on a read-only board, and no dock behind the picker sheet', () => {
    expect(show({ readOnly: true })).toBe('toast ')
    cleanup()
    expect(show({ selection: { ...selection, sheetOpen: true } })).toBe('toast add')
  })
})
