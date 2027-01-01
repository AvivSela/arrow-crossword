// @ts-check
// Maps a `boards` row to and from the editor's draft. No Supabase import, so its test runs under plain Node.
// A stored draft keeps a clue only as `clueId`. Pending text is not saved; a pending `image` is, so its file stays.
// Published rows carry `snapshot`, which fromRow reads too: that is how a published board opens read-only.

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

// A stored clueId that `bank` lacks (a moderator's picture take-down deletes entries) loads without description or
// picture, and with the answer `removed` kept, if any. The id is kept, as saving must not unlink.
// A snapshot (published row) wins over the bank; its clueId is kept so that Copy SQL does not drop it.
/**
 * @param {import('./types.js').BoardRow} row
 * @param {Map<string, { clue: string, answer: string, image?: string | null }> | null | undefined} [bank]
 * @param {Map<string, string | null> | null} [removed] clueId -> the answer of a deleted entry, null if unknown
 * @returns {import('./types.js').Draft}
 */
export function fromRow(row, bank, removed) {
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
        snapshot: {
          clue: text?.clue ?? '',
          answer: text?.answer ?? removed?.get(p.clueId ?? '') ?? '',
          ...(image && { image }),
        },
        ...(p.clueId != null && { clueId: p.clueId }),
      }
    }),
  }
}

// Only the columns an author may write; id/owner/status stay server-side.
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

// A published row as a new draft. Each placement points at the forker's own bank entry for its frozen pair, so
// `idByPair` (pairKey -> clue id) must hold every pair.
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
      // A copied picture clue shares the file. A moderator's take-down deletes it, and every author's clues with it.
      return { clueCellPos: p.clueCellPos, path: p.path, ...(p.pictureAt && { pictureAt: p.pictureAt }), clueId }
    }),
  }
}
