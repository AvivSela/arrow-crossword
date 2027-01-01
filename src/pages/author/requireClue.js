// @ts-check
// The server refuses a board with no clue, but validateBoard accepts one (it only checks what is there).
// The editor adds this error so an empty draft neither reads "no errors" nor offers to publish.
/** @typedef {import('../../types.js').Validation} Validation */
/** @typedef {{ placements?: import('../../types.js').Placement[] } | null | undefined} PlacedBoard */

/** @param {Validation} result @param {PlacedBoard} board @returns {Validation} */
export function withClueRequirement(result, board) {
  if (board?.placements?.length) return result
  const issue = { rule: 'no-clues', placementId: undefined, message: 'a board needs at least one clue' }
  return { ...result, errors: [issue, ...result.errors] }
}

// validateBoard can't look in Storage, so the editor adds an error for each picture without a file (ADR 0060).
/** @param {Validation} result @param {PlacedBoard} board @param {Set<string | undefined>} missing @returns {Validation} */
export function withMissingPictures(result, board, missing) {
  const issues = (board?.placements ?? []).flatMap((p, i) =>
    missing.has(p?.snapshot?.image)
      ? [{ rule: 'image-missing', placementId: p.id ?? `#${i}`, message: 'the picture file is missing' }]
      : []
  )
  return issues.length ? { ...result, errors: [...result.errors, ...issues] } : result
}

// A clue that is still being edited, or whose save is on its way, is not an error yet (ADR 0023). The page keeps
// Publish disabled while there is one.
/** @param {Validation} result @param {(string | undefined)[]} ids @returns {Validation} */
export function withoutEditing(result, ids) {
  const errors = result.errors.filter((e) => e.rule !== 'clue-uncommitted' || !ids.includes(e.placementId))
  return errors.length === result.errors.length ? result : { ...result, errors }
}
