// @ts-check
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

/** @import { To, NavigateOptions } from 'react-router-dom' */

// navigate(), doing nothing once the caller is gone: a write that resolves after the user left must not pull them away
// from where they went. Returns whether it navigated.
export function useNavigateWhileMounted() {
  const navigate = useNavigate()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return /** @type {(to: To, options?: NavigateOptions) => boolean} */ (to, options) => {
    if (!mounted.current) return false
    navigate(to, options)
    return true
  }
}
