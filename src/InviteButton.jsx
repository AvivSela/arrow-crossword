import { useEffect, useId, useRef, useState } from 'react'
import { cx } from './cx'

// Native share sheet on touch devices (WhatsApp etc.); clipboard copy elsewhere, where the sheet gets in the way.
export default function InviteButton({ t, title }) {
  const [copied, setCopied] = useState(false)
  const [failedLink, setFailedLink] = useState('') // the link, shown to copy by hand when the clipboard refuses
  const messageId = useId()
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

  return (
    <>
      <button onClick={invite} className={cx('sv-btn sv-btn--primary', copied && 'sv-btn--copied')}>
        {copied ? t.solver.inviteCopied : t.solver.invite}
      </button>
      {/* One live region for both outcomes, mounted before either; only the failure needs to be seen. */}
      <span id={messageId} aria-live="polite" className={failedLink ? 'sv-invite-msg' : 'lp-sr'}>
        {failedLink ? t.solver.inviteCopyFailed : copied ? t.solver.inviteCopied : ''}
      </span>
      {failedLink && (
        <input
          readOnly
          value={failedLink}
          dir="ltr"
          aria-labelledby={messageId}
          onFocus={(e) => e.target.select()}
          className="sv-invite-link"
        />
      )}
    </>
  )
}
