// @vitest-environment jsdom
// The board editor's undo, and what clears the selection and the offer. Written before the editor was split, to pin
// what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import {
  cell,
  clickCell,
  clue,
  en,
  field,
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

const e = en.editor
const legend = (n) => en.form.legend(n)
const linked = (id, clueText, answer, over) => ({ clueId: id, snapshot: text(clueText, answer), ...over })
const offer = (kind) => screen.queryByText(e.undoable[kind])
const size = (label, value) => {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
  return input
}
const drag = (from, r, c) => {
  const dataTransfer = { setData() {} }
  fireEvent.dragStart(cell(...from).querySelector('[draggable="true"]'), { dataTransfer })
  fireEvent.drop(cell(r, c), { dataTransfer })
}

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('a draft replaced from outside', () => {
  it('drops the selection and the undo offer', () => {
    const api = mount(makeDraft())
    clickCell(2, 2)
    expect(openClue()).toBe(legend(1))
    // The same placements, so only the replacement can end the offer.
    api.replace({ ...api.draft, title: 'אחר' })
    expect(openClue()).toBeNull()
    expect(offer('add')).toBeNull()
  })

  it('saves a pending clue of the new draft at once', async () => {
    const onCommitClue = vi.fn(async (pair) => ({ data: { id: 'n1', ...pair } }))
    const api = mount(makeDraft(), { onCommitClue })
    api.replace(makeDraft([clue(0, 0, { path: path([0, 1], [0, 2]), snapshot: text('שאלה', 'אב') })]))
    expect(onCommitClue).toHaveBeenCalledWith({ clue: 'שאלה', answer: 'אב' })
    await settle()
    expect(api.draft.placements[0].clueId).toBe('n1')
  })
})

describe('resize', () => {
  it('asks before dropping clues, and changes nothing when declined', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const api = mount(makeDraft([clue(4, 4)]))
    const rows = size(e.rows, '3')
    expect(confirm).toHaveBeenCalledWith(e.confirmShrink(1))
    expect(api.changes).toBe(0)
    expect(rows.value).toBe('5')
  })

  it('drops the clues left outside, the selection and the undo offer', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const api = mount(makeDraft([clue(0, 0, { path: path([0, 1]) }), clue(0, 0, { path: path([1, 0], [2, 0]) })]))
    clickCell(2, 2)
    size(e.cols, '2')
    expect(api.draft.cols).toBe(2)
    expect(api.draft.cells[0]).toHaveLength(2)
    expect(api.draft.placements).toHaveLength(2)
    expect(openClue()).toBeNull()
    expect(offer('add')).toBeNull()
  })

  it('clears the selection and the offer when nothing is dropped too', () => {
    mount(makeDraft())
    clickCell(2, 2)
    size(e.rows, '6')
    expect(openClue()).toBeNull()
    expect(offer('add')).toBeNull()
  })
})

describe('undo', () => {
  it('takes back an added clue, selecting the one selected before and focusing the tapped cell', () => {
    const api = mount(makeDraft([clue(0, 0, { snapshot: text('שאלה', 'א'), path: path([0, 1]) })]))
    clickCell(0, 0)
    clickCell(3, 3)
    press(e.undo)
    expect(api.draft.placements).toHaveLength(1)
    expect(openClue()).toBe(legend(1))
    expect(document.activeElement).toBe(cell(3, 3))
  })

  it('brings a deleted clue back in its place, focusing its cell', () => {
    const api = mount(makeDraft([clue(1, 1), clue(3, 3)]))
    const first = api.draft.placements[0]
    clickCell(1, 1)
    press(en.form.deleteClue)
    expect(openClue()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: e.undo }))
    press(e.undo)
    expect(api.draft.placements[0]).toBe(first)
    expect(openClue()).toBe(legend(1))
    expect(document.activeElement).toBe(cell(1, 1))
  })

  it('puts focus on the clue cell when the offer is dismissed', () => {
    mount(makeDraft([clue(1, 1)]))
    clickCell(1, 1)
    press(en.form.deleteClue)
    press(e.dismiss)
    expect(offer('delete')).toBeNull()
    expect(document.activeElement).toBe(cell(1, 1))
  })

  it('moves a dragged clue, asking before its path is cleared, and takes the move back', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const drawn = clue(0, 0, { path: path([0, 1], [0, 2]) })
    const api = mount(makeDraft([drawn]))
    drag([0, 0], 4, 4)
    expect(confirm).toHaveBeenCalledWith(e.confirmClearPath)
    expect(api.changes).toBe(0)
    confirm.mockReturnValue(true)
    drag([0, 0], 4, 4)
    expect(api.draft.placements[0]).toMatchObject({ clueCellPos: { r: 4, c: 4 }, path: [] })
    expect(openClue()).toBe(legend(1))
    press(e.undo)
    expect(api.draft.placements[0]).toEqual(drawn)
    expect(document.activeElement).toBe(cell(0, 0))
  })

  it('says why a clue cannot move to a cell', () => {
    const api = mount(makeDraft([clue(0, 0)], { blocks: ['2-2'] }))
    drag([0, 0], 2, 2)
    expect(screen.getByText(en.messages.moveBlocked)).toBeTruthy()
    expect(api.changes).toBe(0)
    expect(openClue()).toBe(legend(1))
  })
})

describe('undo of a pick', () => {
  const bank = [{ id: 'txt', clue: 'חדשה', answer: 'דהו', archived_at: null }]
  const props = () => ({
    bank,
    onCommitClue: vi.fn(),
    onDropClue: vi.fn(),
    onUploadImage: vi.fn(),
  })
  const pick = () => fireEvent.click(screen.getByRole('option', { name: /חדשה/, hidden: true }))
  const drawn = path([0, 2], [0, 3], [0, 4])
  const pictured = () =>
    clue(0, 1, {
      path: drawn,
      pictureAt: { r: 0, c: 0 },
      clueId: 'pic',
      snapshot: { clue: 'תיאור', answer: 'אבג', image: 'x.png' },
    })

  it('puts back the text and the link, and focuses the field', () => {
    const before = clue(0, 0, linked('old', 'ישנה', 'אבג', { path: path([0, 1], [0, 2], [0, 3]) }))
    const given = props()
    const api = mount(makeDraft([before]), given)
    clickCell(0, 0)
    pick()
    expect(api.draft.placements[0].clueId).toBe('txt')
    expect(given.onDropClue).toHaveBeenCalledWith('old')
    press(e.undo)
    expect(api.draft.placements[0]).toEqual(before)
    expect(document.activeElement).toBe(field(en.clues.clue))
    expect(offer('pick')).toBeNull()
  })

  it('gives a picture back its cells', () => {
    const api = mount(makeDraft([pictured()]), props())
    clickCell(0, 0)
    pick()
    expect(api.draft.placements[0].pictureAt).toBeUndefined()
    press(e.undo)
    expect(api.draft.placements[0]).toEqual(pictured())
  })

  it('is refused when the cells of the picture are taken by now', () => {
    const api = mount(makeDraft([pictured()]), props())
    clickCell(0, 0)
    pick()
    press(e.cellsMode)
    clickCell(1, 0)
    const after = api.draft
    press(e.undo)
    expect(screen.getByText(en.messages.imageSpace)).toBeTruthy()
    expect(api.draft).toBe(after)
    expect(offer('pick')).toBeNull()
  })

  it('ends when the text is edited', () => {
    const before = clue(0, 0, linked('old', 'ישנה', 'אבג', { path: path([0, 1], [0, 2], [0, 3]) }))
    mount(makeDraft([before]), props())
    clickCell(0, 0)
    pick()
    type(en.clues.clue, 'אחרת')
    expect(offer('pick')).toBeNull()
  })
})
