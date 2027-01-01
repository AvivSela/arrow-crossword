// @ts-check
import { useRef } from 'react'
import { keyAt } from './cursorMoves'
import {
  composedChanges,
  inPlaceSquares,
  isLocked,
  realignment,
  retyping as isRetyping,
  squaresFrom,
  startsLockedRun,
} from './wordEntry'

/** @typedef {import('./types.js').Placement} Placement */
/** @typedef {import('./cursorMoves.js').Cursor} Cursor */

/**
 * What typing into the word under the cursor does. Writes go through `writeCell`, and `share` says when they may
 * leave this tab. `filled` is the render's snapshot on purpose (wordEntry.js).
 * @param {{
 *   filled: Record<string, string>,
 *   pencil: Record<string, string>,
 *   revealedCells: Record<string, unknown>,
 *   pencilMode?: boolean,
 *   writeCell: (key: string, letter: string, pencil?: boolean, local?: boolean) => void,
 * }} session
 * @param {{
 *   active: Cursor | null,
 *   activePlacement: Placement | null | undefined,
 *   setActive: (next: Cursor) => void,
 *   share: (wait?: boolean) => void,
 *   follow: () => void,
 * }} cursor
 */
export function useWordTyping(session, cursor) {
  const { filled, pencil, revealedCells, pencilMode, writeCell } = session
  const { activePlacement, setActive, share, follow } = cursor
  const active = /** @type {Cursor} */ (cursor.active) // read only where there is an active placement
  // The word a keyboard is still composing: where it started and the letters already on the board.
  const composition = useRef(
    /** @type {{ start: number, letters: string[], keep: number, aligned?: boolean, squares: Map<number, string> } | null} */ (
      null
    )
  )
  // Kept while a word is typed from past its filled first squares, or around revealed ones: players often retype
  // those too.
  const run = useRef(/** @type {import('./wordEntry.js').Run | null} */ (null))
  // The cursor leaves the word being typed, or a letter is deleted: what is on the board stays there.
  const endRun = (/** @type {import('./wordEntry.js').Run | null} */ next = null) => {
    share()
    run.current = next
  }
  // A revealed letter is locked: typing and Backspace pass over its square.
  const locked = (/** @type {Placement} */ p, /** @type {number} */ i) => isLocked(p, i, revealedCells)

  const retyping = (/** @type {string[] | undefined} */ word) =>
    isRetyping(run.current, word, /** @type {Placement} */ (activePlacement), filled, revealedCells)

  // Moves a whole word that went in out of place back where it belongs. Returns whether it did.
  const realign = (/** @type {string[]} */ word) => {
    const writes = realignment(
      /** @type {import('./wordEntry.js').Run} */ (run.current),
      word,
      /** @type {Placement} */ (activePlacement),
      filled,
      revealedCells
    )
    if (!writes) return false
    for (const [key, letter] of writes) writeCell(key, letter, pencilMode)
    run.current = null
    return true
  }

  // Decided when typing begins: the reveal may have come after the word was picked.
  const startLockedRun = () => {
    if (run.current || !startsLockedRun(/** @type {Placement} */ (activePlacement), active.i, revealedCells)) return
    run.current = { start: active.i, typed: [] }
  }

  const typeLetters = (/** @type {string[]} */ letters) => {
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

  const clear = (/** @type {string} */ key) => writeCell(key, '', !filled[key])

  // A composed word that `realign` moved into place: the composition goes on from where its letters now sit.
  const composeRealigned = (
    /** @type {string[]} */ letters,
    /** @type {number} */ start,
    /** @type {number} */ keep
  ) => {
    const p = /** @type {Placement} */ (activePlacement)
    // The composed letters now sit further back; the squares that were filled before are never cleared.
    composition.current = {
      start,
      letters,
      keep,
      aligned: true,
      squares: inPlaceSquares(p, letters, start, revealedCells),
    }
    share()
    follow()
    setActive({ pid: active.pid, i: p.path.length - 1 })
  }

  const writeComposed = (
    /** @type {[number | undefined, string][]} */ writes,
    /** @type {(number | undefined)[]} */ clears,
    /** @type {boolean} */ local
  ) => {
    const p = /** @type {Placement} */ (activePlacement)
    for (const [i, letter] of writes) writeCell(keyAt(p, /** @type {number} */ (i)), letter, pencilMode, local)
    for (const i of clears) clear(keyAt(p, /** @type {number} */ (i)))
  }

  // Composed letters go on the board as they are typed, so none depend on the keyboard committing them.
  // Only the squares that differ from the last update are written.
  const composeLetters = (/** @type {string[]} */ letters) => {
    // Noted even with no word selected, so that picking one ends this composition.
    composition.current ??= { start: /** @type {number} */ (active?.i), letters: [], keep: 0, squares: new Map() }
    if (!activePlacement) return
    const { path } = activePlacement
    if (!composition.current.letters.length) startLockedRun()
    const typed = run.current?.typed
    const keep = run.current?.start
    if (typed && realign([...typed, ...letters])) {
      composeRealigned(letters, typed.length, /** @type {number} */ (keep))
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
    writeComposed(writes, clears, local)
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
    // findLastIndex is ES2023 and jsconfig.json targets ES2022: the cast adds its type only.
    const path =
      /** @type {Placement['path'] & { findLastIndex: (test: (_: unknown, i: number) => boolean) => number }} */ (
        activePlacement.path
      )
    const back = path.findLastIndex((_, i) => i < active.i && !locked(activePlacement, i))
    if (back >= 0) {
      clear(keyAt(activePlacement, back))
      follow()
      setActive({ pid: active.pid, i: back })
    }
  }

  const isComposing = () => !!composition.current

  // A new composition, or none: whatever the keyboard held is forgotten.
  const dropComposition = () => {
    composition.current = null
  }

  // The keyboard committed: its letters are now part of what was typed.
  const commitComposition = () => {
    if (composition.current) run.current?.typed.push(...composition.current.letters)
    composition.current = null
  }

  return { typeLetters, composeLetters, erase, backspace, endRun, isComposing, dropComposition, commitComposition }
}
