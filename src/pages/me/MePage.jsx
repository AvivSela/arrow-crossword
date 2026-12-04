// Route /me: the visitor's personal page, in the site frame. Signed out (or anonymous) it only offers sign-in.
// It must not import author code or copy (src/pages/author/, Message.jsx): that would pull them in here.

import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import PageLoading from '../../landing/PageLoading'
import PageMessage from '../../landing/PageMessage'
import SiteShell from '../../landing/SiteShell'
import LikedTab from './LikedTab'
import PublishedTab from './PublishedTab'
import Tabs from './Tabs'
import '../../styles/me.css'

export default function MePage() {
  return <SiteShell account>{({ t }) => <Me t={t} />}</SiteShell>
}

function Me({ t }) {
  const { user, loading, signIn } = useAuth()

  if (loading) return <PageLoading text={t.me.loading} />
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
      <Tabs
        label={t.me.tabs.label}
        dir={t.dir}
        tabs={[
          { id: 'liked', name: t.me.tabs.liked, render: () => <LikedTab key={user.id} t={t} /> },
          {
            id: 'published',
            name: t.me.published.title,
            render: () => <PublishedTab key={user.id} t={t} userId={user.id} />,
          },
        ]}
      />
    </section>
  )
}
