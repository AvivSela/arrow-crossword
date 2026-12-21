import { Link } from 'react-router-dom'
import SiteShell from '../landing/SiteShell'
import PageMessage from '../landing/PageMessage'

// Unknown URLs. Unknown /author URLs use the author area's own NotFound (Message.jsx), in its language.
export default function NotFoundPage() {
  return (
    <SiteShell account>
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
