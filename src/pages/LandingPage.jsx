import SiteShell from '../landing/SiteShell'
import Hero from '../landing/Hero'
import Gameplay from '../landing/Gameplay'
import Explainer from '../landing/Explainer'
import Features from '../landing/Features'
import HowToPlay from '../landing/HowToPlay'
import BoardPicker from '../landing/BoardPicker'
import Faq from '../landing/Faq'
import FinalCta from '../landing/FinalCta'
import { DocumentTitle } from '../useDocumentTitle'

// Marketing page (docs/guides/launch.md). Hebrew by default with an English toggle.
export default function LandingPage() {
  return (
    <SiteShell home account>
      {({ t }) => (
        <>
          <DocumentTitle name={t.hero.eyebrow} />
          <Hero t={t} />
          <Gameplay t={t} />
          <Explainer t={t} />
          <Features t={t} />
          <HowToPlay t={t} />
          <BoardPicker t={t} />
          <Faq t={t} />
          <FinalCta t={t} />
        </>
      )}
    </SiteShell>
  )
}
