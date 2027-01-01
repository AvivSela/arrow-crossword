// @ts-check
// The heart: likes or unlikes one board. It renders its own sign-in prompt and failure message after the button,
// as siblings for the parent to lay out. t is the site copy, likes is what useLikes() returns.

import { useRef } from 'react'

/** @import { SiteCopy } from '../types.js' */
/** @import { Likes } from '../useLikes.js' */

/** @param {{ t: SiteCopy, likes: Likes, boardId: string, title: string }} props */
export default function LikeButton({ t, likes, boardId, title }) {
  const button = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const liked = likes.isLiked(boardId)
  const error = likes.errorFor(boardId)
  const prompting = likes.promptFor(boardId)

  function dismiss() {
    // The pressed button goes away with the prompt, so focus returns to the heart.
    ;/** @type {HTMLButtonElement} */ (button.current).focus()
    likes.closePrompt()
  }

  return (
    <>
      <button
        type="button"
        ref={button}
        className="lp-like"
        aria-pressed={liked}
        aria-label={t.likes.label(title)}
        disabled={!likes.ready}
        onClick={() => likes.toggle(boardId)}
      >
        {/* Filled or hollow, so the state does not rest on colour alone. */}
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill={liked ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M12 20.5 4.2 12.7a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1Z" />
        </svg>
      </button>
      {/* Always there, so that screen readers announce the prompt when it arrives. */}
      <div role="status" className={prompting ? 'lp-like__note lp-like__prompt' : 'lp-sr'}>
        {prompting && (
          <>
            <span>{t.likes.prompt}</span>
            <button type="button" className="lp-cta lp-cta--sm" onClick={likes.signIn}>
              {t.account.signIn}
            </button>
            <button type="button" className="lp-link-btn" onClick={dismiss}>
              {t.likes.close}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="lp-like__note">
          {t.likes[error]}
        </p>
      )}
    </>
  )
}
