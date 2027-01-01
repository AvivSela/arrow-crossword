// @ts-check
// Maps between a `boards` row and the editor's draft. Pure (no Supabase import) so
// src/boardDrafts.test.js can run it under plain Node.
//
// Stored draft placement: { clueCellPos, path, clueId } (the definition lives in the clue bank), or
// { clueCellPos, path } while the clue is still pending (uncommitted text is not on the server).
// A picture clue adds `pictureAt`, and keeps `image` while pending, so that its file is not lost.
// Editor placement:       { clueCellPos, path, snapshot: { clue, answer, image? }, clueId?, pictureAt? }.
// A published row's placements already carry `snapshot`, so fromRow reads those too
// (that is how a published board opens read-only).

import { pairKey } from './clueBankRules.js'

// A placement being edited is pending again. It remembers the entry it held, which the next link replaces.
/** @param {import('./types.js').Placement} p @returns {import('./types.js').Placement} */
export const unlink = ({ clueId, ...rest }) => (clueId == null ? rest : { ...rest, replacesId: clueId })

/**
 * @param {import('./types.js').Placement} placement
 * @param {{ id: string, clue: string, answer: string, image?: string | null }} entry a bank row
 * @returns {import('./types.js').Placement}
 */
export const link = ({ replacesId: _, ...rest }, { id, clue, answer, image }) => ({
  ...rest,
  snapshot: { clue, answer, ...(image && { image }) },
  clueId: id,
})

// The bank entry a placement holds: the one it is linked to, or the one its edited text is about to replace.
/** @param {import('./types.js').Placement} p */
export const heldClueId = (p) => p.clueId ?? p.replacesId

// `bank` is a Map of clue id -> { clue, answer }. A stored clueId that is not in it
// (or no bank at all) loads blank, so the usual clue errors flag it, and keeps the id:
// bank entries are never deleted, so a miss means an incomplete read and saving must not unlink.
// A snapshot (published row) wins over the bank; its clueId is kept so that Copy SQL does not drop it.
/**
 * @param {import('./types.js').BoardRow} row
 * @param {Map<string, { clue: string, answer: string, image?: string | null }> | null | undefined} [bank]
 * @returns {import('./types.js').Draft}
 */
export function fromRow(row, bank) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    rows: row.rows,
    cols: row.cols,
    cells: row.cells,
    placements: (row.placements ?? []).map((p) => {
      const base = { clueCellPos: p.clueCellPos, path: p.path, ...(p.pictureAt && { pictureAt: p.pictureAt }) }
      const text = p.snapshot ?? (p.clueId != null ? bank?.get(p.clueId) : null)
      const image = text?.image ?? p.image
      return {
        ...base,
        snapshot: { clue: text?.clue ?? '', answer: text?.answer ?? '', ...(image && { image }) },
        ...(p.clueId != null && { clueId: p.clueId }),
      }
    }),
  }
}

// Only the columns an author may write (design §2); id/owner/status stay server-side.
/**
 * @param {import('./types.js').Draft} draft
 * @returns {Pick<import('./types.js').Draft, 'title' | 'description' | 'rows' | 'cols' | 'cells'> &
 *   { placements: import('./types.js').StoredPlacement[] }}
 */
export function toRow(draft) {
  return {
    title: draft.title,
    description: draft.description,
    rows: draft.rows,
    cols: draft.cols,
    cells: draft.cells,
    placements: draft.placements.map((p) => {
      const base = { clueCellPos: p.clueCellPos, path: p.path, ...(p.pictureAt && { pictureAt: p.pictureAt }) }
      if (p.clueId != null) return { ...base, clueId: p.clueId }
      return { ...base, ...(p.snapshot.image && { image: p.snapshot.image }) }
    }),
  }
}

// Equality of JSON values whatever the order of their keys: `jsonb` reorders them.
/** @param {unknown} a @param {unknown} b */
export function sameValue(a, b) {
  const sorted = (/** @type {string} */ _, /** @type {any} */ v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted)
}

// A published row as a new draft's writable columns (design §3, "Fork is client-side"):
// each placement points at the forker's bank entry for its frozen clue/answer pair, so
// `idByPair` (pairKey -> clue id) must hold every pair; no ids or `snapshot` carry over.
/**
 * @param {import('./types.js').PublishedRow} publishedRow
 * @param {Map<string, string>} idByPair
 */
export function forkRow(publishedRow, idByPair) {
  return {
    title: publishedRow.title,
    description: publishedRow.description ?? '',
    rows: publishedRow.rows,
    cols: publishedRow.cols,
    cells: publishedRow.cells,
    placements: publishedRow.placements.map((p) => {
      const clueId = idByPair.get(pairKey(p.snapshot))
      if (clueId == null) throw new Error(`no clue bank id for "${p.snapshot.clue}" / "${p.snapshot.answer}"`)
      // A copy of a picture clue points at the same file, which the app never changes or deletes.
      return { clueCellPos: p.clueCellPos, path: p.path, ...(p.pictureAt && { pictureAt: p.pictureAt }), clueId }
    }),
  }
}
