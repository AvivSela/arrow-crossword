import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import SessionPage from './SessionPage'
import { NotFound } from './pages/Message'

// Dev-only board editor; `import.meta.env.DEV` is a build-time constant, so the
// production bundle drops this chunk entirely.
const AuthorPage = import.meta.env.DEV ? lazy(() => import('./pages/AuthorPage')) : null

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/b/:boardId" element={<BoardLandingPage />} />
      <Route path="/b/:boardId/s/:sessionId" element={<SessionPage />} />
      {AuthorPage && <Route path="/author" element={<Suspense fallback={null}><AuthorPage /></Suspense>} />}
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
