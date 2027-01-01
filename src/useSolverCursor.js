import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cellKey } from './boardRender'
import { entryAt, entryForTap, firstToType, keyAt, keysInScope, nextCellEntries, wordBy } from './cursorMoves'
import { useKeepCursorInView } from './useKeepCursorInView'
import { useLetterSharing } from './useLetterSharing'
import { useWrongKeyboardHint } from './useWrongKeyboardHint'
import {
  composedChanges,
  inPlaceSquares,
  isLocked,
  realignment,
  retyping as isRetyping,
  squaresFrom,
  startsLockedRun,
} from './wordEntry'

// The hidden input always holds this zero-width sentinel so a soft-keyboard
// Backspace (which Android reports as keydown 229 and never fires on an empty
// input) still shows up as a change to ''.
const SENTINEL = '​'

// Screen direction -> logical (dr, dc). The grid is RTL, so screen-right is c - 1.
const ARROW_KEYS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, 1],
  ArrowRight: [0, -1],
}

// Keep taps from stealing focus from the hidden input, which would dismiss
// the mobile keyboard between cells.
export const keepFocus = (e) => e.preventDefault()

// The cursor (selected placement + index along its path), selection and the hidden input that
// receives all typing. Writes go through `writeCell`; this hook never talks to Supabase.
export function useSolverCursor(session) {
  const { board, analysis, byId, filled, pencil, checked, revealedCells, solved, pencilMode } = session
  const { writeCell, shareLetters } = session
  const [active, setActive] = useState(null) // { pid, i }
  const inputRef = useRef(null)
  const exitRef = useRef(null) // where focus goes on Escape: a stop after the grid
  const pencilRef = useRef(null) // the toolbar's first action button
  const { wrongKeyboard, lettersOf } = useWrongKeyboardHint() // before the sharing effects: cleanup order
  // The word a keyboard is still composing: where it started and the letters already on the board.
  const composition = useRef(null) // { start, letters, keep }
  // Kept while a word is typed from past its filled first squares, or around revealed ones: players often retype
  // those too.
  const run = useRef(null) // { start, typed }
  const share = useLetterSharing(shareLetters)
  // The cursor leaves the word being typed, or a letter is deleted: what is on the board stays there.
  const endRun = (next = null) => {
    share()
    run.current = next
  }
  const { follow, keepThroughZoom, typing } = useKeepCursorInView(inputRef, active, solved)

  // Solved boards are read-only: drop the keyboard.
  useEffect(() => {
    if (solved) inputRef.current?.blur()
  }, [solved])

  const activePlacement = active && byId ? byId.get(active.pid) : null
  const activeCell = activePlacement ? activePlacement.path[active.i] : null
  const activePathKeys = new Set(activePlacement ? activePlacement.path.map((p) => cellKey(p.r, p.c)) : [])
  // A revealed letter is locked: typing and Backspace pass over its square.
  const locked = (p, i) => isLocked(p, i, revealedCells)

  const focusInput = () => !solved && inputRef.current?.focus()

  const scopeKeys = (scope) => keysInScope(scope, analysis, activePlacement, active?.i)

  // Focusing scrolls the input into view, so it has to be on the new cell first: render the move
  // before focusing. This stays synchronous, so a tap still opens the phone keyboard.
  const moveAndFocus = (next) => {
    // Blur commits a composition, so the keyboard does not carry its letters into the next word.
    if (composition.current) inputRef.current.blur()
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

  const retyping = (word) => isRetyping(run.current, word, activePlacement, filled, revealedCells)

  // Moves a whole word that went in out of place back where it belongs. Returns whether it did.
  const realign = (word) => {
    const writes = realignment(run.current, word, activePlacement, filled, revealedCells)
    if (!writes) return false
    for (const [key, letter] of writes) writeCell(key, letter, pencilMode)
    run.current = null
    return true
  }

  // Decided when typing begins: the reveal may have come after the word was picked.
  const startLockedRun = () => {
    if (run.current || !startsLockedRun(activePlacement, active.i, revealedCells)) return
    run.current = { start: active.i, typed: [] }
  }

  const typeLetters = (letters) => {
    if (!activePlacement) return
    startLockedRun()
    const at = squaresFrom(activePlacement, active.i, revealedCells)
    letters.forEach((letter, n) => {
      run.current?.typed.push(letter)
      const local = retyping(run.current?.typed)
      if (at(n) !== undefined) writeCell(keyAt(activePlacement, at(n)), letter, pencilMode, local)
      if (run.current) realign(run.current.typed)
    })
    share(retyping(run.current?.typed))
    follow()
    setActive({ pid: active.pid, i: at(letters.length) ?? active.i })
  }

  const clear = (key) => writeCell(key, '', !filled[key])

  // Composed letters go on the board as they are typed, so none depend on the keyboard committing them.
  // Only the squares that differ from the last update are written.
  const composeLetters = (letters) => {
    // Noted even with no word selected, so that picking one ends this composition.
    composition.current ??= { start: active?.i, letters: [], keep: 0, squares: new Map() }
    if (!activePlacement) return
    const { path } = activePlacement
    if (!composition.current.letters.length) startLockedRun()
    const typed = run.current?.typed
    const keep = run.current?.start
    if (typed && realign([...typed, ...letters])) {
      // The composed letters now sit further back; the squares that were filled before are never cleared.
      const start = typed.length
      composition.current = {
        start,
        letters,
        keep,
        aligned: true,
        squares: inPlaceSquares(activePlacement, letters, start, revealedCells),
      }
      share()
      follow()
      setActive({ pid: active.pid, i: path.length - 1 })
      return
    }
    const { start, aligned, squares: before } = composition.current
    const at = squaresFrom(activePlacement, start, revealedCells) // as typeLetters
    const open = at(0) === undefined ? [] : letters
    const after = aligned
      ? inPlaceSquares(activePlacement, letters, start, revealedCells)
      : new Map(open.map((letter, n) => [at(n), letter]))
    const local = retyping([...(typed ?? []), ...letters])
    const { writes, clears } = composedChanges(before, after, composition.current.keep)
    for (const [i, letter] of writes) writeCell(keyAt(activePlacement, i), letter, pencilMode, local)
    for (const i of clears) clear(keyAt(activePlacement, i))
    composition.current.letters = letters
    composition.current.squares = after
    share(local)
    follow()
    setActive({
      pid: active.pid,
      i: (aligned ? Math.min(start + letters.length, path.length - 1) : at(letters.length)) ?? active.i,
    })
  }

  // Delete: empties the cursor's square and stays on it. Returns whether there was a letter it could erase.
  const erase = () => {
    if (!activePlacement || locked(activePlacement, active.i)) return false
    const here = keyAt(activePlacement, active.i)
    if (!filled[here] && !pencil[here]) return false
    endRun()
    clear(here)
    return true
  }

  // Backspace: on an empty or locked square it goes back to the last open one and erases there.
  const backspace = () => {
    if (erase() || !activePlacement) return
    endRun()
    const back = activePlacement.path.findLastIndex((_, i) => i < active.i && !locked(activePlacement, i))
    if (back >= 0) {
      clear(keyAt(activePlacement, back))
      follow()
      setActive({ pid: active.pid, i: back })
    }
  }

  const handleCompositionStart = () => {
    composition.current = null
  }

  const handleCompositionEnd = (e) => {
    if (composition.current) run.current?.typed.push(...composition.current.letters)
    composition.current = null
    e.target.value = SENTINEL
  }

  // The input is uncontrolled: rewriting its value during a composition would end it.
  const handleInput = (e) => {
    if (solved) return
    const input = e.target
    const v = input.value
    const { isComposing, inputType } = e.nativeEvent
    // WebKit takes the composed text out before it puts the committed one in: nothing to clear on the board.
    if (inputType === 'deleteCompositionText') return
    // It may also send the committed text as a plain input before compositionend: compare, don't type it again.
    if (isComposing || composition.current) {
      composeLetters(lettersOf(v))
      if (!isComposing) handleCompositionEnd(e)
      return
    }
    input.value = SENTINEL
    if (v === '') return backspace() // sentinel deleted (soft keyboard)
    if (v !== SENTINEL) typeLetters(lettersOf(v))
  }

  const handleKeyDown = (e) => {
    // Tab is taken for word-jumping, so Escape is the way out of the grid for keyboard users.
    if (e.key === 'Escape') {
      e.currentTarget.blur()
      exitRef.current?.focus() // a visible stop, so the next Tab continues after the grid
      return
    }
    if (solved) return
    if (e.nativeEvent.isComposing) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Backspace') {
      e.preventDefault()
      backspace()
    } else if (e.key === 'Delete') {
      e.preventDefault()
      erase()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      jumpWord(e.shiftKey ? -1 : 1)
    } else if (ARROW_KEYS[e.key]) {
      e.preventDefault()
      moveBySteps(ARROW_KEYS[e.key])
    }
  }

  // Shift+Tab from the Escape stop would land in the grid again, so it goes to the toolbar instead.
  // On a solved board the button is disabled and the grid no longer traps Tab: the browser's own move stays.
  const onExitKeyDown = (e) => {
    if (e.key !== 'Tab' || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
    if (!pencilRef.current || pencilRef.current.disabled) return
    e.preventDefault()
    pencilRef.current.focus()
  }

  // Spread onto the one hidden <input>. It sits over the cursor cell so the browser scrolls it
  // (and the keyboard) into view; 16px+ font stops iOS from zooming on focus.
  const inputProps = {
    ref: inputRef,
    defaultValue: SENTINEL,
    readOnly: solved,
    onChange: handleInput,
    onCompositionStart: handleCompositionStart,
    onCompositionEnd: handleCompositionEnd,
    onKeyDown: handleKeyDown,
    dir: 'rtl',
    autoComplete: 'off',
    autoCorrect: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
    'aria-describedby': 'sv-keys-hint',
    enterKeyHint: 'next',
    className: 'sv-input',
    style: {
      opacity: 0,
      border: 0,
      padding: 0,
      margin: 0,
      background: 'transparent',
      fontSize: 16,
      caretColor: 'transparent',
      pointerEvents: 'none',
      right: activeCell ? `calc(${activeCell.c} * (var(--cell) + 1px))` : 0,
      top: activeCell ? `calc(${activeCell.r} * (var(--cell) + 1px))` : 0,
    },
  }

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
