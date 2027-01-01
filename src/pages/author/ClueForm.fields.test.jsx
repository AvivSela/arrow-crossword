// @vitest-environment jsdom
// ClueForm: its messages about the answer, what the fields are described by, and the buttons around them. Written
// before the form was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { FITTING_CLUE_LENGTH } from '../../validateBoard'
import { stubBrowser, teardown } from './BoardEditor.harness'
import {
  button,
  described,
  en,
  field,
  mount,
  picture,
  placement,
  queryButton,
  type,
  withBank,
} from './ClueForm.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const a = en.form
const notHebrew = en.messages.answerNotHebrew
const side = (index, letter, at) => ({ index, letter, at })
const other = (index, clue) => placement({ clue, clueCellPos: { r: index, c: 0 } })
const placements = [placement(), other(1, 'שני'), other(2, '')]
const clashes = [
  { cell: drawn0(), sides: [side(1, 'ג', 3), side(0, 'א', 1)] },
  { cell: drawn0(), sides: [side(0, 'ב', 2), side(2, 'ד', 4)] },
  { cell: drawn0(), sides: [side(1, 'ה', 1), side(2, 'ו', 1)] },
]
function drawn0() {
  return { r: 0, c: 1 }
}
const clashWith = (at, letter, name, otherLetter) =>
  en.issues.rules['crossing-agreement']({ at, letter, other: name, otherLetter })
const first = clashWith(1, 'א', en.issues.clue(2, 'שני'), 'ג')
const second = clashWith(2, 'ב', en.issues.clue(3, ''), 'ד')
const state = (letters) => screen.getByText(a.letters(letters, 2)).className

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('messages about the answer', () => {
  it('words each clash from this clue’s side, and no other clue’s', () => {
    mount({ clashes, placements })
    expect([...document.querySelectorAll('.au-clash')].map((el) => el.textContent)).toEqual([first, second])
  })

  it('describes the answer by its clashes, then the alphabet, then the key', () => {
    mount({ clashes, placements, selected: placement({ answer: 'ab' }) })
    expect(described(field(en.clues.answer))).toEqual([first + second, notHebrew, a.backHint])
    expect(described(field(en.clues.clue))).toEqual([a.backHint])
    expect(field(en.clues.answer).getAttribute('aria-invalid')).toBe('true')
    expect(field(en.clues.clue).hasAttribute('aria-invalid')).toBe(false)
    expect(screen.getByRole('alert').textContent).toBe(notHebrew)
  })

  it('keeps the messages in the description when read-only, without the key', () => {
    mount({ clashes, placements, selected: placement({ answer: 'ab' }), readOnly: true })
    expect(described(field(en.clues.answer))).toEqual([first + second, notHebrew])
    expect(described(field(en.clues.clue))).toEqual([])
  })

  it('has only the key to say about an answer with nothing wrong, empty or not', () => {
    const { update } = mount()
    for (const answer of ['', 'אב', 'א ב']) {
      update({ selected: placement({ answer }) })
      expect(described(field(en.clues.answer))).toEqual([a.backHint])
      expect(field(en.clues.answer).hasAttribute('aria-invalid')).toBe(false)
      expect(screen.queryByRole('alert')).toBeNull()
    }
  })

  it('counts the letters without spaces against the path', () => {
    const { update } = mount()
    expect(state(0)).toBe('au-state au-state--bad')
    update({ selected: placement({ answer: 'א ב' }) })
    expect(state(2)).toBe('au-state au-state--ok')
    update({ selected: placement({ answer: 'אבג' }) })
    expect(state(3)).toBe('au-state au-state--bad')
    update({ selected: placement({ answer: 'ab' }) })
    expect(state(2)).toBe('au-state au-state--bad')
  })
})

describe('the text fields', () => {
  it('are right-to-left Hebrew with their own values', () => {
    mount({ selected: placement({ clue: 'שאלה', answer: 'אב' }) })
    for (const [name, value, hint] of [
      [en.clues.clue, 'שאלה', a.clue],
      [en.clues.answer, 'אב', a.answer],
    ]) {
      const input = field(name)
      expect([input.value, input.dir, input.lang, input.placeholder]).toEqual([value, 'rtl', 'he', hint])
    }
  })

  it('report edits and save on Enter only', () => {
    const { props } = mount()
    type(field(en.clues.clue), 'חדש')
    expect(props.onEdit).toHaveBeenCalledExactlyOnceWith('clue', 'חדש')
    expect(field(en.clues.clue).value).toBe('חדש')
    fireEvent.keyDown(field(en.clues.clue), { key: 'a' })
    expect(props.onCommit).not.toHaveBeenCalled()
    fireEvent.keyDown(field(en.clues.answer), { key: 'Enter' })
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('give the input ref to the clue field', () => {
    const { props } = mount()
    expect(props.inputRef.current).toBe(field(en.clues.clue))
  })

  it('show a long clue in full, hidden from screen readers', () => {
    const fits = 'א'.repeat(FITTING_CLUE_LENGTH)
    const { update } = mount({ selected: placement({ clue: `  ${fits}  ` }) })
    expect(document.querySelector('.au-fulltext')).toBeNull()
    update({ selected: placement({ clue: `${fits}א` }) })
    const full = document.querySelector('.au-fulltext')
    expect(full.textContent).toBe(`${fits}א`)
    expect(full.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('the definition', () => {
  const pressed = (name) => button(name).getAttribute('aria-pressed')

  it('offers no choice of kind without pictures', () => {
    mount()
    expect(queryButton(a.kindText)).toBeNull()
  })

  it('changes kind with the button not pressed', () => {
    const onChoosePicture = vi.fn()
    const { props, update } = mount({ onChoosePicture, uploadStatus: <p>status</p> })
    expect([pressed(a.kindText), pressed(a.kindPicture)]).toEqual(['true', 'false'])
    fireEvent.click(button(a.kindText))
    expect(props.onRemovePicture).not.toHaveBeenCalled()
    fireEvent.click(button(a.kindPicture))
    expect(onChoosePicture).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('status')).toHaveLength(1)
    update({ selected: picture() })
    expect([pressed(a.kindText), pressed(a.kindPicture)]).toEqual(['false', 'true'])
    fireEvent.click(button(a.kindPicture))
    expect(onChoosePicture).toHaveBeenCalledTimes(1)
    fireEvent.click(button(a.kindText))
    expect(props.onRemovePicture).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('status')).toHaveLength(1)
  })

  it('disables a kind there is no handler for', () => {
    mount({ selected: picture(), onRemovePicture: undefined })
    expect(button(a.kindText).disabled).toBe(true)
    expect(button(a.kindPicture).disabled).toBe(false)
    expect(queryButton(en.editor.replacePicture)).toBeNull()
  })

  it('passes a picture its handlers, and saves on Enter in its description', () => {
    const onChoosePicture = vi.fn()
    const canMovePicture = vi.fn((to) => to.r === 1)
    const { props } = mount({ selected: picture(), onChoosePicture, canMovePicture })
    const alt = screen.getByLabelText(en.editor.pictureAlt)
    expect(screen.queryByLabelText(en.clues.clue, { selector: '.au-input--board' })).toBeNull()
    expect(alt.getAttribute('aria-keyshortcuts')).toBe('F2')
    type(alt, 'תיאור')
    expect(props.onEdit).toHaveBeenCalledExactlyOnceWith('clue', 'תיאור')
    fireEvent.keyDown(alt, { key: 'Enter' })
    expect(props.onCommit).toHaveBeenCalledTimes(1)
    fireEvent.click(button(en.editor.replacePicture))
    expect(onChoosePicture).toHaveBeenCalledTimes(1)
    expect(button(en.editor.moveUp).getAttribute('aria-disabled')).toBe('false')
    expect(button(en.editor.moveDown).getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button(en.editor.moveLeft))
    expect(props.onMovePicture).toHaveBeenCalledExactlyOnceWith({ r: 2, c: 3 })
  })

  it('passes a picture its upload and missing state', () => {
    const { update } = mount({ selected: picture(), onChoosePicture: vi.fn(), uploading: true })
    expect(button(en.editor.replacePicture).disabled).toBe(true)
    expect(screen.getByRole('img').getAttribute('src')).toBe('cat.png')
    update({ pictureProblem: { rule: 'image-missing' } })
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText(en.issues.rules['image-missing']())).toBeTruthy()
  })
})

describe('around the fields', () => {
  const legend = () => document.querySelector('legend').textContent

  it('numbers the clue, and its place in a shared cell', () => {
    const { update } = mount({ index: 2, sharedCell: [2] })
    expect(legend()).toBe(a.legend(3))
    update({ sharedCell: [0, 2] })
    expect(legend()).toBe(`${a.legend(3)} · ${a.inCell(2, 2)}`)
  })

  it('calls back from the bottom bar', () => {
    const { props } = mount({ finished: true, sharedCell: [0] })
    for (const [name, callback] of [
      [a.clearPath, props.onClearPath],
      [a.extendPath, props.onToggleExtend],
      [a.deleteClue, props.onDelete],
      [a.addSecond, props.onAddSecond],
      [a.done, props.onDone],
    ]) {
      fireEvent.click(button(name))
      expect(callback).toHaveBeenCalledTimes(1)
    }
  })

  it('offers "Extend path" for a finished path only, as a toggle', () => {
    const { update } = mount()
    expect(queryButton(a.extendPath)).toBeNull()
    update({ finished: true })
    expect(button(a.extendPath).getAttribute('aria-pressed')).toBe('false')
    update({ extending: true })
    expect(button(a.extendPath).getAttribute('aria-pressed')).toBe('true')
  })

  it('offers a second clue or the other one, by how full the cell is', () => {
    const { props, update } = mount()
    expect(button(a.addSecond)).toBeTruthy()
    expect(queryButton(a.otherClue)).toBeNull()
    expect(screen.queryByText(a.cellFull)).toBeNull()
    update({ sharedCell: [0, 1] })
    expect(queryButton(a.addSecond)).toBeNull()
    expect(screen.getByText(a.cellFull)).toBeTruthy()
    expect(props.otherClueRef.current).toBe(button(a.otherClue))
    fireEvent.click(button(a.otherClue))
    expect(props.onOtherClue).toHaveBeenCalledTimes(1)
    update({ sharedCell: [0], selected: picture() })
    expect(queryButton(a.addSecond)).toBeNull()
  })

  it('disables everything when read-only', () => {
    mount({ ...withBank(), readOnly: true })
    expect(document.querySelector('fieldset').disabled).toBe(true)
  })
})
