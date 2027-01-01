// @ts-check
import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

/** @import { BoardsRow } from './dbTypes.js' */

/** @typedef {Pick<BoardsRow, 'id' | 'title' | 'rows' | 'cols'>} ListedBoard */

// Listed, published boards for /play and the landing page picker; `boards` is null while loading.
// The status filter is needed too: RLS lets a signed-in owner read their own unpublished rows, listed or not.
export function useListedBoards() {
  const [boards, setBoards] = useState(/** @type {ListedBoard[] | null} */ (null))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // The query builder's then() returns a real Promise, though it is typed PromiseLike.
    ;/** @type {Promise<void>} */ (
      supabase
        .from('boards')
        .select('id, title, rows, cols')
        .eq('status', 'published')
        .eq('listed', true)
        .order('id')
        .then(({ data, error }) => (error ? setFailed(true) : setBoards(data)))
    ).catch(() => setFailed(true))
  }, [])

  return { boards, failed }
}
