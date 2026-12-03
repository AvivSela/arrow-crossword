// Route /me: the visitor's personal page, in the site frame. Signed out (or anonymous) it only offers sign-in.
// It must not import author code or copy (src/pages/author/, Message.jsx): that would pull them in here.

import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import PageMessage from '../../landing/PageMessage'
import SiteShell from '../../landing/SiteShell'
import PublishedTab from './PublishedTab'
import '../../styles/me.css'

export default function MePage() {
  return <SiteShell account>{({ t }) => <Me t={t} />}</SiteShell>
}

function Me({ t }) {
  const { user, loading, signIn } = useAuth()

  if (loading) {
    return (
      <section className="lp-intro lp-section">
        <p role="status">{t.me.loading}</p>
      </section>
    )
  }
  if (!user) {
    return (
      <PageMessage title={t.me.prompt}>
        <button type="button" className="lp-cta" onClick={signIn}>
          {t.account.signIn}
        </button>
        <Link to="/play" className="lp-cta lp-cta--ghost">
          {t.board.back}
        </Link>
      </PageMessage>
    )
  }
  return (
    <section className="lp-intro lp-section">
      <h1 className="lp-title lp-title--block">{t.me.title}</h1>
      <PublishedTab key={user.id} t={t} userId={user.id} />
    </section>
  )
}
