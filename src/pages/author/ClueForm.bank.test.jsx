// @vitest-environment jsdom
// ClueForm and the clue bank: the status line, the suggestion list and the phone's picker sheet. Written before the
// form was split, to pin what it does.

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
  picture,
  placement,
  queryButton,
  search,
  type,
  withBank,
} from './ClueForm.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const a = en.form
const cat = entry('a', 'חתול', 'אב', { created_at: '2027-01-03' })
const dog = entry('b', 'כלב', 'גד', { created_at: '2027-01-02' })
const long = entry('c', 'ארוך', 'אבג')
const options = () => screen.queryAllByRole('option').map((o) => o.textContent)
const key = (el, k) => fireEvent.keyDown(el, { key: k })

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('the bank status', () => {
  const linked = placement({ clueId: 'a', answer: 'אב' })
  const error = { key: 'clueDuplicate' }
  it.each([
    ['linked', { selected: linked, committing: true, commitError: error, readOnly: true }, a.fromBank],
    ['a link not read', { selected: placement({ clueId: 'a' }), ready: true }, a.willSave],
    ['an answer with no link', { selected: placement({ answer: 'אב' }) }, a.willSaveWhenFits],
    ['being saved', { committing: true, commitError: error, readOnly: true, ready: true }, a.saving],
    ['failed', { commitError: error, ready: true }, a.notSaved],
    ['read-only', { readOnly: true, ready: true }, a.notSaved],
    ['ready', { ready: true }, a.willSave],
    ['not ready', {}, a.willSaveWhenFits],
  ])('says so when %s', (_, props, message) => {
    mount({ ...withBank(), ...props })
    const status = screen.getAllByRole('status')[0]
    expect(status.textContent).toBe(message)
    expect(status.className).toBe(message === a.fromBank ? 'au-state au-state--ok' : 'au-state')
  })

  it.each([
    ['no bank', { onCommitClue: vi.fn() }],
    ['no way to save', { bank: [cat] }],
  ])('is not shown with %s, nor is the picker', (_, props) => {
    mount({ ...props, commitError: error })
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('listbox', { hidden: true })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(queryButton(a.pick)).toBeNull()
  })

  it('shows why a save failed', () => {
    const { update } = mount({ ...withBank(), commitError: error })
    expect(screen.getByRole('alert').textContent).toBe(en.messages.clueDuplicate)
    update({ commitError: { raw: 'boom' } })
    expect(screen.getByRole('alert').textContent).toBe('boom')
  })

  it('has no picker when read-only', () => {
    mount({ ...withBank([cat]), readOnly: true })
    expect(screen.queryByRole('listbox', { hidden: true })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

describe('the suggestion list', () => {
  it('lists what fits the path, as a combobox of both fields and the search box', () => {
    mount(withBank([cat, dog, long]))
    const list = screen.getByRole('listbox')
    for (const input of [field(en.clues.clue), field(en.clues.answer), search()]) {
      expect(input.getAttribute('role')).toBe('combobox')
      expect(input.getAttribute('aria-controls')).toBe(list.id)
      expect(input.getAttribute('aria-expanded')).toBe('true')
    }
    expect(options()).toEqual(['חתולאב', 'כלבגד'])
  })

  it('marks crossings, entries used here, and sorts by last use', () => {
    const { update } = mount({ ...withBank([cat, dog]), lastUsed: new Map([['b', '2027-01-01']]) })
    expect(options()).toEqual(['כלבגד', 'חתולאב'])
    update({ usedHere: new Set(['b']) })
    expect(options()).toEqual(['חתולאב', `כלבגד${a.used}`])
    update({ pattern: ['ג', null] })
    expect(options()).toEqual([`כלבגד${a.used}`])
  })

  it('narrows as a field is typed in, and reports the edit', () => {
    const { props } = mount(withBank([cat, dog]))
    type(field(en.clues.clue), 'כל')
    expect(props.onEdit).toHaveBeenLastCalledWith('clue', 'כל')
    expect(options()).toEqual(['כלבגד'])
    type(field(en.clues.answer), 'אב')
    expect(props.onEdit).toHaveBeenLastCalledWith('answer', 'אב')
    expect(options()).toEqual(['חתולאב'])
  })

  it('picks with the arrows and Enter, which then does not save', () => {
    const { props } = mount(withBank([cat, dog]))
    const input = field(en.clues.answer)
    focus(input)
    expect(key(input, 'ArrowDown')).toBe(false)
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id)
    expect(field(en.clues.clue).hasAttribute('aria-activedescendant')).toBe(false)
    key(input, 'Enter')
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(cat)
    expect(props.onCommit).not.toHaveBeenCalled()
  })

  it('saves on Enter with nothing active', () => {
    const { props } = mount(withBank([cat]))
    key(field(en.clues.clue), 'Enter')
    key(field(en.clues.answer), 'Enter')
    expect(props.onCommit).toHaveBeenCalledTimes(2)
  })

  it('picks with a click', () => {
    const { props } = mount(withBank([cat, dog]))
    fireEvent.click(screen.getByText('כלב'))
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(dog)
  })

  it('goes to the clue field for "Write a new clue"', () => {
    const { props } = mount(withBank([]))
    fireEvent.click(button(a.writeNew))
    expect(props.inputRef.current).toBe(field(en.clues.clue))
    expect(document.activeElement).toBe(field(en.clues.clue))
  })

  it('goes to the answer field for a picture', () => {
    const { props } = mount({ ...withBank([]), selected: picture() })
    fireEvent.click(button(a.writeNew))
    expect(props.inputRef.current).toBe(field(en.clues.answer))
    expect(document.activeElement).toBe(field(en.clues.answer))
  })
})

describe('the phone picker sheet', () => {
  const phone = (over) => mount({ ...withBank([cat, dog]), phone: true, ...over })
  const dialog = () => screen.queryByRole('dialog')

  it('has plain fields and a button in place of the list', () => {
    const { props } = phone()
    expect(field(en.clues.clue).hasAttribute('role')).toBe(false)
    expect(screen.queryByRole('listbox', { hidden: true })).toBeNull()
    expect(dialog()).toBeNull()
    type(field(en.clues.clue), 'כל')
    key(field(en.clues.clue), 'Enter')
    expect(props.onEdit).toHaveBeenCalledWith('clue', 'כל')
    expect(props.onCommit).toHaveBeenCalledTimes(1)
  })

  it('is open only while asked for, and unfiltered by what was typed in the fields', () => {
    const { update } = phone()
    type(field(en.clues.clue), 'כל')
    update({ sheetOpen: true })
    expect(dialog().open).toBe(true)
    expect(options()).toEqual(['חתולאב', 'כלבגד'])
    update({ sheetOpen: false })
    expect(dialog()).toBeNull()
  })

  it('closes after a pick', () => {
    const { props } = phone({ sheetOpen: true })
    fireEvent.click(screen.getByText('חתול'))
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(cat)
    expect(props.onSheetClose).toHaveBeenCalledTimes(1)
  })

  it('forgets its search when closed', () => {
    const { props, update } = phone({ sheetOpen: true })
    type(search(), 'כל')
    expect(options()).toEqual(['כלבגד'])
    fireEvent.click(button(a.closePicker))
    expect(props.onSheetClose).toHaveBeenCalledTimes(1)
    update({ sheetOpen: false })
    update({ sheetOpen: true })
    expect(options()).toEqual(['חתולאב', 'כלבגד'])
    expect(search().value).toBe('')
  })

  it('leaves Escape in the search box to the dialog', () => {
    const { props } = phone({ sheetOpen: true })
    key(search(), 'Escape')
    expect(props.onSheetClose).toHaveBeenCalledTimes(1)
    expect(props.onBackToGrid).not.toHaveBeenCalled()
  })

  it('closes first and then focuses the clue field for "Write a new clue"', () => {
    const { props } = phone({ bank: [], sheetOpen: true })
    fireEvent.click(button(a.writeNew))
    expect(props.onSheetClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(field(en.clues.clue))
  })
})
