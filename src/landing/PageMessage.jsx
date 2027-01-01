// @ts-check
import { useDocumentTitle } from '../useDocumentTitle'

// A whole-page state (load error, not found) inside the site frame. children are the ways out. The page is named
// by the heading, or by `name` where the heading is a sentence about the page.
/** @param {{ title: string, name?: string | null, children: import('react').ReactNode }} props */
export default function PageMessage({ title, name = title, children }) {
  useDocumentTitle(name)
  return (
    <section className="lp-intro lp-section">
      <h1 className="lp-h2">{title}</h1>
      <div className="lp-actions">{children}</div>
    </section>
  )
}
