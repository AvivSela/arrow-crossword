// @ts-check
import { useId } from 'react'
import { cx } from './cx'
import { useInvite } from './useInvite'

/** @import { SiteCopy } from './types.js' */

// Native share sheet on touch devices (WhatsApp etc.); clipboard copy elsewhere, where the sheet gets in the way.
/** @param {{ ref?: import('react').Ref<HTMLButtonElement>, t: SiteCopy, title: string }} props */
export default function InviteButton({ ref, t, title }) {
  const { copied, failedLink, copy } = useInvite()
  const messageId = useId()

  const invite = async () => {
    const url = window.location.href
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title, text: t.solver.inviteMessage(title), url })
        return
      } catch (err) {
        if (/** @type {Error} */ (err).name === 'AbortError') return // user closed the sheet
      }
    }
    await copy(url)
  }

  return (
    <>
      <button ref={ref} onClick={invite} className={cx('sv-btn sv-btn--primary', copied && 'sv-btn--copied')}>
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
