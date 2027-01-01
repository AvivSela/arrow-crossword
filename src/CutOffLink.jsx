// @ts-check
import { useEffect, useState } from 'react'
import SiteShell from './landing/SiteShell'
import SessionStatus from './SessionStatus'
import { supabase } from './supabaseClient'

/** @import { SessionLoadStatus } from './useSessionState.js' */

// An address with no whole session id. On a board that exists it offers a new game, like an unknown id (ADR 0065).
/** @param {{ boardId: string }} props */
export default function CutOffLink({ boardId }) {
  const [status, setStatus] = useState(/** @type {SessionLoadStatus} */ ('loading'))
  const [attempt, setAttempt] = useState(0)
  /** @type {[string | undefined, (title: string | undefined) => void]} */
  const [title, setTitle] = useState()

  useEffect(() => {
    let cancelled = false
    // The builder's `then` returns a real Promise, though its type says PromiseLike.
    ;/** @type {Promise<void>} */ (
      supabase
        .from('boards')
        .select('id, title')
        .eq('id', boardId)
        .eq('status', 'published')
        .maybeSingle()
        .then(({ data, error }) => {
          if (cancelled) return
          setTitle(data?.title)
          setStatus(error ? 'error' : data ? 'no-session' : 'no-board')
        })
    ).catch(() => !cancelled && setStatus('error'))
    return () => {
      cancelled = true
    }
  }, [boardId, attempt])

  const retry = () => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }

  return (
    <SiteShell game>
      {({ t }) => <SessionStatus t={t} status={status} boardId={boardId} title={title} onRetry={retry} />}
    </SiteShell>
  )
}
