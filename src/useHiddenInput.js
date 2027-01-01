// @ts-check
// The one hidden input that receives all typing: its events, and the props it is rendered with.

// Zero-width sentinel the input always holds, so a soft-keyboard Backspace shows up as a change to '' (Android
// reports it as keydown 229 and fires nothing on an empty field).
const SENTINEL = '​'

// Screen direction -> logical (dr, dc). The grid is RTL, so screen-right is c - 1.
/** @type {Record<string, number[]>} */
const ARROW_KEYS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, 1],
  ArrowRight: [0, -1],
}

/** @typedef {import('react').ChangeEvent<HTMLInputElement>} InputChange */

/**
 * @param {{
 *   solved: boolean,
 *   activeCell: import('./types.js').Pos | null | undefined,
 *   inputRef: import('react').RefObject<HTMLInputElement | null>,
 *   exitRef: import('react').RefObject<HTMLElement | null>,
 *   typing: ReturnType<typeof import('./useWordTyping.js').useWordTyping>,
 *   lettersOf: (value: string) => string[],
 *   jumpWord: (delta: number) => void,
 *   moveBySteps: (step: number[]) => void,
 * }} deps
 */
export function useHiddenInput({ solved, activeCell, inputRef, exitRef, typing, lettersOf, jumpWord, moveBySteps }) {
  const handleCompositionStart = () => typing.dropComposition()

  const handleCompositionEnd = (/** @type {{ target: EventTarget }} */ e) => {
    typing.commitComposition()
    const input = /** @type {HTMLInputElement} */ (e.target)
    input.value = SENTINEL
  }

  // The input is uncontrolled: rewriting its value during a composition would end it.
  const handleInput = (/** @type {InputChange} */ e) => {
    if (solved) return
    const input = e.target
    const v = input.value
    const { isComposing, inputType } = /** @type {InputEvent} */ (e.nativeEvent)
    // WebKit takes the composed text out before it puts the committed one in: nothing to clear on the board.
    if (inputType === 'deleteCompositionText') return
    // It may also send the committed text as a plain input before compositionend: compare, don't type it again.
    if (isComposing || typing.isComposing()) {
      typing.composeLetters(lettersOf(v))
      if (!isComposing) handleCompositionEnd(e)
      return
    }
    input.value = SENTINEL
    if (v === '') return typing.backspace() // sentinel deleted (soft keyboard)
    if (v !== SENTINEL) typing.typeLetters(lettersOf(v))
  }

  const handleKeyDown = (/** @type {import('react').KeyboardEvent<HTMLInputElement>} */ e) => {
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
      typing.backspace()
    } else if (e.key === 'Delete') {
      e.preventDefault()
      typing.erase()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      jumpWord(e.shiftKey ? -1 : 1)
    } else if (ARROW_KEYS[e.key]) {
      e.preventDefault()
      moveBySteps(ARROW_KEYS[e.key])
    }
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
    enterKeyHint: /** @type {const} */ ('next'),
    className: 'sv-input',
    style: {
      opacity: 0,
      border: 0,
      padding: 0,
      margin: 0,
      background: 'transparent',
      fontSize: 16,
      caretColor: 'transparent',
      pointerEvents: /** @type {const} */ ('none'),
      right: activeCell ? `calc(${activeCell.c} * (var(--cell) + 1px))` : 0,
      top: activeCell ? `calc(${activeCell.r} * (var(--cell) + 1px))` : 0,
    },
  }

  return inputProps
}
