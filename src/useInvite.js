import { useEffect, useRef, useState } from 'react'

// Copying the game's link, and what to do when the clipboard refuses. `copied` holds for 3 seconds;
// `failedLink` is the link to show for copying by hand, until a copy succeeds.
export function useInvite() {
  const [copied, setCopied] = useState(false)
  const [failedLink, setFailedLink] = useState('')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url)
      setFailedLink('')
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 3000)
    } catch {
      clearTimeout(timer.current)
      setCopied(false)
      setFailedLink(url)
    }
  }

  return { copied, failedLink, copy }
}
