import { useEffect, useRef, useState } from 'react'
import { cx } from './cx'

// Native share sheet on touch devices (WhatsApp etc.); clipboard copy elsewhere, where the sheet gets in the way.
export default function InviteButton({ t, title }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const invite = async () => {
    const url = window.location.href
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title, text: t.solver.inviteMessage(title), url })
        return
      } catch (err) {
        if (err.name === 'AbortError') return // user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 3000)
    } catch {
      window.prompt(t.board.copyPrompt, url)
    }
  }

  return (
    <>
      <button onClick={invite} className={cx('sv-btn sv-btn--primary', copied && 'sv-btn--copied')}>
        {copied ? t.solver.inviteCopied : t.solver.invite}
      </button>
      <span aria-live="polite" className="lp-sr">
        {copied ? t.solver.inviteCopied : ''}
      </span>
    </>
  )
}
