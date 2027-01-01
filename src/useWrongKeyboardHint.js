// @ts-check
import { useEffect, useRef, useState } from 'react'
import { normalizeLetter } from './boardRender'

// A Latin letter: what a keyboard that is not set to Hebrew types (digits are typed on any keyboard).
const FOREIGN_KEY = /[A-Za-z]/

// How long the wrong-keyboard hint stays up.
const HINT_MS = 6000

// The Hebrew letters in what was typed, and a hint when the keyboard is not set to Hebrew.
export function useWrongKeyboardHint() {
  const [wrongKeyboard, setWrongKeyboard] = useState(false)
  const hinted = useRef(false) // the hint comes once per visit, not on every key
  const hintTimer = useRef(/** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined))
  useEffect(() => () => clearTimeout(hintTimer.current), [])
  const lettersOf = (/** @type {string} */ v) => {
    if (!hinted.current && FOREIGN_KEY.test(v)) {
      hinted.current = true
      setWrongKeyboard(true)
      hintTimer.current = setTimeout(() => setWrongKeyboard(false), HINT_MS)
    }
    return /** @type {string[]} */ ([...v].map(normalizeLetter).filter(Boolean))
  }
  return { wrongKeyboard, lettersOf }
}
