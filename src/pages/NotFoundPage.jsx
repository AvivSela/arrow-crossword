import { Link } from 'react-router-dom'
import SiteShell from '../landing/SiteShell'
import PageMessage from '../landing/PageMessage'

// Unknown URLs. Unknown /author URLs use the author area's own NotFound (Message.jsx), in its language.
// `account` only where the page sits inside AuthProvider: the game (SessionPage) renders this outside it.
export default function NotFoundPage({ account = false }) {
  return (
    <SiteShell account={account}>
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
