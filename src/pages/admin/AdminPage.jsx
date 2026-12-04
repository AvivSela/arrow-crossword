// Route /admin: catalog moderation (docs/specs/admin-design.md), in the site frame. The database refuses
// non-moderators; here they only get a not-found page.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listAdminBoards, newestFirst, NOT_MODERATOR, queueOf } from '../../admin'
import { useAuth } from '../../auth/useAuth'
import en from '../../copy/admin.en'
import he from '../../copy/admin.he'
import PageLoading from '../../landing/PageLoading'
import PageMessage from '../../landing/PageMessage'
import SiteShell from '../../landing/SiteShell'
import Tabs from '../me/Tabs'
import BoardRow from './BoardRow'
import '../../styles/me.css'
import '../../styles/author.css'
import '../../styles/admin.css'

const COPY = { he, en }

export default function AdminPage() {
  return (
    <SiteShell cta={false} account>
      {({ lang, t }) => <Admin a={COPY[lang]} t={t} />}
    </SiteShell>
  )
}

function Admin({ a, t }) {
  const { user, loading, signIn } = useAuth()

  if (loading) return <PageLoading text={a.loading} />
  if (!user) {
    return (
      <PageMessage title={a.signInPrompt}>
        <button type="button" className="lp-cta" onClick={signIn}>
          {t.account.signIn}
        </button>
      </PageMessage>
    )
  }
  return <Moderation key={user.id} a={a} dir={t.dir} />
}

const failure = (error) => {
  if (error.code === NOT_MODERATOR) return { phase: 'denied' }
  console.error('admin_boards failed', error)
  return { phase: 'error' }
}

const fetchBoards = () =>
  listAdminBoards().then(({ data, error }) => (error ? failure(error) : { phase: 'ready', boards: data }), failure)

function Moderation({ a, dir }) {
  const [state, setState] = useState({ phase: 'loading' }) // loading | denied | error | ready

  useEffect(() => {
    let active = true
    fetchBoards().then((next) => active && setState(next))
    return () => {
      active = false
    }
  }, [])

  // The rows stay on screen while the list is fetched again.
  const refresh = useCallback(async () => setState(await fetchBoards()), [])

  if (state.phase === 'loading') return <PageLoading text={a.loading} />
  if (state.phase === 'denied') {
    return (
      <PageMessage title={a.notFound}>
        <Link to="/play" className="lp-cta">
          {a.backToPuzzles}
        </Link>
      </PageMessage>
    )
  }
  if (state.phase === 'error') {
    return (
      <PageMessage title={a.loadError}>
        <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
          {a.retry}
        </button>
      </PageMessage>
    )
  }

  const queue = queueOf(state.boards)
  const list = (boards, empty) =>
    boards.length === 0 ? (
      <p>{empty}</p>
    ) : (
      <ul className="lp-list">
        {boards.map((b) => (
          <BoardRow key={b.id} a={a} board={b} onChanged={refresh} />
        ))}
      </ul>
    )

  return (
    <section className="lp-intro lp-section">
      <h1 className="lp-title lp-title--block">{a.title}</h1>
      <Tabs
        label={a.tabs.label}
        dir={dir}
        tabs={[
          { id: 'queue', name: a.tabs.queue(queue.length), render: () => list(queue, a.emptyQueue) },
          { id: 'all', name: a.tabs.all, render: () => list(newestFirst(state.boards), a.emptyAll) },
        ]}
      />
    </section>
  )
}
