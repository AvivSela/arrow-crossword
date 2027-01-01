import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

// Listed, published boards for /play and the landing page picker; `boards` is null while loading.
// The status filter is needed too: RLS lets a signed-in owner read their own unpublished rows, listed or not.
export function useListedBoards() {
  const [boards, setBoards] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    supabase
      .from('boards')
      .select('id, title, rows, cols')
      .eq('status', 'published')
      .eq('listed', true)
      .order('id')
      .then(({ data, error }) => (error ? setFailed(true) : setBoards(data)))
      .catch(() => setFailed(true))
  }, [])

  return { boards, failed }
}
