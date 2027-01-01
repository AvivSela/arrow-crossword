// @ts-check
import { createContext, useContext } from 'react'

/** @import { AuthError, OAuthResponse, User } from '@supabase/supabase-js' */

/**
 * @typedef {{
 *   user: User | null,
 *   loading: boolean,
 *   signInFailedAt: string | null,
 *   signIn: () => Promise<OAuthResponse>,
 *   signOut: () => Promise<{ error: AuthError | null }>,
 * }} AuthValue
 */

export const AuthContext = createContext(/** @type {AuthValue | null} */ (null))

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
