// @ts-check
import SiteShell from '../landing/SiteShell'
import BoardList from '../landing/BoardList'
import { DocumentTitle } from '../useDocumentTitle'

// The board list (/play), in the same frame and style as the marketing page.
export default function HomePage() {
  return (
    <SiteShell account>
      {({ t }) => (
        <section className="lp-intro lp-section" aria-labelledby="play-title">
          <DocumentTitle name={t.picker.title} />
          <p className="lp-eyebrow">{t.hero.eyebrow}</p>
          <h1 id="play-title" className="lp-title lp-title--block">
            {t.picker.title}
          </h1>
          <BoardList t={t} />
        </section>
      )}
    </SiteShell>
  )
}
