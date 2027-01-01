// @ts-check
// The text and class names of the solver grid's cells.

import { wordLengths } from '../boardRender'
import { cx } from '../cx'

/** @typedef {import('../types').Placement} Placement */

/**
 * A clue as a cell's label says it: its text (or the picture word), with the word lengths when there are several.
 * @param {Placement} placement
 * @param {string} pictureText
 * @param {(lengths: number[]) => string} wordLengthsText
 */
function spokenClue({ snapshot }, pictureText, wordLengthsText) {
  const clue = snapshot.clue || pictureText
  const lengths = wordLengths(snapshot.answer)
  return lengths.length > 1 ? `${clue}, ${wordLengthsText(lengths)}` : clue
}

/**
 * An answer cell's label. At a crossing it names the active word's clue alone, otherwise every clue through the cell.
 * @param {{
 *   cellLabel: (row: number, col: number, letter: string | undefined, pencil: boolean, pending: string | undefined,
 *     clues: string[], players: string[], revealed: boolean) => string,
 *   row: number,
 *   col: number,
 *   letter: string | undefined,
 *   pencilLetter: string | undefined,
 *   pendingText: string | undefined,
 *   entries: { placement: Placement }[],
 *   activePid: string | undefined,
 *   pictureText: string,
 *   wordLengthsText: (lengths: number[]) => string,
 *   players: { name: string }[],
 *   revealed: boolean,
 * }} cell
 */
export function answerCellLabel({
  cellLabel,
  row,
  col,
  letter,
  pencilLetter,
  pendingText,
  entries,
  activePid,
  pictureText,
  wordLengthsText,
  players,
  revealed,
}) {
  const clues = entries.map((e) => e.placement)
  const current = clues.filter((p) => p.id === activePid)
  return cellLabel(
    row,
    col,
    letter || pencilLetter,
    !letter && !!pencilLetter,
    pendingText,
    (current.length ? current : clues).map((p) => spokenClue(p, pictureText, wordLengthsText)),
    players.map((p) => p.name),
    revealed
  )
}

/** @param {{ inWord: boolean, isCursor: unknown, isRight: unknown, isWrong: unknown, isPending: boolean }} state */
export const answerCellClass = ({ inWord, isCursor, isRight, isWrong, isPending }) =>
  cx(
    'sv-cell sv-cell--answer',
    inWord && 'is-word',
    isCursor && 'is-cursor',
    isRight && 'is-right',
    isWrong && 'is-wrong',
    isPending && 'is-pending'
  )
