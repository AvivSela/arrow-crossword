// @ts-check
// Maps between a `boards` row and the editor's draft. Pure (no Supabase import) so
// src/boardDrafts.test.js can run it under plain Node.
//
// Stored draft placement: { clueCellPos, path, clueId } (text lives in the clue bank), or
// { clueCellPos, path } while the clue is still pending (uncommitted text is not on the server).
// Editor placement:       { clueCellPos, path, snapshot: { clue, answer }, clueId? }.
// A published row's placements already carry `snapshot`, so fromRow reads those too
// (that is how a published board opens read-only).

import { pictureAt } from './boardRender.js'
import { pairKey, PICTURE_CLUE } from './clueBankRules.js'

// `bank` is a Map of clue id -> { clue, answer }. A stored clueId that is not in it
// (or no bank at all) loads blank, so the usual clue errors flag it, and keeps the id:
// bank entries are never deleted, so a miss means an incomplete read and saving must not unlink.
// A snapshot (published row) wins over the bank; its clueId is kept so that Copy SQL does not drop it.
/**
 * @param {any} row a `boards` row
 * @param {Map<string, { clue: string, answer: string }> | null | undefined} [bank]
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
    // Absent only on a database without 0020, where the column must not be written back.
    ...(row.images && { images: row.images }),
    placements: (row.placements ?? []).map((/** @type {any} */ p) => {
      const base = { clueCellPos: p.clueCellPos, path: p.path }
      const text = p.snapshot ?? (p.clueId != null ? bank?.get(p.clueId) : null)
      // A picture's clue text is fixed, so a pending one, which the row does not keep, gets it back.
      const onPicture = pictureAt(row.images, p.clueCellPos.r, p.clueCellPos.c)
      const fallback = onPicture ? PICTURE_CLUE : ''
      // A bank entry reworded since: unlink, so that saving the answer again links the fixed text.
      if (onPicture && !p.snapshot && text && text.clue !== PICTURE_CLUE)
        return { ...base, snapshot: { clue: PICTURE_CLUE, answer: text.answer } }
      return {
        ...base,
        snapshot: { clue: text?.clue ?? fallback, answer: text?.answer ?? '' },
        ...(p.clueId != null && { clueId: p.clueId }),
      }
    }),
  }
}

// Only the columns an author may write (design §2); id/owner/status stay server-side.
/**
 * @param {import('./types.js').Draft} draft
 */
export function toRow(draft) {
  return {
    title: draft.title,
    description: draft.description,
    rows: draft.rows,
    cols: draft.cols,
    cells: draft.cells,
    ...(draft.images && { images: draft.images }),
    placements: draft.placements.map((p) =>
      p.clueId != null
        ? { clueCellPos: p.clueCellPos, path: p.path, clueId: p.clueId }
        : { clueCellPos: p.clueCellPos, path: p.path }
    ),
  }
}

// A published row as a new draft's writable columns (design §3, "Fork is client-side"):
// each placement points at the forker's bank entry for its frozen clue/answer pair, so
// `idByPair` (pairKey -> clue id) must hold every pair; no ids or `snapshot` carry over.
/**
 * @param {any} publishedRow a published `boards` row
 * @param {Map<string, string>} idByPair
 */
export function forkRow(publishedRow, idByPair) {
  return {
    title: publishedRow.title,
    description: publishedRow.description ?? '',
    rows: publishedRow.rows,
    cols: publishedRow.cols,
    cells: publishedRow.cells,
    // The copy points at the same files, which are never changed or deleted by the app.
    ...(publishedRow.images && { images: publishedRow.images }),
    placements: publishedRow.placements.map((/** @type {any} */ p) => {
      const clueId = idByPair.get(pairKey(p.snapshot))
      if (clueId == null) throw new Error(`no clue bank id for "${p.snapshot.clue}" / "${p.snapshot.answer}"`)
      return { clueCellPos: p.clueCellPos, path: p.path, clueId }
    }),
  }
}
