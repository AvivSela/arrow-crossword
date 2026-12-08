import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

// navigate(), doing nothing once the caller is gone: a write that resolves after the user left must not pull them away
// from where they went.
export function useNavigateWhileMounted() {
  const navigate = useNavigate()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return (to, options) => {
    if (mounted.current) navigate(to, options)
  }
}
