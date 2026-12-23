// The page's title: "<page> – <site>", or the site alone while the page has no name yet. SiteShell provides the
// site name in the page language, so every caller sits inside it. A page's title stays until the next one sets
// its own, so every page sets one.
import { createContext, useContext, useEffect } from 'react'

export const SiteNameContext = createContext('')

export function useDocumentTitle(name) {
  const site = useContext(SiteNameContext)
  const page = name?.trim()
  useEffect(() => {
    document.title = page ? `${page} – ${site}` : site
  }, [page, site])
}

// For a page that renders its own SiteShell: the hook can only be called inside it.
export function DocumentTitle({ name }) {
  useDocumentTitle(name)
  return null
}
