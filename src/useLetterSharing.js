// @ts-check
import { useEffect, useRef } from 'react'

// How long after the last key letters that may be a retype of the word are sent anyway.
const SHARE_MS = 3000

/**
 * Sends the letters kept in this tab, and does not let them be lost when the page is left.
 * @param {() => void} shareLetters
 * @returns {(wait?: boolean) => void} sends them at once, or with `wait` when no key follows
 */
export function useLetterSharing(shareLetters) {
  const shareTimer = useRef(/** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined))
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
  return (wait = false) => {
    clearTimeout(shareTimer.current)
    if (wait) shareTimer.current = setTimeout(shareLetters, SHARE_MS)
    else shareLetters()
  }
}
