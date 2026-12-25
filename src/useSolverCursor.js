import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cellKey, normalizeLetter } from './boardRender'
import { useKeepCursorInView } from './useKeepCursorInView'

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
// A Latin letter: what a keyboard that is not set to Hebrew types (digits are typed on any keyboard).
const FOREIGN_KEY = /[A-Za-z]/

// How long the wrong-keyboard hint stays up.
const HINT_MS = 6000

export function useSolverCursor({ board, analysis, byId, filled, pencil, checked, solved, pencilMode, writeCell }) {
  const [active, setActive] = useState(null) // { pid, i }
  const inputRef = useRef(null)
  const exitRef = useRef(null) // where focus goes on Escape: a stop after the grid
  const pencilRef = useRef(null) // the toolbar's first action button
  const [wrongKeyboard, setWrongKeyboard] = useState(false)
  const hinted = useRef(false) // the hint comes once per visit, not on every key
  const hintTimer = useRef(0)
  // The word a keyboard is still composing: where it started and the letters already on the board.
  const composition = useRef(null) // { start, letters, keep }
  // Kept while a picked word is typed from past its filled first squares: players often retype those too.
  const run = useRef(null) // { start, typed }
  useEffect(() => () => clearTimeout(hintTimer.current), [])
  const { follow, keepThroughZoom } = useKeepCursorInView(inputRef, active, solved)

  // Solved boards are read-only: drop the keyboard.
  useEffect(() => {
    if (solved) inputRef.current?.blur()
  }, [solved])

  const activePlacement = active && byId ? byId.get(active.pid) : null
  const activeCell = activePlacement ? activePlacement.path[active.i] : null
  const activePathKeys = new Set(activePlacement ? activePlacement.path.map((p) => cellKey(p.r, p.c)) : [])
  const keyAt = (p, i) => cellKey(p.path[i].r, p.path[i].c)

  const focusInput = () => !solved && inputRef.current?.focus()

  // Keys the Check/Reveal menus act on: the cursor cell, the whole active word or every answer cell.
  const scopeKeys = (scope) => {
    if (scope === 'board') return [...analysis.pathCells.keys()]
    if (!activePlacement) return []
    return scope === 'cell'
      ? [keyAt(activePlacement, active.i)]
      : activePlacement.path.map((_, i) => keyAt(activePlacement, i))
  }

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
    // The first square still to be typed: empty, or marked wrong by a Check.
    const first = p.path.findIndex((_, i) => !filled[keyAt(p, i)] || checked[keyAt(p, i)])
    moveAndFocus({ pid: p.id, i: Math.max(first, 0) })
    run.current = first > 0 ? { start: first, typed: [] } : null
  }

  // A tapped clue: the square the cursor goes to may be off screen or under the keyboard.
  const selectPlacement = (p) => {
    moveToPlacement(p)
    follow({ ifHidden: true })
  }

  // Re-tapping the selected cell flips to the other word through it (crossings).
  const selectCell = (r, c) => {
    if (solved) return
    const entries = analysis.pathCells.get(cellKey(r, c))
    const onCursor = activeCell && activeCell.r === r && activeCell.c === c
    let entry
    if (onCursor && entries.length > 1) {
      const at = entries.findIndex((e) => e.placement.id === active.pid)
      entry = entries[(at + 1) % entries.length]
    } else {
      entry = entries.find((e) => e.placement.id === active?.pid) || entries[0]
    }
    moveAndFocus({ pid: entry.placement.id, i: entry.index })
    run.current = null
  }

  // The cursor goes to an answer cell, in the active word if it runs through it.
  const goToCell = (key) => {
    if (solved) return
    const entries = analysis.pathCells.get(key)
    const entry = entries.find((e) => e.placement.id === active?.pid) || entries[0]
    follow()
    moveAndFocus({ pid: entry.placement.id, i: entry.index })
    run.current = null
  }

  const moveBySteps = ([dr, dc]) => {
    if (!activeCell) return
    let { r, c } = activeCell
    for (;;) {
      r += dr
      c += dc
      if (r < 0 || c < 0 || r >= board.rows || c >= board.cols) return
      const entries = analysis.pathCells.get(cellKey(r, c))
      if (entries) {
        const entry = entries.find((e) => e.placement.id === active.pid) || entries[0]
        follow()
        run.current = null
        setActive({ pid: entry.placement.id, i: entry.index })
        return
      }
    }
  }

  const jumpWord = (delta) => {
    const list = board.placements
    const found = active ? list.findIndex((p) => p.id === active.pid) : -1
    const at = found >= 0 ? found : delta > 0 ? -1 : 0 // nothing selected: next is the first clue, previous the last
    follow()
    moveToPlacement(list[(at + delta + list.length) % list.length])
  }

  // When what was typed since the word was picked is the whole word, filled squares included, it went in
  // late: move it back into place. Returns whether it did.
  const realign = (word) => {
    if (!run.current) return false
    const { start } = run.current
    const { path } = activePlacement
    if (word.length !== path.length) return false
    if (!word.slice(0, start).every((letter, i) => letter === filled[keyAt(activePlacement, i)])) return false
    for (let i = start; i < path.length; i++) writeCell(keyAt(activePlacement, i), word[i], pencilMode)
    run.current = null
    return true
  }

  const typeLetters = (letters) => {
    if (!activePlacement) return
    let i = active.i
    for (const letter of letters) {
      writeCell(keyAt(activePlacement, i), letter, pencilMode)
      i = Math.min(i + 1, activePlacement.path.length - 1) // stay on the last cell
      run.current?.typed.push(letter)
      if (run.current) realign(run.current.typed)
    }
    follow()
    setActive({ pid: active.pid, i })
  }

  const clear = (key) => writeCell(key, '', !filled[key])

  // Composed letters go on the board as they are typed, so none depend on the keyboard committing them.
  // Only the squares that differ from the last update are written.
  const composeLetters = (letters) => {
    // Noted even with no word selected, so that picking one ends this composition.
    composition.current ??= { start: active?.i, letters: [], keep: 0 }
    if (!activePlacement) return
    const typed = run.current?.typed
    const keep = run.current?.start
    if (typed && realign([...typed, ...letters])) {
      // The composed letters now sit further back; the squares that were filled before are never cleared.
      composition.current = { start: typed.length, letters, keep }
      follow()
      setActive({ pid: active.pid, i: activePlacement.path.length - 1 })
      return
    }
    const { start } = composition.current
    const at = (n) => Math.min(start + n, activePlacement.path.length - 1) // as typeLetters: stay on the last cell
    const squares = (word) => new Map(word.map((letter, n) => [at(n), letter]))
    const before = squares(composition.current.letters)
    const after = squares(letters)
    for (const [i, letter] of after) {
      if (before.get(i) !== letter) writeCell(keyAt(activePlacement, i), letter, pencilMode)
    }
    for (const i of before.keys()) {
      if (!after.has(i) && i >= composition.current.keep) clear(keyAt(activePlacement, i))
    }
    composition.current.letters = letters
    follow()
    setActive({ pid: active.pid, i: at(letters.length) })
  }

  // Delete: empties the cursor's square and stays on it. Returns whether there was a letter to erase.
  const erase = () => {
    if (!activePlacement) return false
    const here = keyAt(activePlacement, active.i)
    if (!filled[here] && !pencil[here]) return false
    run.current = null
    clear(here)
    return true
  }

  // Backspace: on an empty square it goes back one and erases there.
  const backspace = () => {
    if (erase() || !activePlacement) return
    run.current = null
    if (active.i > 0) {
      clear(keyAt(activePlacement, active.i - 1))
      follow()
      setActive({ pid: active.pid, i: active.i - 1 })
    }
  }

  const lettersOf = (v) => {
    if (!hinted.current && FOREIGN_KEY.test(v)) {
      hinted.current = true
      setWrongKeyboard(true)
      hintTimer.current = setTimeout(() => setWrongKeyboard(false), HINT_MS)
    }
    return [...v].map(normalizeLetter).filter(Boolean)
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
    lang: 'he',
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
    jumpWord,
    inputProps,
    exitRef,
    onExitKeyDown,
    pencilRef,
    wrongKeyboard,
    keepThroughZoom,
  }
}
