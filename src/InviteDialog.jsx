import { useEffect, useId, useRef } from 'react'
import { useInvite } from './useInvite'

// Asks for the link to be shared, on a game opened to play with others. Nothing reaches WhatsApp until its link is
// tapped. The address carries the session id, the game's only secret: sharing it is the point.
export default function InviteDialog({ open, ...props }) {
  return open ? <Dialog {...props} /> : null
}

function Dialog({ t, title, onClose }) {
  const s = t.solver
  const dialogRef = useRef(null)
  const firstRef = useRef(null)
  const messageId = useId()
  const { copied, failedLink, copy } = useInvite()
  const url = window.location.href

  // As the "solved" dialog opens: modal where the browser has it, so focus is held inside.
  useEffect(() => {
    const dialog = dialogRef.current
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else {
      dialog.setAttribute('open', '')
    }
    firstRef.current?.focus()
    return () => {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="invite-title"
      className="sv-overlay"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onClose()
      }}
      // Where Escape or a phone's back gesture closes a modal without a key press.
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="sv-menu sv-card">
        <h2 id="invite-title" className="sv-invite-title">
          {s.inviteTitle}
        </h2>
        <a
          ref={firstRef}
          className="sv-btn sv-btn--primary"
          href={`https://wa.me/?text=${encodeURIComponent(`${s.inviteMessage(title)} ${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {s.whatsapp}
        </a>
        <button type="button" className="sv-btn" onClick={() => copy(url)}>
          {copied ? t.board.copied : t.board.copy}
        </button>
        <span id={messageId} aria-live="polite" className={failedLink ? 'sv-invite-msg' : 'lp-sr'}>
          {failedLink ? s.inviteCopyFailed : copied ? s.inviteCopied : ''}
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
        <button type="button" className="sv-btn" onClick={onClose}>
          {s.close}
        </button>
      </div>
    </dialog>
  )
}
