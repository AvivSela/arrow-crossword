import { useEffect, useState } from 'react'

// Below this visible height (CSS px) a touch screen with the answer field focused has its keyboard open, or
// is too short for the full clue bar anyway (a phone in landscape).
const SHORT = 560

// `scale` cancels page zoom, which shrinks the visual viewport too. No stored baseline height, so a phone turned
// with the keyboard open still reads as typing.
export function isTyping({ focused, coarse, height, scale }) {
  return focused && coarse && height * scale < SHORT
}

// True while the player types on a phone, when the page makes room for the grid.
export function useTypingLayout(inputRef, solved) {
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    const vv = window.visualViewport
    if (solved || !vv) return
    let frame = 0
    const measure = () => {
      frame = 0
      const input = inputRef.current
      setTyping(
        isTyping({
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

  return typing && !solved
}
