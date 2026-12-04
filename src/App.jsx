import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import LandingPage from './pages/LandingPage'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import NotFoundPage from './pages/NotFoundPage'
import PageFailed from './pages/PageFailed'
import BuildTag from './components/BuildTag'
import ErrorBoundary from './components/ErrorBoundary'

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
const legal = (doc) => (
  <Suspense fallback={null}>
    <LegalPage doc={doc} />
  </Suspense>
)

// An old address of a page that moved. Declared here, so following it loads no editor code.
function Moved({ to }) {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: to, search, hash }} replace />
}

export default function App() {
  return (
    <>
      <BuildTag />
      <Routes>
        <Route path="/privacy" element={legal('privacy')} />
        <Route path="/terms" element={legal('terms')} />
        <Route path="/storage" element={legal('storage')} />
        <Route path="/accessibility" element={legal('accessibility')} />
        <Route
          path="/contact"
          element={
            <Suspense fallback={null}>
              <ContactPage />
            </Suspense>
          }
        />
        {/* The pages with optional sign-in share one auth provider (ADR 0009). */}
        <Route
          element={
            <AuthProvider>
              <Outlet />
            </AuthProvider>
          }
        >
          <Route path="/" element={<LandingPage />} />
          <Route path="/play" element={<HomePage />} />
          <Route path="/b/:boardId" element={<BoardLandingPage />} />
          <Route
            path="/me/*"
            element={
              <ErrorBoundary fallback={<PageFailed />}>
                <Suspense fallback={null}>
                  <MePage />
                </Suspense>
              </ErrorBoundary>
            }
          />
          <Route
            path="/admin"
            element={
              <Suspense fallback={null}>
                <AdminPage />
              </Suspense>
            }
          />
          <Route path="/author" element={<Moved to="/me/boards" />} />
          <Route path="/author/clues" element={<Moved to="/me/clues" />} />
          <Route
            path="/author/*"
            element={
              <Suspense fallback={null}>
                <AuthorRoutes />
              </Suspense>
            }
          />
        </Route>
        <Route
          path="/b/:boardId/s/:sessionId"
          element={
            <Suspense fallback={null}>
              <SessionPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}
