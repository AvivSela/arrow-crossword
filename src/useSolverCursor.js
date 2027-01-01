import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cellKey } from './boardRender'
import { entryAt, entryForTap, firstToType, keyAt, keysInScope, nextCellEntries, wordBy } from './cursorMoves'
import { useHiddenInput } from './useHiddenInput'
import { useKeepCursorInView } from './useKeepCursorInView'
import { useLetterSharing } from './useLetterSharing'
import { useWordTyping } from './useWordTyping'
import { useWrongKeyboardHint } from './useWrongKeyboardHint'

// Keep taps from stealing focus from the hidden input, which would dismiss
// the mobile keyboard between cells.
export const keepFocus = (e) => e.preventDefault()

// The cursor (selected placement + index along its path), selection and navigation. Typing is in useWordTyping.js and
// the hidden input that receives it in useHiddenInput.js. Writes go through `writeCell`; nothing here talks to Supabase.
export function useSolverCursor(session) {
  const { board, analysis, byId, filled, pencil, checked, revealedCells, solved, pencilMode } = session
  const { writeCell, shareLetters } = session
  const [active, setActive] = useState(null) // { pid, i }
  const inputRef = useRef(null)
  const exitRef = useRef(null) // where focus goes on Escape: a stop after the grid
  const pencilRef = useRef(null) // the toolbar's first action button
  const { wrongKeyboard, lettersOf } = useWrongKeyboardHint() // before the sharing effects: cleanup order
  const share = useLetterSharing(shareLetters)
  const { follow, keepThroughZoom, typing } = useKeepCursorInView(inputRef, active, solved)

  // Solved boards are read-only: drop the keyboard.
  useEffect(() => {
    if (solved) inputRef.current?.blur()
  }, [solved])

  const activePlacement = active && byId ? byId.get(active.pid) : null
  const activeCell = activePlacement ? activePlacement.path[active.i] : null
  const activePathKeys = new Set(activePlacement ? activePlacement.path.map((p) => cellKey(p.r, p.c)) : [])
  const words = useWordTyping(
    { filled, pencil, revealedCells, pencilMode, writeCell },
    { active, activePlacement, setActive, share, follow }
  )
  const { endRun } = words

  const focusInput = () => !solved && inputRef.current?.focus()

  const scopeKeys = (scope) => keysInScope(scope, analysis, activePlacement, active?.i)

  // Focusing scrolls the input into view, so it has to be on the new cell first: render the move
  // before focusing. This stays synchronous, so a tap still opens the phone keyboard.
  const moveAndFocus = (next) => {
    // Blur commits a composition, so the keyboard does not carry its letters into the next word.
    if (words.isComposing()) inputRef.current.blur()
    flushSync(() => setActive(next))
    focusInput()
  }

  const moveToPlacement = (p) => {
    if (solved) return
    const first = firstToType(p, filled, checked)
    moveAndFocus({ pid: p.id, i: first })
    endRun(first > 0 ? { start: first, typed: [] } : null)
  }

  // A tapped clue: the square the cursor goes to may be off screen or under the keyboard.
  const selectPlacement = (p) => {
    moveToPlacement(p)
    follow({ ifHidden: true })
  }

  const selectCell = (r, c) => {
    if (solved) return
    const entries = analysis.pathCells.get(cellKey(r, c))
    const onCursor = activeCell && activeCell.r === r && activeCell.c === c
    const entry = entryForTap(entries, active, onCursor)
    moveAndFocus({ pid: entry.placement.id, i: entry.index })
    endRun()
  }

  // The cursor goes to an answer cell, in the active word if it runs through it.
  const goToCell = (key) => {
    if (solved) return
    const entry = entryAt(analysis.pathCells.get(key), active?.pid)
    follow()
    moveAndFocus({ pid: entry.placement.id, i: entry.index })
    endRun()
  }

  const moveBySteps = (step) => {
    if (!activeCell) return
    const entries = nextCellEntries(board, analysis.pathCells, activeCell, step)
    if (!entries) return
    const entry = entryAt(entries, active.pid)
    follow()
    endRun()
    setActive({ pid: entry.placement.id, i: entry.index })
  }

  const jumpWord = (delta) => {
    follow()
    moveToPlacement(wordBy(board.placements, active, delta))
  }

  // The skip link's way into the grid: back to the selected word, else to the first clue.
  const enterGrid = () => {
    if (!activePlacement) return jumpWord(1)
    follow()
    focusInput()
  }

  // Shift+Tab from the Escape stop would land in the grid again, so it goes to the toolbar instead.
  // On a solved board the button is disabled and the grid no longer traps Tab: the browser's own move stays.
  const onExitKeyDown = (e) => {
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
