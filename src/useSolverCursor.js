// @ts-check
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cellKey } from './boardRender'
import { entryAt, entryForTap, firstToType, keyAt, keysInScope, nextCellEntries, wordBy } from './cursorMoves'
import { useHiddenInput } from './useHiddenInput'
import { useKeepCursorInView } from './useKeepCursorInView'
import { useLetterSharing } from './useLetterSharing'
import { useWordTyping } from './useWordTyping'
import { useWrongKeyboardHint } from './useWrongKeyboardHint'

/** @import { Analysis, Board, Placement } from './types.js' */
/** @import { Cursor } from './cursorMoves.js' */

/**
 * What the cursor reads from a game's session or the demo board's. The board and its lookups are null until loaded.
 * @typedef {{
 *   board: Pick<Board, 'rows' | 'cols' | 'placements'> | null,
 *   analysis: Analysis | null,
 *   byId: Map<string | undefined, Placement> | null,
 *   filled: Record<string, string>,
 *   pencil: Record<string, string>,
 *   checked: Record<string, boolean>,
 *   revealedCells: Record<string, boolean>,
 *   solved: boolean,
 *   pencilMode: boolean,
 *   writeCell: (key: string, letter: string, pencil?: boolean, local?: boolean) => void,
 *   shareLetters: () => void,
 * }} CursorSession
 */

// Keep taps from stealing focus from the hidden input, which would dismiss
// the mobile keyboard between cells.
export const keepFocus = (/** @type {{ preventDefault: () => void }} */ e) => e.preventDefault()

// The cursor (selected placement + index along its path), selection and navigation. Typing is in useWordTyping.js and
// the hidden input that receives it in useHiddenInput.js. Writes go through `writeCell`; nothing here talks to Supabase.
export function useSolverCursor(/** @type {CursorSession} */ session) {
  const { board, analysis, byId, filled, pencil, checked, revealedCells, solved, pencilMode } = session
  const { writeCell, shareLetters } = session
  const [active, setActive] = useState(/** @type {Cursor | null} */ (null))
  const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null))
  const exitRef = useRef(/** @type {HTMLElement | null} */ (null)) // where focus goes on Escape: a stop after the grid
  const pencilRef = useRef(/** @type {HTMLButtonElement | null} */ (null)) // the toolbar's first action button
  const { wrongKeyboard, lettersOf } = useWrongKeyboardHint() // before the sharing effects: cleanup order
  const share = useLetterSharing(shareLetters)
  const { follow, keepThroughZoom, typing } = useKeepCursorInView(inputRef, active, solved)

  // Solved boards are read-only: drop the keyboard.
  useEffect(() => {
    if (solved) inputRef.current?.blur()
  }, [solved])

  const activePlacement = active && byId ? byId.get(active.pid) : null
  const activeCell = activePlacement ? activePlacement.path[/** @type {Cursor} */ (active).i] : null
  const activePathKeys = new Set(activePlacement ? activePlacement.path.map((p) => cellKey(p.r, p.c)) : [])
  const words = useWordTyping(
    { filled, pencil, revealedCells, pencilMode, writeCell },
    { active, activePlacement, setActive, share, follow }
  )
  const { endRun } = words

  const focusInput = () => !solved && inputRef.current?.focus()

  // The Check and Reveal menus and the grid's cells exist only on a loaded board, so the casts from null below hold.
  const scopeKeys = (/** @type {string} */ scope) =>
    keysInScope(scope, /** @type {Analysis} */ (analysis), activePlacement, active?.i)

  // Focusing scrolls the input into view, so it has to be on the new cell first: render the move
  // before focusing. This stays synchronous, so a tap still opens the phone keyboard.
  const moveAndFocus = (/** @type {Cursor} */ next) => {
    // Blur commits a composition, so the keyboard does not carry its letters into the next word.
    if (words.isComposing()) /** @type {HTMLInputElement} */ (inputRef.current).blur()
    flushSync(() => setActive(next))
    focusInput()
  }

  const moveToPlacement = (/** @type {Placement} */ p) => {
    if (solved) return
    const first = firstToType(p, filled, checked)
    // Only published boards and the demo board get here, and their placements have ids.
    moveAndFocus({ pid: /** @type {string} */ (p.id), i: first })
    endRun(first > 0 ? { start: first, typed: [] } : null)
  }

  // A tapped clue: the square the cursor goes to may be off screen or under the keyboard.
  const selectPlacement = (/** @type {Placement} */ p) => {
    moveToPlacement(p)
    follow({ ifHidden: true })
  }

  const selectCell = (/** @type {number} */ r, /** @type {number} */ c) => {
    if (solved) return
    // Only answer cells are tapped, so the cell has entries.
    const entries = /** @type {NonNullable<ReturnType<Analysis['pathCells']['get']>>} */ (
      /** @type {Analysis} */ (analysis).pathCells.get(cellKey(r, c))
    )
    const onCursor = activeCell && activeCell.r === r && activeCell.c === c
    const entry = entryForTap(entries, active, onCursor)
    moveAndFocus({ pid: /** @type {string} */ (entry.placement.id), i: entry.index })
    endRun()
  }

  // The cursor goes to an answer cell, in the active word if it runs through it.
  const goToCell = (/** @type {string} */ key) => {
    if (solved) return
    // `key` is an answer cell: from a Check or the lost-letters list.
    const entries = /** @type {NonNullable<ReturnType<Analysis['pathCells']['get']>>} */ (
      /** @type {Analysis} */ (analysis).pathCells.get(key)
    )
    const entry = entryAt(entries, active?.pid)
    follow()
    moveAndFocus({ pid: /** @type {string} */ (entry.placement.id), i: entry.index })
    endRun()
  }

  const moveBySteps = (/** @type {number[]} */ step) => {
    if (!activeCell) return
    // There is an active cell, so the board is loaded and `active` is set.
    const entries = nextCellEntries(
      /** @type {NonNullable<CursorSession['board']>} */ (board),
      /** @type {Analysis} */ (analysis).pathCells,
      activeCell,
      step
    )
    if (!entries) return
    const entry = entryAt(entries, /** @type {Cursor} */ (active).pid)
    follow()
    endRun()
    setActive({ pid: /** @type {string} */ (entry.placement.id), i: entry.index })
  }

  const jumpWord = (/** @type {number} */ delta) => {
    follow()
    // Reached from the input, the clue bar and the skip link, all offered only with a loaded board.
    moveToPlacement(wordBy(/** @type {NonNullable<CursorSession['board']>} */ (board).placements, active, delta))
  }

  // The skip link's way into the grid: back to the selected word, else to the first clue.
  const enterGrid = () => {
    if (!activePlacement) return jumpWord(1)
    follow()
    focusInput()
  }

  // Shift+Tab from the Escape stop would land in the grid again, so it goes to the toolbar instead.
  // On a solved board the button is disabled and the grid no longer traps Tab: the browser's own move stays.
  const onExitKeyDown = (/** @type {import('react').KeyboardEvent} */ e) => {
    if (e.key !== 'Tab' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
    if (!pencilRef.current || pencilRef.current.disabled) return
    e.preventDefault()
    pencilRef.current.focus()
  }

  const inputProps = useHiddenInput({
    solved,
    activeCell,
    inputRef,
    exitRef,
    typing: words,
    lettersOf,
    jumpWord,
    moveBySteps,
  })

  return {
    active,
    activePlacement,
    activeCell,
    activePathKeys,
    keyAt,
    scopeKeys,
    focusInput,
    selectPlacement,
    selectCell,
    goToCell,
    share,
    jumpWord,
    enterGrid,
    inputProps,
    exitRef,
    onExitKeyDown,
    pencilRef,
    wrongKeyboard,
    keepThroughZoom,
    typing,
  }
}
