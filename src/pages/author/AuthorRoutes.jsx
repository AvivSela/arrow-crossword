import { lazy, Suspense } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../auth/AuthProvider'
import RequireAuth from './RequireAuth'
import DraftEditorPage from './DraftEditorPage'
import MyBoardsPage from './MyBoardsPage'
import MyCluesPage from './MyCluesPage'
import { NotFound } from '../Message'

// Local (unsaved) editor stays dev-only; the build-time constant drops the chunk from production.
const AuthorPage = import.meta.env.DEV ? lazy(() => import('../AuthorPage')) : null

export default function AuthorRoutes() {
  return (
    <AuthProvider>
      <RequireAuth>
        <Routes>
          <Route
            index
            element={
              <MyBoardsPage
                localEditorLink={
                  AuthorPage && (
                    <p>
                      <Link to="/author/local">Local editor</Link>
                    </p>
                  )
                }
              />
            }
          />
          {AuthorPage && (
            <Route
              path="local"
              element={
                <Suspense fallback={null}>
                  <AuthorPage />
                </Suspense>
              }
            />
          )}
          <Route path="clues" element={<MyCluesPage />} />
          <Route path=":boardId" element={<DraftEditorPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </RequireAuth>
    </AuthProvider>
  )
}
