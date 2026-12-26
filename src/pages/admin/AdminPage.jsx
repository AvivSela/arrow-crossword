// Route /admin: catalog moderation (docs/architecture.md), in the site frame. The database refuses
// non-moderators; here they only get a not-found page.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { listAdminBoards, newestFirst, NOT_MODERATOR, queueOf } from '../../admin'
import { useAuth } from '../../auth/useAuth'
import en from '../../copy/admin.en'
import he from '../../copy/admin.he'
import PageLoading from '../../landing/PageLoading'
import PageMessage from '../../landing/PageMessage'
import SiteShell from '../../landing/SiteShell'
import { DocumentTitle } from '../../useDocumentTitle'
import Tabs from '../me/Tabs'
import BoardRow from './BoardRow'
import PicturesTab from './PicturesTab'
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

function AdminLoading({ a }) {
  return (
    <>
      <DocumentTitle name={a.title} />
      <PageLoading text={a.loading} />
    </>
  )
}

function Admin({ a, t }) {
  const { user, loading, signIn } = useAuth()

  if (loading) return <AdminLoading a={a} />
  if (!user) {
    return (
      <PageMessage title={a.signInPrompt} name={a.title}>
        <button type="button" className="lp-cta" onClick={signIn}>
          {t.account.signIn}
        </button>
        <Link to="/play" className="lp-cta lp-cta--ghost">
          {a.backToPuzzles}
        </Link>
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
  listAdminBoards().then(
    ({ data, count, error }) => (error ? failure(error) : { phase: 'ready', boards: data, total: count }),
    failure
  )

function Moderation({ a, dir }) {
  const [state, setState] = useState({ phase: 'loading' }) // loading | denied | error | ready

  const latest = useRef(null)
  const [reloading, setReloading] = useState(false)

  // The rows stay on screen while the list is fetched again, and also if that fails. Only the newest request is
  // applied; a superseded one settles with it. Resolves to whether the list was loaded.
  const refresh = useCallback(() => {
    const request = fetchBoards().then((next) => {
      if (latest.current !== request) return latest.current
      setState((was) => (next.phase === 'error' && was.phase === 'ready' ? { ...was, reloadFailed: true } : next))
      return next.phase === 'ready'
    })
    latest.current = request
    return request
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  async function reloadList(element) {
    const section = element.closest('section')
    setReloading(true)
    if (await refresh()) section.querySelector('[role="tabpanel"]:not([hidden])')?.focus()
    else element.focus()
    setReloading(false)
  }

  if (state.phase === 'loading') return <AdminLoading a={a} />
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
      <DocumentTitle name={a.title} />
      <h1 className="lp-title lp-title--block">{a.title}</h1>
      {state.reloadFailed && (
        <p role="alert" className="au-error">
          {a.reloadError}{' '}
          <button
            type="button"
            onClick={(e) => reloadList(e.currentTarget)}
            aria-disabled={reloading}
            className="lp-link-btn"
          >
            {a.reload}
          </button>
        </p>
      )}
      {state.total > state.boards.length && (
        <p role="status" className="au-error">
          {a.truncated(state.boards.length, state.total)}
        </p>
      )}
      <Tabs
        label={a.tabs.label}
        dir={dir}
        tabs={[
          { id: 'queue', name: a.tabs.queue(queue.length), render: () => list(queue, a.emptyQueue) },
          { id: 'all', name: a.tabs.all, render: () => list(newestFirst(state.boards), a.emptyAll) },
          { id: 'pictures', name: a.tabs.pictures, render: () => <PicturesTab a={a} /> },
        ]}
      />
    </section>
  )
}
