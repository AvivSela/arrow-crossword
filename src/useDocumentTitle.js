// @ts-check
// SiteShell provides the site name in the page language, so every caller sits inside it. A title stays until the
// next page sets its own, so every page sets one.
import { createContext, useContext, useEffect } from 'react'

export const SiteNameContext = createContext('')

/** @param {string | null | undefined} name */
export function useDocumentTitle(name) {
  const site = useContext(SiteNameContext)
  const page = name?.trim()
  useEffect(() => {
    document.title = page ? `${page} – ${site}` : site
  }, [page, site])
}

// For a page that renders its own SiteShell: the hook can only be called inside it.
/** @param {{ name: string | null | undefined }} props */
export function DocumentTitle({ name }) {
  useDocumentTitle(name)
  return null
}
