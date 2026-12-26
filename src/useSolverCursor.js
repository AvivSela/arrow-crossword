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

// How long after the last key letters that may be a retype of the word are sent anyway.
const SHARE_MS = 3000

export function useSolverCursor(session) {
  const { board, analysis, byId, filled, pencil, checked, revealedCells, solved, pencilMode } = session
  const { writeCell, shareLetters } = session
  const [active, setActive] = useState(null) // { pid, i }
  const inputRef = useRef(null)
  const exitRef = useRef(null) // where focus goes on Escape: a stop after the grid
  const pencilRef = useRef(null) // the toolbar's first action button
  const [wrongKeyboard, setWrongKeyboard] = useState(false)
  const hinted = useRef(false) // the hint comes once per visit, not on every key
  const hintTimer = useRef(0)
  // The word a keyboard is still composing: where it started and the letters already on the board.
  const composition = useRef(null) // { start, letters, keep }
  // Kept while a word is typed from past its filled first squares, or around revealed ones: players often retype
  // those too.
  const run = useRef(null) // { start, typed }
  useEffect(() => () => clearTimeout(hintTimer.current), [])
  const shareTimer = useRef(0)
  // Leaving the page must not strand letters that have not been sent.
  useEffect(() => {
    // A hidden tab may be frozen or dropped before the timer runs.
    const shareIfHidden = () => document.visibilityState === 'hidden' && shareLetters()
    document.addEventListener('visibilitychange', shareIfHidden)
    window.addEventListener('pagehide', shareLetters)
    return () => {
      document.removeEventListener('visibilitychange', shareIfHidden)
      window.removeEventListener('pagehide', shareLetters)
      clearTimeout(shareTimer.current)
      shareLetters()
    }
  }, [shareLetters])
  // Sends the letters kept in this tab: at once, or with `wait` when no key follows.
  const share = (wait = false) => {
    clearTimeout(shareTimer.current)
    if (wait) shareTimer.current = setTimeout(shareLetters, SHARE_MS)
    else shareLetters()
  }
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
  const keyAt = (p, i) => cellKey(p.path[i].r, p.path[i].c)
  // A revealed letter is locked: typing and Backspace pass over its square.
  const locked = (p, i) => !!revealedCells[keyAt(p, i)]
  // The square for the nth letter typed from `from`: locked ones are skipped and the last open one repeats.
  // Undefined when no square from there on is open.
  const squaresFrom = (from) => {
    const { path } = activePlacement
    const open = [...path.keys()].filter((i) => i >= Math.min(from, path.length - 1) && !locked(activePlacement, i))
    return (n) => open[Math.min(n, open.length - 1)]
  }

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
    endRun(first > 0 ? { start: first, typed: [] } : null)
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
    endRun()
  }

  // The cursor goes to an answer cell, in the active word if it runs through it.
  const goToCell = (key) => {
    if (solved) return
    const entries = analysis.pathCells.get(key)
    const entry = entries.find((e) => e.placement.id === active?.pid) || entries[0]
    follow()
    moveAndFocus({ pid: entry.placement.id, i: entry.index })
    endRun()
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
        endRun()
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

  // The skip link's way into the grid: back to the selected word, else to the first clue.
  const enterGrid = () => {
    if (!activePlacement) return jumpWord(1)
    follow()
    focusInput()
  }

  // The nth square of the word was there before the typing began, or is locked.
  const kept = (n) => n < run.current.start || locked(activePlacement, n)

  // Whether `word` could still be the whole word typed again, with letters now sitting further along than
  // `realign` would put them. Those are not sent to the others meanwhile.
  const retyping = (word) =>
    !!run.current &&
    word.length < activePlacement.path.length &&
    word.some((_, n) => kept(n)) &&
    word.every((letter, n) => !kept(n) || letter === filled[keyAt(activePlacement, n)])

  // When what was typed since the word was picked is the whole word, filled and locked squares included, it
  // went in out of place: move it back. Returns whether it did.
  const realign = (word) => {
    if (!run.current) return false
    const { start } = run.current
    const { path } = activePlacement
    if (word.length !== path.length) return false
    if (!word.every((letter, i) => !kept(i) || letter === filled[keyAt(activePlacement, i)])) return false
    for (let i = start; i < path.length; i++) writeCell(keyAt(activePlacement, i), word[i], pencilMode)
    run.current = null
    return true
  }

  // A word with a revealed square may be typed whole however the cursor got to its start, so this is decided
  // when typing begins: the reveal may have come after the word was picked.
  const startLockedRun = () => {
    const { path } = activePlacement
    if (run.current || !path.some((_, i) => locked(activePlacement, i))) return
    if (path.every((_, i) => i >= active.i || locked(activePlacement, i))) run.current = { start: active.i, typed: [] }
  }

  const typeLetters = (letters) => {
    if (!activePlacement) return
    startLockedRun()
    const at = squaresFrom(active.i)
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
    // After a realign each letter has its own position in the word, and a locked one takes none of the others'.
    const inPlace = (word, from) =>
      new Map(
        word
          .map((letter, n) => [Math.min(from + n, path.length - 1), letter])
          .filter(([i]) => !locked(activePlacement, i))
      )
    if (typed && realign([...typed, ...letters])) {
      // The composed letters now sit further back; the squares that were filled before are never cleared.
      const start = typed.length
      composition.current = { start, letters, keep, aligned: true, squares: inPlace(letters, start) }
      share()
      follow()
      setActive({ pid: active.pid, i: path.length - 1 })
      return
    }
    const { start, aligned, squares: before } = composition.current
    const at = squaresFrom(start) // as typeLetters
    const open = at(0) === undefined ? [] : letters
    const after = aligned ? inPlace(letters, start) : new Map(open.map((letter, n) => [at(n), letter]))
    const local = retyping([...(typed ?? []), ...letters])
    for (const [i, letter] of after) {
      if (before.get(i) !== letter) writeCell(keyAt(activePlacement, i), letter, pencilMode, local)
    }
    for (const i of before.keys()) {
      if (!after.has(i) && i >= composition.current.keep) clear(keyAt(activePlacement, i))
    }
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
