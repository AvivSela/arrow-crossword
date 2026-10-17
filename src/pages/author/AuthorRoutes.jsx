import { lazy, Suspense } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../auth/AuthProvider'
import RequireAuth from './RequireAuth'
import { NotFound } from '../Message'

// Local (unsaved) editor stays dev-only; the build-time constant drops the chunk from production.
const AuthorPage = import.meta.env.DEV ? lazy(() => import('../AuthorPage')) : null

function MyBoards() {
  const { user, signOut } = useAuth()
  return (
    <div style={{ padding: 16 }}>
      <h1>My boards</h1>
      <p>Signed in as {user.email}</p>
      {AuthorPage && <p><Link to="/author/local">Local editor</Link></p>}
      <button onClick={signOut} style={{ fontSize: 16, minHeight: 44, padding: '0 20px' }}>Sign out</button>
    </div>
  )
}

export default function AuthorRoutes() {
  return (
    <AuthProvider>
      <RequireAuth>
        <Routes>
          <Route index element={<MyBoards />} />
          {AuthorPage && <Route path="local" element={<Suspense fallback={null}><AuthorPage /></Suspense>} />}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </RequireAuth>
    </AuthProvider>
  )
}
