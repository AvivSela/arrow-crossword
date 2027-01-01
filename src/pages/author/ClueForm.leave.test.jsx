// @vitest-environment jsdom
// ClueForm: when it saves on leaving the field area, where pressing the mouse leaves focus, and the keys back to the
// grid. Written before the form was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { stubBrowser, teardown } from './BoardEditor.harness'
import {
  button,
  en,
  entry,
  field,
  focus,
  mount,
  outside,
  picture,
  placement,
  search,
  withBank,
} from './ClueForm.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const a = en.form
const bank = () => withBank([entry('a', 'שאלה', 'אב')])

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('saving when focus leaves the fields', () => {
  it('saves on leaving for something outside, each time', () => {
    const { props } = mount()
    focus(field(en.clues.clue))
    focus(outside())
    expect(props.onCommit).toHaveBeenCalledTimes(1)
    focus(field(en.clues.answer))
    focus(outside())
    expect(props.onCommit).toHaveBeenCalledTimes(2)
  })

  it('saves when focus goes nowhere', () => {
    const { props } = mount()
    focus(field(en.clues.clue))
    field(en.clues.clue).blur()
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('does not save while focus moves between the fields and the picker', () => {
    const { props, update } = mount(bank())
    focus(field(en.clues.clue))
    focus(field(en.clues.answer))
    focus(search())
    focus(field(en.clues.clue))
    update()
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('saves on leaving for a button of the bottom bar', () => {
    const { props } = mount()
    focus(field(en.clues.clue))
    focus(button(a.done))
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('does not save on the way to "Delete clue", then or on a later render', () => {
    const { props, update } = mount()
    focus(field(en.clues.clue))
    focus(button(a.deleteClue))
    update()
    focus(outside())
    update()
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('saves once when a layout switch removes the focused search box, which fires no blur', () => {
    const { props, update } = mount(bank())
    focus(search())
    update({ phone: true })
    expect(props.onCommit).toHaveBeenCalledTimes(1)
    update({ phone: false })
    update()
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('saves with the newest onCommit when a render removes the focused field', () => {
    const { props, update } = mount()
    focus(field(en.clues.clue))
    const onCommit = vi.fn()
    update({ onCommit, selected: picture() })
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('notices on any later render that focus has silently left', () => {
    const { props, update } = mount(bank())
    focus(search())
    search().remove()
    expect(props.onCommit).not.toHaveBeenCalled()
    update({ committing: true })
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('does not save on a render when the fields never had focus, nor on unmounting', () => {
    const { props, update, unmount } = mount(bank())
    update({ phone: true })
    focus(field(en.clues.clue))
    update({ committing: true })
    unmount()
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('tells which field got focus, but not for the search box or a button', () => {
    const { props } = mount({ ...bank(), onChoosePicture: vi.fn() })
    focus(search())
    focus(button(a.kindText))
    expect(props.onFieldFocus).not.toHaveBeenCalled()
    focus(field(en.clues.clue))
    focus(field(en.clues.answer))
    expect(props.onFieldFocus.mock.calls).toEqual([[field(en.clues.clue)], [field(en.clues.answer)]])
  })

  it('tells that the picture description got focus', () => {
    const { props } = mount({ selected: picture() })
    const alt = screen.getByLabelText(en.editor.pictureAlt)
    focus(alt)
    expect(props.onFieldFocus).toHaveBeenCalledExactlyOnceWith(alt)
  })
})

describe('pressing the mouse', () => {
  it('keeps focus when pressing anything but an input in the field area', () => {
    mount({ ...bank(), onChoosePicture: vi.fn() })
    expect(fireEvent.mouseDown(button(a.kindPicture))).toBe(false)
    expect(fireEvent.mouseDown(screen.getByText(a.backHint))).toBe(false)
    expect(fireEvent.mouseDown(screen.getByRole('option'))).toBe(false)
    expect(fireEvent.mouseDown(field(en.clues.clue))).toBe(true)
    expect(fireEvent.mouseDown(search())).toBe(true)
  })

  it('keeps focus when pressing "Delete clue", but not the rest of the bottom bar', () => {
    const { props } = mount({ finished: true, sharedCell: [0, 1] })
    expect(fireEvent.mouseDown(button(a.deleteClue))).toBe(false)
    for (const name of [a.clearPath, a.extendPath, a.otherClue, a.done])
      expect(fireEvent.mouseDown(button(name))).toBe(true)
    fireEvent.click(button(a.deleteClue))
    expect(props.onDelete).toHaveBeenCalledTimes(1)
  })

  it('focuses the phone picker button by hand, without saving', () => {
    const { props } = mount({ ...bank(), phone: true })
    focus(field(en.clues.clue))
    expect(fireEvent.mouseDown(button(a.pick))).toBe(false)
    expect(document.activeElement).toBe(button(a.pick))
    fireEvent.click(button(a.pick))
    expect(props.onSheetOpen).toHaveBeenCalledTimes(1)
    expect(props.onCommit).not.toHaveBeenCalled()
  })
})

describe('the keys back to the grid', () => {
  const key = (el, k, init) => fireEvent.keyDown(el, { key: k, ...init })

  it.each(['F2', 'Escape'])('%s goes back from a field or a button', (k) => {
    const { props } = mount()
    expect(key(field(en.clues.clue), k)).toBe(false)
    expect(key(button(a.done), k)).toBe(false)
    expect(props.onBackToGrid).toHaveBeenCalledTimes(2)
  })

  it.each([{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }])(
    'is left alone with %o',
    (init) => {
      const { props } = mount()
      key(field(en.clues.clue), 'F2', init)
      key(field(en.clues.clue), 'Escape', init)
      expect(props.onBackToGrid).not.toHaveBeenCalled()
    }
  )

  it('ignores other keys, and Shift does not stop F2', () => {
    const { props } = mount()
    expect(key(field(en.clues.clue), 'a')).toBe(true)
    expect(props.onBackToGrid).not.toHaveBeenCalled()
    key(field(en.clues.clue), 'F2', { shiftKey: true })
    expect(props.onBackToGrid).toHaveBeenCalledTimes(1)
  })

  it('leaves Escape to the search box, and F2 still works there', () => {
    const { props } = mount(withBank([]))
    key(search(), 'Escape')
    expect(props.onBackToGrid).not.toHaveBeenCalled()
    key(search(), 'F2')
    expect(props.onBackToGrid).toHaveBeenCalledTimes(1)
  })

  it('gives the first Escape to an open suggestion list', () => {
    const { props } = mount({ ...bank(), selected: placement() })
    const input = field(en.clues.clue)
    focus(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    key(input, 'Escape')
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(props.onBackToGrid).not.toHaveBeenCalled()
    key(input, 'Escape')
    expect(props.onBackToGrid).toHaveBeenCalledTimes(1)
  })

  it('means something else inside the phone picker sheet', () => {
    const { props } = mount({ ...bank(), phone: true, sheetOpen: true })
    key(button(a.closePicker), 'F2')
    key(search(), 'F2')
    expect(props.onBackToGrid).not.toHaveBeenCalled()
  })

  it('names F2 at the fields, unless read-only', () => {
    const { update } = mount()
    for (const name of [en.clues.clue, en.clues.answer])
      expect(field(name).getAttribute('aria-keyshortcuts')).toBe('F2')
    expect(screen.getByText(a.backHint)).toBeTruthy()
    update({ readOnly: true })
    expect(field(en.clues.clue).hasAttribute('aria-keyshortcuts')).toBe(false)
    expect(field(en.clues.clue).hasAttribute('aria-describedby')).toBe(false)
    expect(screen.queryByText(a.backHint)).toBeNull()
  })
})
