// @ts-check
import { useCallback, useSyncExternalStore } from 'react'

/** @param {string} query */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (/** @type {() => void} */ onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query]
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** @typedef {ReturnType<typeof useMediaQuery>} MediaQueryMatch */
