import { lazy, Suspense } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../auth/AuthProvider'
import SiteShell from '../../landing/SiteShell'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import RequireAuth from './RequireAuth'
import DraftEditorPage from './DraftEditorPage'
import MyBoardsPage from './MyBoardsPage'
import MyCluesPage from './MyCluesPage'
import { NotFound } from '../Message'
import '../../styles/author.css'

// Local (unsaved) editor stays dev-only; the build-time constant drops the chunk from production.
const AuthorPage = import.meta.env.DEV ? lazy(() => import('../AuthorPage')) : null

export default function AuthorRoutes() {
  return (
    <AuthProvider>
      {/* One frame for every author page, so switching language never remounts a page (or the editor's state). */}
      <SiteShell cta={false}>
        {({ lang }) => (
          <AuthorCopyContext.Provider value={AUTHOR_COPY[lang]}>
            <RequireAuth>
              <AuthorPages />
            </RequireAuth>
          </AuthorCopyContext.Provider>
        )}
      </SiteShell>
    </AuthProvider>
  )
}

function AuthorPages() {
  return (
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
  )
}
