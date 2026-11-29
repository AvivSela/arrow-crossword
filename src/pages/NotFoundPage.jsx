import { Link } from 'react-router-dom'
import SiteShell from '../landing/SiteShell'
import PageMessage from '../landing/PageMessage'

// Unknown URLs. The author area keeps its own plain NotFound (Message.jsx).
export default function NotFoundPage() {
  return (
    <SiteShell>
      {({ t }) => (
        <PageMessage title={t.notFound}>
          <Link to="/play" className="lp-cta">
            {t.board.back}
          </Link>
        </PageMessage>
      )}
    </SiteShell>
  )
}
