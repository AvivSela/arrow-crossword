// @ts-check
// Publishing a draft: the inline confirmation, then save what is unsaved, then the publish RPC.

import { useState } from 'react'
import { supabase } from '../../supabaseClient'
import { publishMessage } from './messages'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'
import { useReturnFocus } from './useReturnFocus'

// `flush` saves until the row is current, and resolves false when it can't. `setMessage` is the page's message line.
/**
 * @param {{
 *   id: string,
 *   flush: () => Promise<boolean>,
 *   onReload: (message?: import('./Msg').Message) => void,
 *   setMessage: (message: import('./Msg').Message | null) => void,
 * }} options
 */
export function usePublish({ id, flush, onReload, setMessage }) {
  const navigate = useNavigateWhileMounted()
  const [confirming, setConfirming] = useState(false)
  const buttonRef = useReturnFocus(confirming)
  const [publishing, setPublishing] = useState(false)

  function stop() {
    setConfirming(false)
    setPublishing(false)
  }

  async function publish() {
    setPublishing(true)
    setMessage(null)
    if (!(await flush())) {
      setMessage({ key: 'flushFailed' })
      stop()
      return
    }
    const { error } = await supabase.rpc('publish_board', { p_board_id: id })
    if (!error) {
      navigate(`/b/${id}`, { state: { published: true } })
      return
    }
    stop()
    if (error.message.includes('only a draft can be published')) return onReload()
    const message = publishMessage(error)
    // The bank this page read is out of date: read again, its errors name the clue.
    if (message.key === 'publishClueGone') onReload(message)
    else setMessage(message)
  }

  return { confirming, setConfirming, publishing, publish, buttonRef }
}
