// @ts-check
// /me/*: one URL per section; signed out (or anonymous), each only offers sign-in. Import no author code or copy
// (src/pages/author/, Message.jsx) except via the lazy AuthorSection, so the Liked section loads none of it.

import { lazy, Suspense, useRef } from 'react'
import { Link, Outlet, Route, Routes, useOutletContext } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import ErrorBoundary from '../../components/ErrorBoundary'
import LoadFailed from '../../landing/LoadFailed'
import PageLoading from '../../landing/PageLoading'
import PageMessage from '../../landing/PageMessage'
import SiteShell from '../../landing/SiteShell'
import { useLikes } from '../../useLikes'
import { DocumentTitle, useDocumentTitle } from '../../useDocumentTitle'
import NotFoundPage from '../NotFoundPage'
import LikedSection from './LikedSection'
import MeNav from './MeNav'
import '../../styles/me.css'

const AuthorSection = lazy(() => import('./AuthorSection'))

/** @import { ReactNode, RefObject } from 'react' */
/** @import { User } from '@supabase/supabase-js' */
/** @import { SiteCopy } from '../../types.js' */
/** @import { Likes } from '../../useLikes.js' */

/** @typedef {{ lang: 'he' | 'en', t: SiteCopy, user: User, likes: Likes }} SectionContext */

export default function MePage() {
  return (
    <Routes>
      {/* One frame for every section, so switching never remounts it or what it holds. */}
      <Route element={<SiteShell account>{({ lang, t }) => <Me lang={lang} t={t} />}</SiteShell>}>
        <Route index element={<Liked />} />
        <Route path="boards" element={<Authoring section="boards" />} />
        <Route path="clues" element={<Authoring section="clues" />} />
      </Route>
      <Route path="*" element={<NotFoundPage account />} />
    </Routes>
  )
}

/** @param {{ lang: 'he' | 'en', t: SiteCopy }} props */
function Me({ lang, t }) {
  const { user, loading, signIn } = useAuth()
  // Above the sections: a like write still on its way when the section changes is accounted for on return.
  const likes = useLikes()

  if (loading) {
    return (
      <>
        <DocumentTitle name={t.me.title} />
        <PageLoading text={t.me.loading} />
      </>
    )
  }
  if (!user) {
    return (
      <PageMessage title={t.me.prompt} name={t.me.title}>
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
      <Who t={t} user={user} />
      <MeNav t={t} />
      <Outlet context={{ lang, t, user, likes }} />
    </section>
  )
}

// Who is signed in: the provider's display name with the email beside it, else the email alone. User text in either
// language, so isolated with bdi and allowed to wrap.
/** @param {{ t: SiteCopy, user: User }} props */
function Who({ t, user }) {
  const meta = user.user_metadata ?? {}
  const name = [meta.full_name, meta.name].find((v) => typeof v === 'string' && v.trim())?.trim()
  const email = typeof user.email === 'string' && user.email ? user.email : null
  if (!name && !email) return null
  return (
    <p className="me-who">
      {t.me.signedInAs} <bdi>{name ?? email}</bdi>
      {name && email && (
        <>
          {' '}
          <bdi>({email})</bdi>
        </>
      )}
    </p>
  )
}

// One section's content. It takes focus when what had it goes away.
/** @param {{ t: SiteCopy, name: string, sectionRef?: RefObject<HTMLElement | null>, children: ReactNode }} props */
function Section({ t, name, sectionRef, children }) {
  useDocumentTitle(name)
  return (
    <section ref={sectionRef} aria-label={name} tabIndex={-1}>
      {/* Here, under the links, so focus stays on the pressed one while a section's code loads. */}
      <ErrorBoundary fallback={<LoadFailed message={t.pageFailed} retry={t.board.retry} />}>
        <Suspense fallback={<p role="status">{t.me.loading}</p>}>{children}</Suspense>
      </ErrorBoundary>
    </section>
  )
}

// Both are keyed on the user, so another user starts from the loading state.
function Liked() {
  const { t, user, likes } = /** @type {SectionContext} */ (useOutletContext())
  const section = useRef(/** @type {HTMLElement | null} */ (null))
  return (
    <Section t={t} name={t.me.nav.liked} sectionRef={section}>
      <LikedSection
        key={user.id}
        t={t}
        likes={likes}
        focusSection={() => /** @type {HTMLElement} */ (section.current).focus()}
      />
    </Section>
  )
}

/** @param {{ section: 'boards' | 'clues' }} props */
function Authoring({ section }) {
  const { lang, t, user } = /** @type {SectionContext} */ (useOutletContext())
  return (
    // Keyed, so a failure to load one section is not carried to the other.
    <Section key={section} t={t} name={t.me.nav[section]}>
      <AuthorSection key={user.id} lang={lang} section={section} />
    </Section>
  )
}
