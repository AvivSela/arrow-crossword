// @ts-check
// A solver session's cells as data: the RPC requests that write them, and what the database does with them.
// `confirmed` is a server state shaped like the session row, and a request is `{ rpc, args, keys }` (the
// session id is the sender's to add).

/** @typedef {{ filled_cells: Record<string, string>, pencil_cells?: Record<string, string>, checked_cells?: Record<string, boolean>, revealed_cells?: Record<string, boolean>, completed_at: string | null, revision?: number }} State */
/** @typedef {{ rpc: string, args: any, keys: string[], sent?: Record<string, import('./writeSettle.js').Check> }} Request */

/** A copy of `map` with `key` set to `value`, or removed when `value` is undefined. @returns {any} */
export const put = (/** @type {object | undefined} */ map, /** @type {string} */ key, /** @type {unknown} */ value) => {
  const next = /** @type {Record<string, unknown>} */ ({ ...map, [key]: value })
  if (value === undefined) delete next[key]
  return next
}

/** @param {State} state @param {any} args @returns {State} */
function checkedCells(state, { p_keys, p_scope }) {
  const marks = { ...state.checked_cells }
  for (const k of p_scope) delete marks[k]
  for (const k of p_keys) marks[k] = true
  return { ...state, checked_cells: marks }
}

/** @type {Record<string, (state: State, args: any, now?: string) => State>} */
const SQL = {
  set_cell: (state, { p_key, p_letter }) => ({
    ...state,
    filled_cells: isRevealed(state, p_key) ? state.filled_cells : put(state.filled_cells, p_key, p_letter || undefined),
    pencil_cells: put(state.pencil_cells, p_key, undefined),
    checked_cells: put(state.checked_cells, p_key, undefined),
  }),
  reveal_cell: (state, { p_key, p_letter }) => ({
    ...state,
    filled_cells: put(state.filled_cells, p_key, p_letter),
    pencil_cells: put(state.pencil_cells, p_key, undefined),
    checked_cells: put(state.checked_cells, p_key, undefined),
    revealed_cells: put(state.revealed_cells, p_key, true),
  }),
  set_pencil_cell: (state, { p_key, p_letter }) =>
    p_key in state.filled_cells
      ? state
      : { ...state, pencil_cells: put(state.pencil_cells, p_key, p_letter || undefined) },
  set_checked_cells: checkedCells,
  mark_completed: (state, _args, now = '') => ({ ...state, completed_at: now }),
}

// What the database does with a solver RPC (supabase/migrations/0000_base_schema.sql; reveals and their lock, 0036). A completed session
// ignores every write. The revision stays: only the server numbers states.
/** @param {State} state @param {{ rpc: string, args: any }} write @param {string} [now] */
export const applyWrite = (state, { rpc, args }, now) => (state.completed_at ? state : SQL[rpc](state, args, now))

/** @param {string} rpc @param {string} key @param {string} letter @returns {Request} */
export const cellRequest = (rpc, key, letter) => ({ rpc, args: { p_key: key, p_letter: letter }, keys: [key] })

/** @param {string[]} keys @param {(key: string) => boolean} isWrong */
export const checkRequest = (keys, isWrong) => ({
  rpc: 'set_checked_cells',
  args: { p_keys: keys.filter(isWrong), p_scope: keys },
  keys,
})

// A cell's letters as one comparable value: "pen/pencil".
export const pairOf = (/** @type {State} */ state, /** @type {string} */ key) =>
  `${state.filled_cells[key] ?? ''}/${state.pencil_cells?.[key] ?? ''}`
// The pair a cell holds if this request is applied to it as intended.
export const sentPair = (/** @type {Request} */ request) =>
  pairOf(applyWrite({ filled_cells: {}, completed_at: null }, request), request.keys[0])
export const marked = (/** @type {State} */ state, /** @type {string} */ key) => Boolean(state.checked_cells?.[key])
export const isRevealed = (/** @type {State} */ state, /** @type {string} */ key) =>
  Boolean(state.revealed_cells?.[key])
// A write that puts a pen letter, which also removes the cell's mark.
export const isPenRpc = (/** @type {string} */ rpc) => rpc === 'set_cell' || rpc === 'reveal_cell'
// All a write can change in a cell.
export const cellOf = (/** @type {State} */ state, /** @type {string} */ key) =>
  `${pairOf(state, key)}/${marked(state, key)}/${isRevealed(state, key)}`
// Whether the cell already holds `pair` as a write would leave it: a pen write also removes the cell's mark.
/** @param {State} state @param {string} key @param {string} pair @param {boolean} isPen */
export const shows = (state, key, pair, isPen) => pairOf(state, key) === pair && !(isPen && marked(state, key))
