// @vitest-environment jsdom
// What a click, a paint stroke and F2 do in the board editor's grid. Written before the editor was split, to pin what
// it does.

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
  stubBrowser,
  teardown,
  text,
} from './BoardEditor.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const e = en.editor
const legend = (n) => en.form.legend(n)
const picture = (over) =>
  clue(0, 0, { pictureAt: { r: 0, c: 0 }, snapshot: { clue: '', answer: '', image: 'x.png' }, ...over })
const role = (api, r, c) => api.draft.cells[r][c].role

beforeEach(() => stubBrowser())
afterEach(teardown)

describe('a click in clues mode', () => {
  it('adds a clue in a free cell, selects it and offers to undo', () => {
    const api = mount(makeDraft())
    clickCell(2, 2)
    expect(api.draft.placements).toEqual([clue(2, 2)])
    expect(openClue()).toBe(legend(1))
    expect(screen.getByText(e.undoable.add)).toBeTruthy()
  })

  it('does nothing on a blocked cell, or on a path cell with no clue', () => {
    const api = mount(makeDraft([clue(0, 0, { path: path([0, 1]) })], { blocks: ['3-3'] }))
    clickCell(3, 3)
    clickCell(0, 1)
    expect(api.changes).toBe(0)
    expect(openClue()).toBeNull()
  })

  it('selects the clue of a cell, and in a shared cell the other one on a second click', () => {
    const api = mount(makeDraft([clue(1, 1), clue(1, 1), clue(3, 3)]))
    clickCell(3, 3)
    expect(openClue()).toBe(legend(3))
    clickCell(1, 1)
    expect(openClue()).toContain(legend(1))
    clickCell(1, 1)
    expect(openClue()).toContain(legend(2))
    clickCell(1, 1)
    expect(openClue()).toContain(legend(1))
    expect(api.changes).toBe(0)
  })

  it('selects the picture clue from any of its cells', () => {
    mount(makeDraft([clue(4, 4), picture()]))
    clickCell(1, 1)
    expect(openClue()).toBe(legend(2))
  })

  it('draws the path cell by cell, and removes the last cell on a second click', () => {
    const api = mount(makeDraft([clue(0, 0)]))
    clickCell(0, 0)
    clickCell(0, 1)
    clickCell(0, 2)
    expect(api.draft.placements[0].path).toEqual(path([0, 1], [0, 2]))
    clickCell(0, 2)
    expect(api.draft.placements[0].path).toEqual(path([0, 1]))
    expect(api.draft.placements).toHaveLength(1)
  })

  it('starts a picture clue path beside any of the picture cells, moving the clue cell there', () => {
    const api = mount(makeDraft([picture()]))
    clickCell(0, 0)
    clickCell(1, 2)
    expect(api.draft.placements[0]).toMatchObject({ clueCellPos: { r: 1, c: 1 }, path: path([1, 2]) })
  })

  it('refuses a second turn and says why, until the path changes or the selection does', () => {
    const drawn = clue(0, 0, { path: path([0, 1], [0, 2]) })
    const api = mount(makeDraft([drawn, clue(4, 4)]))
    clickCell(0, 0)
    clickCell(1, 2)
    expect(screen.getByText(en.messages.pathTurn)).toBeTruthy()
    expect(api.changes).toBe(0)
    clickCell(4, 4)
    expect(screen.queryByText(en.messages.pathTurn)).toBeNull()
    clickCell(0, 0)
    expect(screen.queryByText(en.messages.pathTurn)).toBeNull()
    clickCell(1, 2)
    clickCell(0, 3)
    expect(screen.queryByText(en.messages.pathTurn)).toBeNull()
  })

  it('adds a new clue beside a finished path, and extends it once "Extend path" is on', () => {
    const full = clue(0, 0, { path: path([0, 1], [0, 2]), snapshot: text('שאלה', 'אב') })
    const api = mount(makeDraft([full]))
    clickCell(0, 0)
    clickCell(0, 3)
    expect(api.draft.placements).toHaveLength(2)
    clickCell(0, 0)
    press(en.form.extendPath)
    clickCell(1, 2)
    expect(api.draft.placements[0].path).toEqual(path([0, 1], [0, 2]))
    clickCell(0, 4)
    expect(api.draft.placements).toHaveLength(3)
    clickCell(0, 0)
    press(en.form.extendPath)
    clickCell(1, 0)
    expect(api.draft.placements).toHaveLength(4)
  })

  it('does nothing when read-only', () => {
    const api = mount(makeDraft([clue(1, 1)]), { readOnly: true })
    clickCell(2, 2)
    clickCell(1, 1)
    fireEvent.keyDown(cell(1, 1), { key: 'F2' })
    expect(api.changes).toBe(0)
    expect(openClue()).toBeNull()
  })
})

describe('cells mode', () => {
  it('toggles a cell between block and open', () => {
    const api = mount(makeDraft())
    press(e.cellsMode)
    clickCell(2, 2)
    expect(role(api, 2, 2)).toBe('block')
    clickCell(2, 2)
    expect(role(api, 2, 2)).toBe('open')
    expect(api.draft.placements).toEqual([])
  })

  it('does not block a cell under a picture, but opens one that is blocked', () => {
    const api = mount(makeDraft([picture()], { blocks: ['1-1'] }))
    press(e.cellsMode)
    clickCell(0, 1)
    expect(api.changes).toBe(0)
    clickCell(1, 1)
    expect(role(api, 1, 1)).toBe('open')
    clickCell(1, 1)
    expect(api.changes).toBe(1)
  })

  const mouse = (type, target) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, buttons: 1 })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    fireEvent(target, event)
  }

  it('paints a stroke, leaving clues, paths and pictures alone', () => {
    const api = mount(makeDraft([clue(2, 1, { path: path([2, 2]) }), picture({ clueCellPos: { r: 2, c: 3 } })]))
    const moved = { ...api.draft.placements[1], pictureAt: { r: 2, c: 3 } }
    api.replace({ ...api.draft, placements: [api.draft.placements[0], moved] })
    press(e.cellsMode)
    mouse('pointerdown', cell(2, 0))
    mouse('pointerover', cell(2, 4))
    expect([0, 1, 2, 3, 4].map((c) => role(api, 2, c))).toEqual(['block', 'open', 'open', 'open', 'open'])
  })

  it('builds each part of a stroke on the draft last emitted, before the parent re-renders', () => {
    const api = mount(makeDraft())
    press(e.cellsMode)
    api.frozen = true
    mouse('pointerdown', cell(0, 0))
    mouse('pointerover', cell(0, 1))
    mouse('pointerover', cell(0, 2))
    expect(api.draft.cells[0].map((q) => q.role)).toEqual(['block', 'block', 'block', 'open', 'open'])
  })
})

describe('F2', () => {
  const f2 = (r, c) => fireEvent.keyDown(cell(r, c), { key: 'F2' })

  it('goes to the fields of the clue in the cell, or of the selected one', () => {
    mount(makeDraft([clue(0, 0), clue(2, 2)]))
    f2(4, 4)
    expect(openClue()).toBeNull()
    f2(2, 2)
    expect(openClue()).toBe(legend(2))
    expect(document.activeElement).toBe(field(en.clues.clue))
    cell(4, 4).focus()
    f2(4, 4)
    expect(document.activeElement).toBe(field(en.clues.clue))
    f2(0, 0)
    expect(openClue()).toBe(legend(1))
    expect(document.activeElement).toBe(field(en.clues.clue))
  })

  it('goes to the answer of a picture clue, which has no clue field', () => {
    mount(makeDraft([picture()]))
    f2(1, 1)
    expect(document.activeElement).toBe(field(en.clues.answer))
  })
})
