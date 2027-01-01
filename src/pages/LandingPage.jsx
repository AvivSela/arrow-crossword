// @ts-check
import SiteShell from '../landing/SiteShell'
import Hero from '../landing/Hero'
import Extras from '../landing/Extras'
import Faq from '../landing/Faq'
import { DocumentTitle } from '../useDocumentTitle'

// Marketing page (docs/guides/launch.md). Hebrew by default with an English toggle.
export default function LandingPage() {
  return (
    <SiteShell home account>
      {({ lang, t }) => (
        <>
          <DocumentTitle name={t.hero.pageTitle} />
          <Hero t={t} lang={lang} />
          <Extras t={t} />
          <Faq t={t} />
        </>
      )}
    </SiteShell>
  )
}
