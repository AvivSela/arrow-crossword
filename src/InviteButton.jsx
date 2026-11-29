import { useState } from 'react'
import { cx } from './cx'

// Native share sheet on phones (WhatsApp etc.); clipboard copy elsewhere.
export default function InviteButton({ t, title }) {
  const [copied, setCopied] = useState(false)

  const invite = async () => {
    const url = window.location.href
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
        return
      } catch (err) {
        if (err.name === 'AbortError') return // user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(t.board.copyPrompt, url)
    }
  }

  return (
    <button onClick={invite} className={cx('sv-btn sv-btn--primary', copied && 'sv-btn--copied')}>
      {copied ? t.solver.inviteCopied : t.solver.invite}
    </button>
  )
}
