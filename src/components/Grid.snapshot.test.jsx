// @vitest-environment jsdom
// Temporary DOM snapshot of the solver grid for the split of Grid.jsx: every cell kind and state.
// Delete this file, with its snapshot, once the split is done.

import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import en from '../copy/en'
import { analyzeBoard, cellKey } from '../boardRender'
import { Grid } from './Grid'

vi.mock('../boardImages', () => ({ imageUrl: (src) => `/img/${src}` }))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

afterEach(cleanup)

const at = (r, c) => ({ r, c })
const word = (id, clueCellPos, path, clue, answer, extra = {}, snapshot = {}) => ({
  id,
  clueCellPos,
  path,
  snapshot: { clue, answer, ...snapshot },
  ...extra,
})

const board = {
  rows: 6,
  cols: 6,
  cells: Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 6 }, (_, c) => ({ role: r === 0 && c === 5 ? 'block' : 'open' }))
  ),
  placements: [
    // A picture without a description and one with it.
    word('pic', at(1, 1), [at(1, 2), at(1, 3)], '', 'גד', { pictureAt: at(0, 0) }, { image: 'u/a.webp' }),
    word('alt', at(4, 4), [at(4, 3), at(4, 2)], 'נוף', 'אב', { pictureAt: at(4, 4) }, { image: 'u/b.webp' }),
    // A single clue, over several words.
    word('w', at(2, 0), [at(2, 1), at(2, 2), at(2, 3), at(2, 4), at(2, 5)], 'ברכה', 'שם טוב'),
    // Two clues side by side, both bent.
    word('sideR', at(3, 1), [at(4, 1), at(4, 2)], 'ימינה', 'אב'),
    word('sideL', at(3, 1), [at(4, 1), at(4, 0)], 'שמאלה', 'אג'),
    // Two stacked clues.
    word('stackD', at(0, 4), [at(1, 4), at(1, 5)], 'למטה', 'דה'),
    word('stackL', at(0, 4), [at(0, 3), at(0, 2)], 'הצידה', 'וז'),
  ],
}

const key = (r, c) => cellKey(r, c)
const player = (clientId, slot) => ({ clientId, slot, mark: clientId.toUpperCase(), name: `Player ${clientId}` })
const analysis = analyzeBoard(board)
const s = en.solver
const base = {
  board,
  analysis,
  active: null,
  activeCell: null,
  activePathKeys: new Set(),
  filled: {},
  pencil: {},
  checked: {},
  flash: {},
  pendingText: s.cellPending,
  pictureText: s.picture,
  gridLabel: s.grid,
  cellLabel: s.cellLabel,
  wordLengthsText: s.wordLengths,
  onSelectPlacement: () => {},
  onSelectCell: () => {},
  keepFocus: () => {},
}

const snapshot = (props) => expect(render(<Grid {...base} {...props} />).container.firstChild).toMatchSnapshot()

it('renders an untouched board, with the optional props left out', () => {
  snapshot()
})

it('renders every answer cell state, with a word and its clue active', () => {
  snapshot({
    active: { pid: 'w' },
    activeCell: at(2, 2),
    activePathKeys: new Set([1, 2, 3, 4, 5].map((c) => key(2, c))),
    filled: { [key(2, 1)]: 'ש', [key(2, 2)]: 'מ', [key(2, 4)]: 'ו', [key(2, 5)]: 'ב', [key(4, 1)]: 'א' },
    pencil: { [key(2, 3)]: 'ט', [key(2, 4)]: 'ז', [key(4, 2)]: 'ב' },
    checked: { [key(2, 5)]: true },
    flash: { [key(4, 1)]: true },
    revealedCells: { [key(4, 2)]: true },
    pendingCells: [key(4, 2)],
    pendingLang: 'en',
    letterSlots: { [key(2, 2)]: 'sky', [key(2, 3)]: 'pink' },
    peers: new Map([
      [key(1, 2), [player('a', 'sky')]],
      [key(4, 2), [player('b', 'pink'), player('c', 'sky'), player('d', 'lime')]],
    ]),
  })
})

it('renders an active clue in a split cell, naming only it at a crossing', () => {
  snapshot({ active: { pid: 'sideL' }, activeCell: at(4, 1), activePathKeys: new Set([key(4, 1), key(4, 0)]) })
})

it.each(['pic', 'alt', 'stackL'])('renders %s as the active clue', (pid) => {
  snapshot({ active: { pid }, pendingLang: 'en' })
})
