// @vitest-environment jsdom
// When the board editor saves a typed clue to the bank, and where focus goes between the clues of a cell. Written
// before the editor was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import {
  clickCell,
  clue,
  en,
  held,
  makeDraft,
  mount,
  openClue,
  path,
  press,
  settle,
  stubBrowser,
  teardown,
  text,
  type,
} from './BoardEditor.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const uncommitted = () => screen.queryByText(en.issues.rules['clue-uncommitted'](), { exact: false })
const saved = () => vi.fn(async (pair) => ({ data: { id: 'n1', ...pair } }))
const drawn = path([0, 1], [0, 2])
const pending = (over) => clue(0, 0, { path: drawn, snapshot: text('שאלה', 'אב'), ...over })
const edited = () => {
  clickCell(0, 0)
  type(en.clues.clue, 'אחרת')
}

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('saving a clue to the bank', () => {
  it('leaves alone a pending clue untouched since opening', () => {
    const onCommitClue = saved()
    mount(makeDraft([pending()]), { onCommitClue })
    clickCell(4, 4)
    expect(onCommitClue).not.toHaveBeenCalled()
  })

  it('saves on "Done", links the clue and drops the entry it replaced', async () => {
    const onCommitClue = saved()
    const onDropClue = vi.fn()
    const api = mount(makeDraft([pending({ clueId: 'old' })]), { onCommitClue, onDropClue })
    edited()
    expect(api.draft.placements[0]).toMatchObject({ replacesId: 'old' })
    expect(onCommitClue).not.toHaveBeenCalled()
    press(en.form.done)
    await settle()
    expect(onCommitClue).toHaveBeenCalledExactlyOnceWith({ clue: 'אחרת', answer: 'אב' })
    expect(api.draft.placements[0].clueId).toBe('n1')
    expect(onDropClue).toHaveBeenCalledExactlyOnceWith('old')
    expect(openClue()).toBeNull()
  })

  it('saves a clue once its path is drawn and another one is selected', async () => {
    const onCommitClue = saved()
    mount(makeDraft([pending({ path: [] })]), { onCommitClue })
    clickCell(0, 0)
    clickCell(0, 1)
    clickCell(0, 2)
    expect(onCommitClue).not.toHaveBeenCalled()
    clickCell(4, 4)
    expect(onCommitClue).toHaveBeenCalledExactlyOnceWith({ clue: 'שאלה', answer: 'אב' })
    await settle()
  })

  it('reports the clue being edited or saved as pending, not as an error', async () => {
    const reply = held()
    const onPending = vi.fn()
    mount(makeDraft([pending()]), { onCommitClue: () => reply.reply, onPending, requireClueId: true })
    expect(uncommitted()).toBeTruthy()
    edited()
    expect(uncommitted()).toBeNull()
    const ids = onPending.mock.lastCall[0]
    expect(ids).toHaveLength(1)
    press(en.form.done)
    expect(onPending.mock.lastCall[0]).toEqual(ids)
    reply.resolve({ error: { reason: 'clueDuplicate' } })
    await settle()
    expect(onPending.mock.lastCall[0]).toEqual([])
    expect(uncommitted()).toBeTruthy()
  })

  it('shows a failure at the clue, and retries on "Done" or a new text only', async () => {
    const onCommitClue = vi.fn(async () => ({ error: { reason: 'clueDuplicate' } }))
    mount(makeDraft([pending(), clue(4, 4)]), { onCommitClue, bank: [] })
    edited()
    press(en.form.done)
    await settle()
    clickCell(4, 4)
    clickCell(0, 0)
    expect(screen.getByRole('alert').textContent).toContain(en.messages.clueDuplicate)
    clickCell(4, 4)
    expect(onCommitClue).toHaveBeenCalledTimes(1)
    clickCell(0, 0)
    press(en.form.done)
    expect(onCommitClue).toHaveBeenCalledTimes(2)
    await settle()
    clickCell(0, 0)
    type(en.clues.clue, 'שלישית')
    expect(screen.queryByRole('alert')).toBeNull()
    clickCell(4, 4)
    expect(onCommitClue).toHaveBeenCalledTimes(3)
    await settle()
  })

  it('drops an entry nothing wants because the clue changed while it was saved', async () => {
    const reply = held()
    const onDropClue = vi.fn()
    const api = mount(makeDraft([pending()]), { onCommitClue: () => reply.reply, onDropClue })
    edited()
    press(en.form.done)
    clickCell(0, 0)
    type(en.clues.clue, 'שלישית')
    reply.resolve({ data: { id: 'n1', clue: 'אחרת', answer: 'אב' } })
    await settle()
    expect(onDropClue).toHaveBeenCalledExactlyOnceWith('n1')
    expect(api.draft.placements[0].clueId).toBeUndefined()
  })
})

describe('"Other clue in this cell"', () => {
  it('keeps focus on the same button of the next form', () => {
    mount(makeDraft([clue(1, 1), clue(1, 1)]))
    clickCell(1, 1)
    press(en.form.otherClue)
    expect(openClue()).toContain(en.form.legend(2))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: en.form.otherClue }))
  })

  it('has it focused before the phone picker opens, so that closing the picker returns there', () => {
    stubBrowser({ phone: true })
    const full = clue(1, 1, { snapshot: text('שאלה', 'אב'), path: path([1, 2], [1, 3]), clueId: 'a' })
    mount(makeDraft([full, clue(1, 1, { path: path([2, 1]) })]), { bank: [], onCommitClue: saved() })
    clickCell(1, 1)
    press(en.form.otherClue)
    fireEvent.click(screen.getByRole('button', { name: en.form.closePicker }))
    expect(openClue()).toContain(en.form.legend(2))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: en.form.otherClue }))
  })
})
