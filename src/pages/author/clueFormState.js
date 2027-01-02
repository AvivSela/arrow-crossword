// @ts-check
// What ClueForm says about the selected clue, derived from its props. Pure.

import { cx } from '../../cx'
import { clashText } from './crossings'

/** @typedef {import('../../types.js').Placement} Placement */

// What is wrong with the answer, from this clue's side of each clash.
/**
 * @param {import('./crossings.js').IssueCopy} issues
 * @param {Placement[]} placements
 * @param {{ sides: import('./crossings.js').Side[] }[]} clashes
 * @param {number} index
 */
export const clashTexts = (issues, placements, clashes, index) =>
  clashes.flatMap(({ sides }) => {
    const mine = sides.findIndex((side) => side.index === index)
    return mine < 0 ? [] : [clashText(issues, placements, sides[mine], sides[1 - mine])]
  })

/** @typedef {import('./requireClue').PictureProblem | null} Problem */

// A link whose bank entry was not read or was removed is not reported as "from bank".
/** @param {Placement} selected @param {Problem} [problem] */
export const isLinked = (selected, problem) =>
  selected.clueId != null && selected.snapshot.answer !== '' && problem?.rule !== 'clue-removed'

// The key of the author copy that says where the clue stands with the bank.
/** @param {{ problem?: Problem, linked: boolean, committing: boolean, commitError: unknown, readOnly: boolean,
 *   ready: boolean }} state */
export function bankStatus({ problem, linked, committing, commitError, readOnly, ready }) {
  if (problem?.rule === 'clue-removed') return 'notSaved'
  if (linked) return 'fromBank'
  if (committing) return 'saving'
  if (commitError || readOnly) return 'notSaved'
  return ready ? 'willSave' : 'willSaveWhenFits'
}

// The ids for `aria-describedby`.
/** @param {string | false} clashesId @param {string | false} notHebrewId @param {{ 'aria-describedby'?: string }} keys */
export const answerDescribedBy = (clashesId, notHebrewId, keys) => cx(clashesId, notHebrewId, keys['aria-describedby'])
