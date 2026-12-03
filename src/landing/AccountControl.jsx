import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'

// Optional sign-in in the header (ADR 0009). It never shows the user's name, email or photo.
export default function AccountControl({ t }) {
  const { user, loading, signIn, signOut } = useAuth()
  const signInButton = useRef(null)
  // Set only by pressing "Sign out" here: a session that ends elsewhere must not move focus.
  const signingOut = useRef(false)

  useEffect(() => {
    if (user || !signingOut.current) return
    signingOut.current = false
    // The pressed button is gone. Unless focus has moved on since, give it to the button that replaced it.
    if (document.activeElement === document.body) signInButton.current?.focus()
  }, [user])

  function leave() {
    signingOut.current = true
    signOut()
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
          <button type="button" className="lp-account__btn" onClick={leave}>
            {t.account.signOut}
          </button>
        </>
      ) : (
        <button type="button" ref={signInButton} className="lp-account__btn" onClick={signIn}>
          {t.account.signIn}
        </button>
      )}
    </div>
  )
}
