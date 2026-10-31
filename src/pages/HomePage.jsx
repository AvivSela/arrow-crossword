import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Message } from './Message'

export default function HomePage() {
  const [boards, setBoards] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    supabase
      .from('boards')
      .select('id, title, rows, cols')
      .eq('listed', true)
      .order('id')
      .then(({ data, error }) => (error ? setFailed(true) : setBoards(data)))
      .catch(() => setFailed(true))
  }, [])

  if (failed) return <Message retry>Couldn't load puzzles.</Message>
  if (!boards) return <Message>Loading…</Message>
  if (boards.length === 0) return <Message>No puzzles yet — come back soon.</Message>

  return (
    <div
      style={{ maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', padding: 16 }}
      dir="rtl"
    >
      <h1>חידות חצים</h1>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
        {boards.map((b) => (
          <li key={b.id}>
            <Link
              to={`/b/${b.id}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                minHeight: 56,
                boxSizing: 'border-box',
                padding: '12px 16px',
                fontSize: 18,
                border: '1px solid #1a1a1a',
                color: 'inherit',
                textDecoration: 'none',
              }}
            >
              {b.title}{' '}
              <span style={{ opacity: 0.6 }}>
                ({b.rows}×{b.cols})
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
