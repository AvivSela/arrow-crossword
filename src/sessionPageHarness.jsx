// Renders SessionPage with its data hooks replaced. Only modules whose import paths stay put are mocked, never the
// page's own components. Import this before anything that imports the page.

import { vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { analyzeBoard, cellKey } from './boardRender'
import SessionPage from './SessionPage'

const mocks = vi.hoisted(() => ({
  state: {},
  log: [],
  boardRead: vi.fn(),
  startArgs: vi.fn(),
  clearLastGame: vi.fn(),
  cursorArgs: vi.fn(),
  pinch: vi.fn(),
  openOnClue: vi.fn(),
}))

vi.mock('./supabaseClient', () => {
  const query = { select: () => query, eq: () => query, maybeSingle: () => mocks.boardRead() }
  return { supabase: { from: () => query } }
})
vi.mock('./boardImages', () => ({ imageUrl: (src) => `/img/${src}` }))
vi.mock('./useSessionState', () => ({ useSessionState: () => mocks.state.session }))
vi.mock('./usePlayers', async (original) => ({ ...(await original()), usePlayers: () => mocks.state.players }))
vi.mock('./useSolverCursor', async (original) => ({
  ...(await original()),
  useSolverCursor: (session) => {
    mocks.cursorArgs(session)
    return mocks.state.cursor
  },
}))
vi.mock('./sessions', () => ({
  useStartSession: (...args) => {
    mocks.startArgs(...args)
    return mocks.state.start
  },
}))
vi.mock('./lastGame', async (original) => ({ ...(await original()), clearLastGame: mocks.clearLastGame }))
vi.mock('./usePinchZoom', () => ({ usePinchZoom: mocks.pinch }))
vi.mock('./useOpenOnClue', () => ({ useOpenOnClue: mocks.openOnClue }))

export { mocks }

// jsdom lays nothing out and lacks `offsetParent`, which the Check menu and the hanging notices read.
Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
  configurable: true,
  get() {
    return this.parentElement
  },
})

export const BOARD_ID = 'b1'
export const SESSION_ID = '11111111-2222-3333-4444-555555555555'

const pos = (r, c) => ({ r, c })
const open = { role: 'open' }
const word = {
  id: 'w',
  clueCellPos: pos(2, 0),
  path: [pos(2, 1), pos(2, 2)],
  snapshot: { clue: 'שמש', answer: 'אב', length: 2 },
}
const picture = {
  id: 'img',
  clueCellPos: pos(1, 0),
  path: [pos(1, 1), pos(1, 2)],
  pictureAt: pos(0, 0),
  snapshot: { clue: 'חתול', answer: 'גד', length: 2, image: 'u/a.webp' },
}
export const board = {
  id: BOARD_ID,
  title: 'לוח בדיקה',
  rows: 4,
  cols: 4,
  cells: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => open)),
  placements: [word, picture],
}

// Every call a test may need to order goes to `mocks.log` as `name` or `name:argument`.
const logged = (name, result) =>
  vi.fn((arg) => {
    mocks.log.push(typeof arg === 'string' ? `${name}:${arg}` : name)
    return typeof result === 'function' ? result(arg) : result
  })

const newSession = () => ({
  status: 'ready',
  retry: vi.fn(),
  board,
  title: board.title,
  analysis: analyzeBoard(board),
  filled: {},
  pencil: {},
  checked: {},
  flash: {},
  solved: false,
  openedFinished: false,
  revealed: false,
  revealedCells: {},
  usedReveal: false,
  warning: false,
  throttled: false,
  pendingCells: [],
  notices: [],
  lost: [],
  dismissNotice: logged('dismissNotice'),
  checkKeys: logged('checkKeys', () => ({ ...mocks.state.checkResult })),
  revealKeys: logged('revealKeys'),
})

const newCursor = () => ({
  active: null,
  activePlacement: null,
  activeCell: null,
  activePathKeys: new Set(),
  keyAt: (p, i) => cellKey(p.path[i].r, p.path[i].c),
  scopeKeys: logged('scopeKeys', (scope) => [`keys-of-${scope}`]),
  focusInput: logged('focusInput'),
  selectPlacement: vi.fn(),
  selectCell: vi.fn(),
  goToCell: logged('goToCell'),
  share: logged('share'),
  jumpWord: vi.fn(),
  enterGrid: vi.fn(),
  inputProps: { ref: { current: null } },
  exitRef: { current: null },
  onExitKeyDown: vi.fn(),
  pencilRef: { current: null },
  wrongKeyboard: false,
  keepThroughZoom: logged('keepThroughZoom'),
  typing: false,
})

// The cursor on square `i` of a placement.
export function select(id, i = 0) {
  const p = board.placements.find((x) => x.id === id)
  Object.assign(mocks.state.cursor, {
    active: { pid: id, i },
    activePlacement: p,
    activeCell: p.path[i],
    activePathKeys: new Set(p.path.map((q) => cellKey(q.r, q.c))),
  })
}

export function reset() {
  localStorage.clear()
  localStorage.setItem('landing:lang', 'en')
  vi.clearAllMocks()
  mocks.log.length = 0
  mocks.boardRead.mockResolvedValue({ data: { id: BOARD_ID, title: board.title }, error: null })
  Object.assign(mocks.state, {
    session: newSession(),
    cursor: newCursor(),
    players: { name: 'Dana', clientId: 'me', others: [], rename: vi.fn(), notice: null, cursors: new Map() },
    start: { start: vi.fn(), starting: false, failed: null },
    checkResult: { right: 1, wrong: 0, skipped: 0, penciled: [], firstWrong: undefined },
  })
  mocks.state.players.sendCursor = vi.fn()
}

// `update()` renders again after a test changes `mocks.state`; `router.state.location` is the address.
export async function renderPage({ hash = `#${SESSION_ID}`, state } = {}) {
  const router = createMemoryRouter([{ path: '/b/:boardId/s', element: <SessionPage /> }], {
    initialEntries: [{ pathname: `/b/${BOARD_ID}/s`, hash, state }],
  })
  // A new element each time, so React renders the page again.
  const tree = () => <RouterProvider router={{ ...router }} />
  const view = render(tree())
  await act(async () => {})
  return { ...view, router, update: () => view.rerender(tree()) }
}
