// Runs the real useSolverCursor against a fake session, through the object it returns and the input it renders.
// The test files mock useKeepCursorInView with solverCursorFollows, so that each follow() can be counted.
import { createElement, useReducer } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { vi } from 'vitest'
import { analyzeBoard, cellKey } from './boardRender'
import { follows } from './solverCursorFollows'
import { useSolverCursor } from './useSolverCursor'

export const SENTINEL = '\u200b'

// Logical (row, column). Word a runs along row 1 (four squares), b down column 2 and crosses a at a1/b1,
// c runs along row 3. Row 2 under a0 is empty, so an arrow has a gap to jump.
const PATHS = {
  a: [
    [1, 1],
    [1, 2],
    [1, 3],
    [1, 4],
  ],
  b: [
    [0, 2],
    [1, 2],
    [2, 2],
  ],
  c: [
    [3, 0],
    [3, 1],
    [3, 2],
  ],
}
const CLUES = { a: [1, 0], b: [0, 1], c: [4, 0] }
const pos = ([r, c]) => ({ r, c })

const board = {
  rows: 5,
  cols: 6,
  placements: Object.entries(PATHS).map(([id, path]) => ({
    id,
    clueCellPos: pos(CLUES[id]),
    path: path.map(pos),
    snapshot: { clue: id, answer: 'א'.repeat(path.length), length: path.length },
  })),
}
export const placement = (id) => board.placements.find((p) => p.id === id)

const names = new Map()
for (const [id, path] of Object.entries(PATHS)) {
  path.forEach(([r, c], i) => {
    const key = cellKey(r, c)
    // The crossing is both a1 and b1; the log calls it a1.
    if (!names.has(key)) names.set(key, `${id}${i}`)
  })
}
// 'a2' -> the cell key of word a's third square.
export const key = (name) => cellKey(...PATHS[name[0]][Number(name.slice(1))])
const nameOf = (k) => names.get(k)
export const cells = (values) => Object.fromEntries(Object.entries(values).map(([name, v]) => [key(name), v]))

const without = (map, k) => {
  const next = { ...map }
  delete next[k]
  return next
}

export function mount(overrides = {}, { pencilButton = true, pencilDisabled = false } = {}) {
  // Every writeCell and shareLetters call, in order: 'a2=א', 'a2=- pencil', 'a2=א local', 'share'.
  const log = []
  let rerender = () => {}
  const store = {
    board,
    analysis: analyzeBoard(board),
    byId: new Map(board.placements.map((p) => [p.id, p])),
    filled: {},
    pencil: {},
    checked: {},
    revealedCells: {},
    solved: false,
    pencilMode: false,
    // Like the game's and the demo's sessions, the letters show on the next render, not during the keystroke.
    writeCell: (k, letter, asPencil, local) => {
      log.push(`${nameOf(k)}=${letter || '-'}${asPencil ? ' pencil' : ''}${local ? ' local' : ''}`)
      store.filled = letter && !asPencil ? { ...store.filled, [k]: letter } : without(store.filled, k)
      store.pencil = letter && asPencil ? { ...store.pencil, [k]: letter } : without(store.pencil, k)
      rerender()
    },
    shareLetters: () => log.push('share'),
    ...overrides,
  }
  let cursor
  function Harness() {
    const [, force] = useReducer((n) => n + 1, 0)
    rerender = force
    cursor = useSolverCursor({ ...store })
    return createElement(
      'div',
      null,
      createElement('input', { ...cursor.inputProps, 'aria-label': 'answer' }),
      createElement('button', { ref: cursor.exitRef, onKeyDown: cursor.onExitKeyDown, id: 'exit' }, 'exit'),
      pencilButton &&
        createElement('button', { ref: cursor.pencilRef, disabled: pencilDisabled, id: 'pencil' }, 'pencil')
    )
  }
  const view = render(createElement(Harness))
  const input = view.getByLabelText('answer')
  const where = () => `${input.style.right}|${input.style.top}`

  const api = {
    log,
    input,
    view,
    where,
    get cursor() {
      return cursor
    },
    // The selected square as 'a2' style: word id and index along it.
    get at() {
      return cursor.active && `${cursor.active.pid}${cursor.active.i}`
    },
    // What was logged since the last call.
    take: () => log.splice(0),
    set: (patch) =>
      act(() => {
        Object.assign(store, patch)
        rerender()
      }),
    run: (fn) => act(() => fn(cursor)),
    select: (id) => act(() => cursor.selectPlacement(placement(id))),
    tap: (name) => {
      const { r, c } = placement(name[0]).path[Number(name.slice(1))]
      act(() => cursor.selectCell(r, c))
    },
    // A tap, then forget what it logged.
    start: (name) => {
      api.tap(name)
      if (api.at !== name) api.tap(name)
      log.length = 0
      follows.length = 0
    },
    // Returns false when the key's default was prevented.
    press: (k, options) => fireEvent.keyDown(input, { key: k, ...options }),
    // A keystroke with no composition: the keyboard adds to the sentinel.
    type: (letters) =>
      fireEvent.input(input, { target: { value: SENTINEL + letters }, inputType: 'insertText', isComposing: false }),
    // A soft keyboard's Backspace: the sentinel is gone.
    softBackspace: () => fireEvent.input(input, { target: { value: '' }, inputType: 'deleteContentBackward' }),
    compositionStart: () => fireEvent.compositionStart(input),
    compose: (letters, options) =>
      fireEvent.input(input, {
        target: { value: SENTINEL + letters },
        inputType: 'insertCompositionText',
        isComposing: true,
        ...options,
      }),
    compositionEnd: () => fireEvent.compositionEnd(input),
  }
  return api
}

// beforeEach / afterEach for every cursor test file.
export function setup() {
  vi.useFakeTimers()
  follows.length = 0
}
export function teardown() {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
}
