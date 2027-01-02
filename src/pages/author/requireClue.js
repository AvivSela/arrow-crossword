// @ts-check
// The server refuses a board with no clue, but validateBoard accepts one (it only checks what is there).
// The editor adds this error so an empty draft neither reads "no errors" nor offers to publish.
import { heldClueId } from '../../boardDrafts'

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

/** @type {Map<string, string | null>} */
export const NONE_REMOVED = new Map()

// A clue whose bank entry a moderator's picture take-down deleted, still without a picture or a switch to text.
// `removed` maps such an entry's id to its answer, or null. Editing the clue unlinks it, and `replacesId` keeps the id.
/** @param {import('../../types.js').Placement} p @param {Map<string, string | null>} removed */
function removedClue(p, removed) {
  const id = heldClueId(p)
  // A take-down deletes picture clues only.
  if (id == null || !removed.has(id) || !p.pictureAt || p.snapshot.image) return null
  return { kept: removed.get(id) != null }
}

// What the clue form says in place of the picture, if anything: a rule of author copy's `issues` and its details.
/** @typedef {{ rule: 'clue-removed' | 'image-missing', kept?: boolean }} PictureProblem */
/**
 * @param {import('../../types.js').Placement} p
 * @param {Set<string | undefined>} missing
 * @param {Map<string, string | null>} removed
 * @returns {PictureProblem | null}
 */
export function pictureProblem(p, missing, removed) {
  const gone = removedClue(p, removed)
  if (gone) return { rule: 'clue-removed', ...gone }
  return missing.has(p.snapshot.image) ? { rule: 'image-missing' } : null
}

// What a removed clue lacks is said once, in place of the errors that would follow from it.
const FOLLOWS_REMOVAL = new Set(['image-src', 'image-no-description', 'clue-text', 'clue-uncommitted'])

// `placements` are the draft's (toBoardRow drops `replacesId`), in the order of `board`'s.
/**
 * @param {Validation} result
 * @param {PlacedBoard} board
 * @param {import('../../types.js').Placement[]} placements
 * @param {Map<string, string | null>} [removed]
 * @returns {Validation}
 */
export function withRemovedClues(result, board, placements, removed = NONE_REMOVED) {
  const gone = new Map(
    placements.flatMap((p, i) => {
      const how = removedClue(p, removed)
      return how ? [[board?.placements?.[i].id ?? `#${i}`, { ...how, blank: !p.snapshot.answer }]] : []
    })
  )
  if (!gone.size) return result
  /** @param {import('../../types.js').Issue} e */
  const stays = (e) => {
    const clue = gone.get(e.placementId ?? '')
    return !clue || !(FOLLOWS_REMOVAL.has(e.rule) || (e.rule === 'answer-charset' && clue.blank))
  }
  const issues = [...gone].map(([placementId, { kept }]) => ({
    rule: 'clue-removed',
    placementId,
    kept,
    message: 'the clue was removed from the clue bank',
  }))
  return { errors: [...result.errors.filter(stays), ...issues], warnings: result.warnings.filter(stays) }
}

// A clue that is still being edited, or whose save is on its way, is not an error yet (ADR 0023). The page keeps
// Publish disabled while there is one.
/** @param {Validation} result @param {(string | undefined)[]} ids @returns {Validation} */
export function withoutEditing(result, ids) {
  const errors = result.errors.filter((e) => e.rule !== 'clue-uncommitted' || !ids.includes(e.placementId))
  return errors.length === result.errors.length ? result : { ...result, errors }
}
