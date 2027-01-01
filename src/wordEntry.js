// @ts-check
// What typing into a word writes. Pure: `filled` is the render's snapshot, on purpose, for a whole keystroke;
// `run` is the word being typed from past its first squares, or around revealed ones: { start, typed }.
import { keyAt } from './cursorMoves'

/** @typedef {import('./types.js').Placement} Placement */
/** @typedef {{ start: number, typed: string[] }} Run */
/** @typedef {Record<string, unknown>} Revealed */
/** @typedef {Record<string, string>} Filled */

/**
 * A revealed letter is locked: typing and Backspace pass over its square.
 * @param {Placement} p @param {number} i @param {Revealed} revealed
 */
export const isLocked = (p, i, revealed) => !!revealed[keyAt(p, i)]

/**
 * The square for the nth letter typed from `from`: locked ones are skipped and the last open one repeats.
 * Undefined when no square from there on is open.
 * @param {Placement} p @param {number} from @param {Revealed} revealed
 */
export function squaresFrom(p, from, revealed) {
  const { path } = p
  const open = [...path.keys()].filter((i) => i >= Math.min(from, path.length - 1) && !isLocked(p, i, revealed))
  return (/** @type {number} */ n) => open[Math.min(n, open.length - 1)]
}

/**
 * Whether the run starts with this keystroke: a word with a revealed square may be typed whole however the cursor
 * got to its start, and every square before `from` is locked.
 * @param {Placement} p @param {number} from @param {Revealed} revealed
 */
export const startsLockedRun = (p, from, revealed) =>
  p.path.some((_, i) => isLocked(p, i, revealed)) && p.path.every((_, i) => i >= from || isLocked(p, i, revealed))

// The nth square of the word was there before the typing began, or is locked.
/** @param {Run} run @param {Placement} p @param {number} n @param {Revealed} revealed */
const isKept = (run, p, n, revealed) => n < run.start || isLocked(p, n, revealed)

/**
 * Whether `word` could still be the whole word typed again, with letters now sitting further along than
 * `realignment` would put them. Those are not sent to the others meanwhile.
 * @param {Run | null} run @param {string[] | undefined} word
 * @param {Placement} p @param {Filled} filled @param {Revealed} revealed
 */
export function retyping(run, word, p, filled, revealed) {
  if (!run || !word) return false
  return (
    word.length < p.path.length &&
    word.some((_, n) => isKept(run, p, n, revealed)) &&
    word.every((letter, n) => !isKept(run, p, n, revealed) || letter === filled[keyAt(p, n)])
  )
}

/**
 * When what was typed since the word was picked is the whole word, filled and locked squares included, it went in
 * out of place: the [key, letter] writes that move it back. Null when it did not.
 * @param {Run} run @param {string[]} word
 * @param {Placement} p @param {Filled} filled @param {Revealed} revealed
 * @returns {[string, string][] | null}
 */
export function realignment(run, word, p, filled, revealed) {
  const { path } = p
  if (word.length !== path.length) return null
  if (!word.every((letter, i) => !isKept(run, p, i, revealed) || letter === filled[keyAt(p, i)])) return null
  return word.slice(run.start).map((letter, n) => [keyAt(p, run.start + n), letter])
}

/**
 * After a realign each letter has its own position in the word, and a locked one takes none of the others'.
 * @param {Placement} p @param {string[]} word @param {number} from @param {Revealed} revealed
 * @returns {Map<number, string>}
 */
export const inPlaceSquares = (p, word, from, revealed) =>
  new Map(
    word
      .map((letter, n) => /** @type {[number, string]} */ ([Math.min(from + n, p.path.length - 1), letter]))
      .filter(([i]) => !isLocked(p, i, revealed))
  )

/**
 * What changed between two updates of a composition: the squares to write, and those to clear (never below `keep`).
 * @param {Map<number, string>} before @param {Map<number, string>} after @param {number} keep
 */
export const composedChanges = (before, after, keep) => ({
  writes: [...after].filter(([i, letter]) => before.get(i) !== letter),
  clears: [...before.keys()].filter((i) => !after.has(i) && i >= keep),
})
