// @ts-check
import { useEffect, useState } from 'react'

/** @typedef {import('react').RefObject<HTMLInputElement | null>} InputRef */

/** @typedef {{ focused: boolean, coarse: boolean, height: number, scale: number }} TypingView */

/** @typedef {false | 'typing' | 'tight'} TypingLayout */

// Below this visible height (CSS px) a touch screen with the answer field focused has its keyboard open, or
// is too short for the full clue bar anyway (a phone in landscape).
const SHORT = 560

// Below this, a phone held sideways with its keyboard open: not even the one-row bar leaves room for a square.
const TIGHT = 240

// `scale` cancels page zoom, which shrinks the visual viewport too. No stored baseline height, so a phone turned
// with the keyboard open still reads as typing.
/** @param {TypingView} view */
export function isTyping({ focused, coarse, height, scale }) {
  return focused && coarse && height * scale < SHORT
}

// false, 'typing', or 'tight' when every pixel counts.
/** @param {TypingView} view @returns {TypingLayout} */
export function typingLayout(view) {
  if (!isTyping(view)) return false
  return view.height * view.scale < TIGHT ? 'tight' : 'typing'
}

// Truthy while the player types on a phone, when the page makes room for the grid.
/** @param {InputRef} inputRef @param {boolean} solved */
export function useTypingLayout(inputRef, solved) {
  const [typing, setTyping] = useState(/** @type {TypingLayout} */ (false))

  useEffect(() => {
    const vv = window.visualViewport
    if (solved || !vv) return
    let frame = 0
    const measure = () => {
      frame = 0
      const input = inputRef.current
      setTyping(
        typingLayout({
          focused: !!input && document.activeElement === input,
          coarse: window.matchMedia('(pointer: coarse)').matches,
          height: vv.height,
          scale: vv.scale,
        })
      )
    }
    // A frame later: moving to another square blurs the input and focuses it again, which must not flicker.
    const schedule = () => {
      frame ||= requestAnimationFrame(measure)
    }
    schedule()
    document.addEventListener('focusin', schedule)
    document.addEventListener('focusout', schedule)
    vv.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('focusin', schedule)
      document.removeEventListener('focusout', schedule)
      vv.removeEventListener('resize', schedule)
    }
  }, [inputRef, solved])

  return !solved && typing
}
