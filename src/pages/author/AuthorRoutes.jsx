import { lazy, Suspense, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../auth/AuthProvider'
import RequireAuth from './RequireAuth'
import DraftEditorPage from './DraftEditorPage'
import { blankCells } from './BoardEditor'
import { NotFound } from '../Message'
import { supabase } from '../../supabaseClient'

// Local (unsaved) editor stays dev-only; the build-time constant drops the chunk from production.
const AuthorPage = import.meta.env.DEV ? lazy(() => import('../AuthorPage')) : null

// Temporary creation entry; A7's boards list replaces it.
function NewBoardButton() {
  const navigate = useNavigate()
  const [error, setError] = useState('')

  async function create() {
    setError('')
    const { data, error: e } = await supabase.from('boards')
      .insert({ title: 'לוח חדש', rows: 5, cols: 5, cells: blankCells(5, 5), placements: [] })
      .select('id').single()
    if (e) setError(e.message)
    else navigate(`/author/${data.id}`)
  }

  return (
    <p>
      <button onClick={create} style={{ fontSize: 16, minHeight: 44, padding: '0 20px' }}>New board</button>
      {error && <span role="alert"> {error}</span>}
    </p>
  )
}

function MyBoards() {
  const { user, signOut } = useAuth()
  return (
    <div style={{ padding: 16 }}>
      <h1>My boards</h1>
      <p>Signed in as {user.email}</p>
      <NewBoardButton />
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
          <Route path=":boardId" element={<DraftEditorPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </RequireAuth>
    </AuthProvider>
  )
}
