// @ts-check
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { hasUnsavedDrafts } from '../localDrafts'
import { watchWrite } from '../supabaseErrors'

/** @import { SiteCopy } from '../types.js' */

// Optional sign-in in the header (ADR 0009). It never shows the user's name, email or photo.
/** @param {{ t: SiteCopy }} props */
export default function AccountControl({ t }) {
  const { user, loading, signInFailedAt, signIn, signOut } = useAuth()
  const { pathname } = useLocation()
  const signInButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  // Set only by pressing "Sign out" here: a session that ends elsewhere must not move focus.
  const signingOut = useRef(false)

  const [failed, setFailed] = useState(false)
  // Drafts with unsaved edits are deleted on sign-out: ask first.
  const [confirming, setConfirming] = useState(false)
  // A message about a failed sign-out is over once the session has ended.
  if (failed && !user) setFailed(false)
  if (confirming && !user) setConfirming(false)

  useEffect(() => {
    if (!signingOut.current) return
    // Sign-out failed and the session is still here: nothing is going to replace the button.
    if (user) {
      if (failed) signingOut.current = false
      return
    }
    signingOut.current = false
    // The pressed button is gone. Unless focus has moved on since, give it to the button that replaced it.
    if (document.activeElement === document.body) signInButton.current?.focus()
  }, [user, failed])

  function leave() {
    setConfirming(false)
    signingOut.current = true
    setFailed(false)
    // supabase-js returns an error and keeps the session if it cannot refresh an expired token first.
    watchWrite('signOut', signOut(), () => setFailed(true))
  }

  // The empty box keeps the control's place while the session loads, so nothing shifts.
  if (loading) return <div className="lp-account" />
  return (
    <div className="lp-account" role="group" aria-label={t.account.label}>
      {user ? (
        <>
          <Link to="/me" className="lp-account__link">
            {t.account.mine}
          </Link>
          <span className="lp-account__out">
            {confirming ? (
              <>
                <span role="alert">{t.account.draftWarning}</span>
                <button type="button" className="lp-account__btn" onClick={leave}>
                  {t.account.signOutAnyway}
                </button>
                <button
                  type="button"
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- opens on a user click; focus the safe choice
                  autoFocus
                  className="lp-account__btn"
                  onClick={() => setConfirming(false)}
                >
                  {t.account.cancel}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="lp-account__btn"
                onClick={() => (hasUnsavedDrafts() ? setConfirming(true) : leave())}
              >
                {t.account.signOut}
              </button>
            )}
            {failed && (
              <span role="alert" className="lp-account__error">
                {t.account.signOutFailed}
              </span>
            )}
          </span>
        </>
      ) : (
        <span className="lp-account__out">
          <button type="button" ref={signInButton} className="lp-account__btn" onClick={signIn}>
            {t.account.signIn}
          </button>
          {signInFailedAt === pathname && (
            <span role="alert" className="lp-account__error">
              {t.account.signInFailed}
            </span>
          )}
        </span>
      )}
    </div>
  )
}
