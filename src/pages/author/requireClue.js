// The server refuses a board with no clue, but validateBoard accepts one (it only checks what is there).
// The editor adds this error so an empty draft neither reads "no errors" nor offers to publish.
export function withClueRequirement(result, board) {
  if (board?.placements?.length) return result
  const issue = { rule: 'no-clues', placementId: undefined, message: 'a board needs at least one clue' }
  return { ...result, errors: [issue, ...result.errors] }
}

// validateBoard can't look in Storage, so the editor adds an error for each picture without a file (ADR 0060).
export function withMissingPictures(result, board, missing) {
  const issues = (board?.placements ?? []).flatMap((p, i) =>
    missing.has(p?.snapshot?.image)
      ? [{ rule: 'image-missing', placementId: p.id ?? `#${i}`, message: 'the picture file is missing' }]
      : []
  )
  return issues.length ? { ...result, errors: [...result.errors, ...issues] } : result
}
