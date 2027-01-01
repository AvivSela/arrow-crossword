// @ts-check
// The board editor's edits to a draft. Pure: each takes a draft and returns a new one, or `{ refused }` where the
// draft does not allow it. What an edit does not touch stays the same object: undo tells by identity
// (useEditorUndo.js).

import { imageCells, MAX_CLUES_PER_CELL, MAX_SIZE, pictures } from '../../boardRender'
import { heldClueId, link, unlink } from '../../boardDrafts'
import { blankCells } from './boardCells'
import { pictureArea, pictureFits } from './pictureArea'

/** @typedef {import('../../types.js').Draft} Draft */
/** @typedef {import('../../types.js').Placement} Placement */
/** @typedef {import('../../types.js').Pos} Pos */

/** @param {Pos} a @param {Pos} b */
export const samePos = (a, b) => a.r === b.r && a.c === b.c

/** The indexes of the clues in this cell. @param {Draft} draft @param {number} r @param {number} c */
export const cluesAt = (draft, r, c) =>
  draft.placements.flatMap((p, i) => (samePos(p.clueCellPos, { r, c }) ? [i] : []))

/** @param {Draft} draft @param {Pos} pos */
const pictured = (draft, pos) =>
  pictures(draft.placements).some((image) => imageCells(image).some((q) => samePos(q, pos)))

/**
 * Painting by drag leaves alone what a block would break: clues, their paths and pictures.
 * @param {Draft} draft
 * @param {number} r
 * @param {number} c
 */
export const canPaint = (draft, r, c) =>
  !draft.placements.some((p) => p.path.some((q) => samePos(q, { r, c }))) &&
  !pictured(draft, { r, c }) &&
  cluesAt(draft, r, c).length === 0

/** @param {Draft} draft @param {number} i @param {(p: Placement) => Placement} fn @returns {Draft} */
export const patchPlacement = (draft, i, fn) => ({
  ...draft,
  placements: draft.placements.map((p, j) => (j === i ? fn(p) : p)),
})

/** @param {Draft} draft @param {number} r @param {number} c @returns {Draft} */
export const toggleBlock = (draft, r, c) => ({
  ...draft,
  cells: draft.cells.map((row, rr) =>
    row.map((cell, cc) => (rr === r && cc === c ? { role: cell.role === 'block' ? 'open' : 'block' } : cell))
  ),
})

/**
 * Gives `role` to those of `cells` that `paintable` allows. Returns `draft` itself when nothing changes.
 * @param {Draft} draft
 * @param {Pos[]} cells
 * @param {'open' | 'block'} role
 * @param {(q: Pos) => boolean} paintable
 * @returns {Draft}
 */
export function paint(draft, cells, role, paintable) {
  const targets = cells.filter((q) => paintable(q) && draft.cells[q.r][q.c].role !== role)
  if (targets.length === 0) return draft
  return {
    ...draft,
    cells: draft.cells.map((row, r) =>
      row.map((cell, c) => (targets.some((q) => samePos(q, { r, c })) ? { role } : cell))
    ),
  }
}

/** A blank clue at the end of the list. @param {Draft} draft @param {Pos} clueCellPos @returns {Draft} */
export const addClue = (draft, clueCellPos) => ({
  ...draft,
  placements: [...draft.placements, { clueCellPos, path: [], snapshot: { clue: '', answer: '' } }],
})

/**
 * Another clue in a cell that has room for it.
 * @param {Draft} draft
 * @param {Pos} pos
 * @returns {{ draft: Draft } | { refused: 'picture' | 'full' }}
 */
export function addSecondClue(draft, { r, c }) {
  if (pictured(draft, { r, c })) return { refused: 'picture' }
  if (cluesAt(draft, r, c).length >= MAX_CLUES_PER_CELL) return { refused: 'full' }
  return { draft: addClue(draft, { r, c }) }
}

/** @param {Draft} draft @param {number} index @returns {Draft} */
export const deleteClue = (draft, index) => ({ ...draft, placements: draft.placements.filter((_, i) => i !== index) })

/** Puts a clue back where it was in the list. @param {Draft} draft @param {number} index @param {Placement} placement */
export const insertClue = (draft, index, placement) => ({
  ...draft,
  placements: [...draft.placements.slice(0, index), placement, ...draft.placements.slice(index)],
})

/** Back to a text definition: the answer and the path stay. @param {Draft} draft @param {number} index */
export const removePicture = (draft, index) =>
  patchPlacement(draft, index, ({ pictureAt: _, ...p }) => {
    const { image: __, ...snapshot } = p.snapshot
    return { ...unlink(p), snapshot: { ...snapshot, clue: '' } }
  })

/**
 * A new size, clamped to what a board can have. Clues that no longer fit are left out and counted in `dropped`.
 * @param {Draft} draft
 * @param {number} rows
 * @param {number} cols
 * @returns {{ draft: Draft, dropped: number }}
 */
export function resize(draft, rows, cols) {
  const rr = Math.min(MAX_SIZE, Math.max(1, rows || 1))
  const cc = Math.min(MAX_SIZE, Math.max(1, cols || 1))
  const inside = (/** @type {Pos} */ p) => p.r < rr && p.c < cc
  const placements = draft.placements.filter(
    (p) => inside(p.clueCellPos) && p.path.every(inside) && (!p.pictureAt || imageCells(p.pictureAt).every(inside))
  )
  return {
    draft: { ...draft, rows: rr, cols: cc, cells: blankCells(rr, cc, draft.cells), placements },
    dropped: draft.placements.length - placements.length,
  }
}

/**
 * Placement `index` takes a bank entry. The entry brings its definition: a picture needs room around the clue cell,
 * text gives the room back. `replaced` is the id of the entry it held before, if that was another one.
 * @param {Draft} draft
 * @param {number} index
 * @param {{ id: string, clue: string, answer: string, image?: string | null }} entry a bank row
 * @returns {{ draft: Draft, replaced: string | null } | { refused: 'noRoom' }}
 */
export function pickEntry(draft, index, entry) {
  const { pictureAt: at, ...rest } = draft.placements[index]
  const area = entry.image ? (at ?? pictureArea(draft, index)) : null
  if (entry.image && !area) return { refused: 'noRoom' }
  const held = heldClueId(rest)
  return {
    draft: patchPlacement(draft, index, () => link({ ...rest, ...(area && { pictureAt: area }) }, entry)),
    replaced: held != null && held !== entry.id ? held : null,
  }
}

/**
 * Taking a pick back restores the text, the link and the picture's room, never the path.
 * @param {Draft} draft
 * @param {number} index
 * @param {Partial<Placement>} before what the placement held
 * @returns {{ draft: Draft } | { refused: 'noRoom' }}
 */
export function takeBackPick(draft, index, before) {
  // The cells the picture gave up may be taken by now.
  const at = before.pictureAt
  if (at) {
    const covered = (/** @type {Pos} */ q) => imageCells(at).some((cell) => samePos(cell, q))
    if (!pictureFits(draft, at, index) || draft.placements[index].path.some(covered)) return { refused: 'noRoom' }
  }
  return {
    draft: patchPlacement(draft, index, ({ pictureAt: _, clueId: __, replacesId: ___, ...p }) => ({
      ...p,
      ...before,
    })),
  }
}

/**
 * Only the cells and the path go back; the text may have changed since.
 * @param {Draft} draft
 * @param {number} index
 * @param {Pick<Placement, 'clueCellPos' | 'path' | 'pictureAt'>} before
 */
export function takeBackMove(draft, index, { pictureAt: at, ...cells }) {
  return patchPlacement(draft, index, (p) => ({ ...p, ...cells, ...(at && { pictureAt: at }) }))
}
