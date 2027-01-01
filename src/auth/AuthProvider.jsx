// @ts-check
import { useEffect, useMemo, useState } from 'react'
import { allowDrafts, clearDrafts } from '../localDrafts'
import { supabase } from '../supabaseClient'
import { AuthContext } from './useAuth'

/** @import { ReactNode } from 'react' */
/** @import { Session, User } from '@supabase/supabase-js' */
/** @import { AuthValue } from './useAuth.js' */

// Anonymous sessions don't count as signed in, as in the SQL policies. The app never creates one.
const toUser = (/** @type {Session | null} */ session) =>
  session?.user && !session.user.is_anonymous ? session.user : null

// Google sends a sign-in that did not happen (cancelled, or sign-up off) back with the reason in the address.
const ERROR_KEYS = ['error', 'error_code', 'error_description']
const hasError = (/** @type {string} */ params) => new URLSearchParams(params).has('error')
const failedSignInPath = () => {
  const { pathname, search, hash } = window.location
  return hasError(search) || hasError(hash.slice(1)) ? pathname : null
}

// So that a reload or a shared link does not report it again.
function removeSignInError() {
  const url = new URL(window.location.href)
  ERROR_KEYS.forEach((key) => url.searchParams.delete(key))
  if (hasError(url.hash.slice(1))) url.hash = ''
  window.history.replaceState(window.history.state, '', url)
}

/** @param {{ children: ReactNode }} props */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(/** @type {User | null} */ (null))
  const [loading, setLoading] = useState(true)
  // Read once, before the address is cleaned. Only that page reports it.
  const [signInFailedAt] = useState(failedSignInPath)
  useEffect(() => {
    if (signInFailedAt !== null) removeSignInError()
  }, [signInFailedAt])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(toUser(data.session))
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Whatever ended the session (button, revoked, other tab): the next person must not read the drafts.
      if (event === 'SIGNED_OUT') clearDrafts()
      else if (session) allowDrafts()
      setUser(toUser(session))
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  /** @type {AuthValue} */
  const value = useMemo(
    () => ({
      user,
      loading,
      signInFailedAt,
      signIn: () =>
        supabase.auth.signInWithOAuth({
          provider: 'google',
          // Back to the page sign-in started from. Path only, so an old ?error= or ?code= is not carried along.
          options: { redirectTo: window.location.origin + window.location.pathname },
        }),
      signOut: () => supabase.auth.signOut(),
    }),
    [user, loading, signInFailedAt]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
