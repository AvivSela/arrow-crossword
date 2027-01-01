// @ts-check
// What a key on an editor grid cell does.

/** @typedef {{ key: string, shiftKey?: boolean, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} Key */
/** @typedef {{ type: 'move', r: number, c: number } | { type: 'edit' | 'click' | 'second' | 'none' }} KeyAction */

// [row, column] steps. The grid is right-to-left, so the left arrow goes to the next column.
const STEPS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, 1], ArrowRight: [0, -1] }

/** @param {number} n @param {number} size */
export const clamp = (n, size) => Math.min(size - 1, Math.max(0, n))

// `onCell` says that the cell itself has the key, not a button in it; `oneClue` that it holds one clue and no picture.
// Null leaves the key alone, and any action takes it from the browser, also 'none', which does nothing else.
/**
 * @param {Key} e
 * @param {{ r: number, c: number, rows: number, cols: number, onCell: boolean, readOnly: boolean, mode: string,
 *   oneClue: boolean }} at
 * @returns {KeyAction | null}
 */
export function editorKey(e, { r, c, rows, cols, onCell, readOnly, mode, oneClue }) {
  if (e.altKey || e.ctrlKey || e.metaKey) return null
  /** @type {Record<string, number[]>} */
  const steps = { ...STEPS, Home: [0, -cols], End: [0, cols] }
  const step = steps[e.key]
  if (step) return { type: 'move', r: clamp(r + step[0], rows), c: clamp(c + step[1], cols) }
  if (e.key === 'F2') return { type: 'edit' }
  if ((e.key !== 'Enter' && e.key !== ' ') || !onCell) return null
  if (readOnly) return { type: 'none' }
  const second = e.key === 'Enter' && e.shiftKey && mode === 'clues' && oneClue
  return { type: second ? 'second' : 'click' }
}
