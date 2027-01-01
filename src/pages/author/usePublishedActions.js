// @ts-check
// What the owner of a published board can do from its read-only editor: fork it, and refresh a stale clue.

import { useState } from 'react'
import { supabase } from '../../supabaseClient'
import { forkBoard } from './boardActions'
import { toMessage } from './messages'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'

// `setMessage` is the page's message line. The busy flags stay set on success: the page goes away.
/**
 * @param {{ id: string, onReload: () => void,
 *   setMessage: (message: import('./Msg').Message | null) => void }} options
 */
export function usePublishedActions({ id, onReload, setMessage }) {
  const navigate = useNavigateWhileMounted()
  const [forking, setForking] = useState(false)
  const [refreshing, setRefreshing] = useState('') // the placement id

  async function fork() {
    setForking(true)
    setMessage(null)
    const result = await forkBoard(id)
    if (result.error) {
      setMessage(result.error)
      setForking(false)
    } else navigate(`/author/${result.id}`)
  }

  async function refreshClue(/** @type {string} */ placementId) {
    setRefreshing(placementId)
    setMessage(null)
    const { error } = await supabase.rpc('refresh_snapshot', { p_board_id: id, p_placement_id: placementId })
    if (error) {
      setMessage(toMessage(error))
      setRefreshing('')
    } else onReload()
  }

  return { forking, fork, refreshing, refreshClue }
}
