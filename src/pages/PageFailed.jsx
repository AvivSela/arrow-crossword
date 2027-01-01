// @ts-check
// A whole page whose code did not load, in the site frame. Retry reloads.

import PageMessage from '../landing/PageMessage'
import SiteShell from '../landing/SiteShell'

export default function PageFailed() {
  return (
    <SiteShell>
      {({ t }) => (
        <PageMessage title={t.pageFailed}>
          <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
            {t.board.retry}
          </button>
        </PageMessage>
      )}
    </SiteShell>
  )
}
