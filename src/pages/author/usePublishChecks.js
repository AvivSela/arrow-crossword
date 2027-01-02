// @ts-check
// What stands between the draft and publishing: the board's errors and the pictures with no file.

import { useMemo } from 'react'
import { toBoardRow } from '../../boardSql'
import { validateBoard } from '../../validateBoard'
import { withClueRequirement, withMissingPictures, withoutEditing, withRemovedClues } from './requireClue'
import { useMissingPictures } from './useMissingPictures'

// `pending` are the clues still being edited or saved. `checking` is true while a picture's file is being asked about.
/**
 * @param {{ draft: import('../../types.js').Draft, readOnly: boolean, pending: string[],
 *   removedClues?: Map<string, string | null> }} options
 */
export function usePublishChecks({ draft, readOnly, pending, removedClues }) {
  const board = useMemo(() => toBoardRow(draft), [draft])
  const { missing, checking } = useMissingPictures(draft.placements)
  const { errors } = useMemo(() => {
    // Every placement must be in the bank before publishing.
    const result = withClueRequirement(validateBoard(board, { requireClueId: !readOnly }), board)
    const checked = withRemovedClues(withMissingPictures(result, board, missing), board, draft.placements, removedClues)
    return withoutEditing(checked, pending)
  }, [board, draft.placements, readOnly, missing, pending, removedClues])
  return { errors, missing, checking }
}
