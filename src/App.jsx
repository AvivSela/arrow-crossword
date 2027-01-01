// @ts-check
import { lazy, Suspense, useLayoutEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import LandingPage from './pages/LandingPage'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import NotFoundPage from './pages/NotFoundPage'
import PageFailed from './pages/PageFailed'
import BuildTag from './components/BuildTag'
import ErrorBoundary from './components/ErrorBoundary'

/** @import { ReactNode } from 'react' */
/** @import { LegalDocId } from './pages/LegalPage.jsx' */

// Authoring area (auth-guarded); lazy so public and solver visitors never load it.
const AuthorRoutes = lazy(() => import('./pages/author/AuthorRoutes'))
// The personal page; lazy so only its visitors load it.
const MePage = lazy(() => import('./pages/me/MePage'))
// Catalog moderation; lazy so only moderators load it.
const AdminPage = lazy(() => import('./pages/admin/AdminPage'))
// Solver (grid, realtime, solver.css); lazy so the landing page and board list never load it.
const SessionPage = lazy(() => import('./SessionPage'))

// Legal pages (and their copy) load only when visited.
const LegalPage = lazy(() => import('./pages/LegalPage'))
const ContactPage = lazy(() => import('./pages/ContactPage'))
// A lazy page: if its code does not load it says so instead of blanking the app. Keyed by `name`, so one page's
// failure is not carried to the next.
const lazyPage = (/** @type {string} */ name, /** @type {ReactNode} */ element) => (
  <ErrorBoundary key={name} fallback={<PageFailed />}>
    <Suspense fallback={null}>{element}</Suspense>
  </ErrorBoundary>
)
const legal = (/** @type {LegalDocId} */ doc) => lazyPage('legal', <LegalPage doc={doc} />)

// A board or game address upper-cased on the way. Board ids are lower case, and the session id names the Realtime
// channels, which are case-sensitive, so the page only opens at the lower-case address.
/** @param {{ children: ReactNode }} props */
function LowerCased({ children }) {
  const { pathname, search, hash, state } = useLocation()
  const to = { pathname: pathname.toLowerCase(), search, hash: hash.toLowerCase() }
  if (to.pathname === pathname && to.hash === hash) return children
  return <Navigate to={to} state={state} replace />
}

// An old address of a page that moved. Declared here, so following it loads no editor code.
/** @param {{ to: string }} props */
function Moved({ to }) {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: to, search, hash }} replace />
}

// A followed link opens the next page at its top. Back and Forward keep the browser's position, and a hash its target.
// On a game's address the hash is the session id, so another one is another page.
function useScrollToTopOnNavigation() {
  const { pathname, hash } = useLocation()
  const type = useNavigationType()
  const game = /^\/b\/[^/]+\/s\/?$/.test(pathname)
  useLayoutEffect(() => {
    // A fragment names a place on the page, except on a game's address.
    const anchored = hash && !game
    // Instant: the stylesheet's smooth scrolling is for jumps within a page.
    if (type !== 'POP' && !anchored) window.scrollTo({ top: 0, behavior: 'instant' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of page scrolls
  }, [pathname, game && hash])
}

export default function App() {
  useScrollToTopOnNavigation()
  return (
    <>
      <Routes>
        {/* Every page but the game shares one auth provider (ADRs 0009, 0054). */}
        <Route
          element={
            <AuthProvider>
              <Outlet />
            </AuthProvider>
          }
        >
          <Route path="/" element={<LandingPage />} />
          <Route path="/play" element={<HomePage />} />
          <Route
            path="/b/:boardId"
            element={
              <LowerCased>
                <BoardLandingPage />
              </LowerCased>
            }
          />
          <Route path="/me/*" element={lazyPage('me', <MePage />)} />
          <Route path="/admin" element={lazyPage('admin', <AdminPage />)} />
          <Route path="/author" element={<Moved to="/me/boards" />} />
          <Route path="/author/clues" element={<Moved to="/me/clues" />} />
          <Route path="/author/*" element={lazyPage('author', <AuthorRoutes />)} />
          <Route path="/privacy" element={legal('privacy')} />
          <Route path="/terms" element={legal('terms')} />
          <Route path="/storage" element={legal('storage')} />
          <Route path="/accessibility" element={legal('accessibility')} />
          <Route path="/contact" element={lazyPage('contact', <ContactPage />)} />
          <Route path="*" element={<NotFoundPage account />} />
        </Route>
        <Route path="/b/:boardId/s" element={<LowerCased>{lazyPage('session', <SessionPage />)}</LowerCased>} />
      </Routes>
      <BuildTag />
    </>
  )
}
