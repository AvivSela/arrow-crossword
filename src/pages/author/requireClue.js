// The server refuses a board with no clue, but validateBoard accepts one (it only checks what is there).
// The editor adds this error so an empty draft neither reads "no errors" nor offers to publish.
export function withClueRequirement(result, board) {
  if (board?.placements?.length) return result
  const issue = { rule: 'no-clues', placementId: undefined, message: 'a board needs at least one clue' }
  return { ...result, errors: [issue, ...result.errors] }
}
