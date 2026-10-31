import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import SessionPage from './SessionPage'
import { NotFound } from './pages/Message'

// Authoring area (auth-guarded); lazy so solver visitors never load it or the auth provider.
const AuthorRoutes = lazy(() => import('./pages/author/AuthorRoutes'))

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/b/:boardId" element={<BoardLandingPage />} />
      <Route path="/b/:boardId/s/:sessionId" element={<SessionPage />} />
      <Route
        path="/author/*"
        element={
          <Suspense fallback={null}>
            <AuthorRoutes />
          </Suspense>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
