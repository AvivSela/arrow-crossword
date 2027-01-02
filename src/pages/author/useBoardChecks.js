// @ts-check
// What the board editor works out from the draft on each render: the live validation, what the grid draws and what
// the clue form and the picker are told about the selected clue. `board` is `toBoardRow(draft)`.

import { useMemo } from 'react'
import { analyzeBoard, cellKey, getCellInfo, gridPattern } from '../../boardRender'
import { validateBoard } from '../../validateBoard'
import { slotCounts } from '../../clueBankRules'
import { cluesAt } from './boardEdits'
import { nextCells } from './cellClick'
import { clashOf } from './crossings'
import { withClueRequirement, withMissingPictures, withoutEditing, withRemovedClues } from './requireClue'

/** @import { toBoardRow } from '../../boardSql' */
/** @import { BankEntry, Draft, Placement } from '../../types.js' */

/**
 * @typedef {{
 *   draft: Draft,
 *   board: ReturnType<typeof toBoardRow>,
 *   sel: number | null,
 *   selected: Placement | null,
 *   closed: boolean,
 *   pending: string[],
 *   requireClueId: boolean,
 *   missingPictures: Set<string | undefined>,
 *   removedClues: Map<string, string | null>,
 *   bank?: BankEntry[],
 *   readOnly: boolean,
 * }} BoardChecksOptions
 */

/** @param {BoardChecksOptions} options */
export function useBoardChecks({
  draft,
  board,
  sel,
  selected,
  closed,
  pending,
  requireClueId,
  missingPictures,
  removedClues,
  bank,
  readOnly,
}) {
  const { rows, cols } = draft

  const { errors, warnings } = useMemo(() => {
    const result = withClueRequirement(validateBoard(board, { requireClueId }), board)
    const pictured = withMissingPictures(result, board, missingPictures)
    return withoutEditing(withRemovedClues(pictured, board, draft.placements, removedClues), pending)
  }, [board, draft.placements, requireClueId, missingPictures, removedClues, pending])
  const clashes = useMemo(
    () => errors.map((e) => clashOf(e, board.placements)).filter((clash) => clash !== null),
    [errors, board]
  )

  // analyzeBoard/getCellInfo throw on malformed data (e.g. an imported board),
  // so fall back to a plain grid. Placements without a path yet are drawn by hand.
  const { analysis, renderBoard } = useMemo(() => {
    const withPath = { ...board, placements: board.placements.filter((p) => p.path.length > 0) }
    try {
      const a = analyzeBoard(withPath)
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) getCellInfo(withPath, a, r, c, { rtl: true })
      return { analysis: a, renderBoard: withPath }
    } catch {
      return { analysis: null, renderBoard: withPath }
    }
  }, [board, rows, cols])

  const counts = useMemo(
    () => (bank && !readOnly ? slotCounts(bank, draft.placements) : undefined),
    [bank, readOnly, draft.placements]
  )
  // Where the selected clue's path may go next (shown on the grid and enforced on click).
  const nextKeys = useMemo(() => nextCells(selected, closed), [selected, closed])
  const selPathOrder = useMemo(
    () => new Map((selected?.path ?? []).map((q, i) => [cellKey(q.r, q.c), i + 1])),
    [selected]
  )

  // Memoized for the picker, which recomputes its list when either changes.
  const pattern = useMemo(
    () => (selected ? gridPattern(draft.placements, /** @type {number} */ (sel)) : []),
    [selected, draft.placements, sel]
  )
  const usedHere = useMemo(
    () => new Set(draft.placements.flatMap((p, i) => (i !== sel && p.clueId != null ? [p.clueId] : []))),
    [draft.placements, sel]
  )
  const sharedCell = selected ? cluesAt(draft, selected.clueCellPos.r, selected.clueCellPos.c) : []

  return {
    errors,
    warnings,
    clashes,
    analysis,
    renderBoard,
    counts,
    nextKeys,
    selPathOrder,
    pattern,
    usedHere,
    sharedCell,
  }
}

/** @typedef {ReturnType<typeof useBoardChecks>} BoardChecks */
