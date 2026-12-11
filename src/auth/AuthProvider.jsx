import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { AuthContext } from './useAuth'

// Anonymous sessions don't count as signed in, as in the SQL policies. The app never creates one.
const toUser = (session) => (session?.user && !session.user.is_anonymous ? session.user : null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(toUser(data.session))
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(toUser(session))
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      signIn: () =>
        supabase.auth.signInWithOAuth({
          provider: 'google',
          // Back to the page sign-in started from. Path only, so an old ?error= or ?code= is not carried along.
          options: { redirectTo: window.location.origin + window.location.pathname },
        }),
      signOut: () => supabase.auth.signOut(),
    }),
    [user, loading]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
