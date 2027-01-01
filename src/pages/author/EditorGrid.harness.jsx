// Shared by the EditorGrid.*.test.jsx files: the grid with inputs worked out from a draft as the editor does. The tests
// see only the grid's props and what it renders, so that they stay valid when its code moves. Each file mocks
// ../../boardImages.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { analyzeBoard, cellKey } from '../../boardRender'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import EditorGrid from './EditorGrid'

const en = AUTHOR_COPY.en
export const a = en.grid

const media = { touch: false }
const observers = new Set()

export function stubBrowser({ touch = false } = {}) {
  media.touch = touch
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback) {
        this.callback = callback
        this.targets = []
        observers.add(this)
      }
      observe(target) {
        this.targets.push(target)
      }
      disconnect() {
        observers.delete(this)
      }
    }
  )
  vi.stubGlobal('matchMedia', (query) => ({
    matches: media.touch && query === '(pointer: coarse)',
    addEventListener() {},
    removeEventListener() {},
  }))
}

export function teardown() {
  cleanup()
  observers.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

// The observers of the grid's frame, whose width says what fits in a cell.
export const frameObservers = () =>
  [...observers].filter((o) => o.targets.some((t) => t.classList.contains('au-gridframe')))
export const resize = (width) => act(() => frameObservers().forEach((o) => o.callback([{ contentRect: { width } }])))

const CALLBACKS = ['onCellClick', 'onPaint', 'onSelect', 'onMoveClue', 'onMovePicture', 'onAddSecondClue', 'onEditClue']

// What the editor derives from the draft. A broken board gets no analysis and is drawn as a plain grid.
function derive(draft, sel, broken) {
  const placements = draft.placements.map((p, i) => ({ ...p, id: `p${i + 1}` })).filter((p) => p.path.length > 0)
  const renderBoard = { ...draft, placements }
  const path = draft.placements[sel]?.path ?? []
  return {
    rows: draft.rows,
    cols: draft.cols,
    renderBoard,
    analysis: broken ? null : analyzeBoard(renderBoard),
    selPathOrder: new Map(path.map((q, i) => [cellKey(q.r, q.c), i + 1])),
    cluesAt: (r, c) => draft.placements.flatMap((p, i) => (p.clueCellPos.r === r && p.clueCellPos.c === c ? [i] : [])),
  }
}

// `props` are the callbacks and the values passed; `update` re-renders with others over the current ones.
export function mount(draft, over = {}) {
  let current = {
    ...Object.fromEntries(CALLBACKS.map((name) => [name, vi.fn()])),
    draft,
    readOnly: false,
    mode: 'clues',
    sel: null,
    nextKeys: new Set(),
    counts: undefined,
    missingPictures: new Set(),
    canPaint: () => true,
    flash: null,
    clashes: [],
    zoom: 'fit',
    ...over,
  }
  const props = current
  const element = () => (
    <AuthorCopyContext value={en}>
      <EditorGrid {...derive(current.draft, current.sel, current.broken)} {...current} />
    </AuthorCopyContext>
  )
  const view = render(element())
  const update = (next = {}) => {
    current = { ...current, ...next }
    view.rerender(element())
  }
  return { props, update, ...view }
}

export const cell = (r, c) => document.querySelector(`[data-cell="${r}-${c}"]`)
export const grid = () => screen.getByRole('grid')
export const halves = (r, c) => [...cell(r, c).querySelectorAll('.au-clue')]
export const classes = (el) => el.className.split(' ').sort()
const without = (el, selector) => {
  const copy = el.cloneNode(true)
  for (const node of copy.querySelectorAll(selector)) node.remove()
  return copy.textContent
}
// What a screen reader reads in an element, and what is seen there.
export const spoken = (el) => without(el, '[aria-hidden="true"]')
export const seen = (el) => without(el, '.lp-sr')
export const focus = (el) => act(() => el.focus())
export const key = (el, k, init) => fireEvent.keyDown(el, { key: k, ...init })
export const tabStops = () => [...document.querySelectorAll('[data-cell][tabindex="0"]')].map((el) => el.dataset.cell)
export const transfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '' })
