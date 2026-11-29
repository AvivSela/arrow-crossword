import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import LandingPage from './pages/LandingPage'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import NotFoundPage from './pages/NotFoundPage'
import BuildTag from './components/BuildTag'

// Authoring area (auth-guarded); lazy so solver visitors never load it or the auth provider.
const AuthorRoutes = lazy(() => import('./pages/author/AuthorRoutes'))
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

export default function App() {
  return (
    <>
      <BuildTag />
      <Routes>
        <Route path="/" element={<LandingPage />} />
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
        <Route path="/play" element={<HomePage />} />
        <Route path="/b/:boardId" element={<BoardLandingPage />} />
        <Route
          path="/b/:boardId/s/:sessionId"
          element={
            <Suspense fallback={null}>
              <SessionPage />
            </Suspense>
          }
        />
        <Route
          path="/author/*"
          element={
            <Suspense fallback={null}>
              <AuthorRoutes />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}
