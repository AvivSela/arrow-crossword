import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { MAX_NAME, nameError, norm, pickFree, parseIdentity, resolveClash, roster, clean } from './playerIdentity'

export { MAX_NAME }

function newClientId() {
  try {
    return crypto.randomUUID()
  } catch {
    /* insecure context: fall back below */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

// name is null until one has been picked (first join).
function loadIdentity(sessionId) {
  let raw = null
  try {
    raw = localStorage.getItem(`player:${sessionId}`)
  } catch {
    /* storage unavailable: use a fresh identity */
  }
  const { name, clientId: stored } = parseIdentity(raw)
  const clientId = stored || newClientId()
  if (!stored && name != null) saveIdentity(sessionId, { name, clientId })
  return { name, clientId }
}

function saveIdentity(sessionId, identity) {
  try {
    localStorage.setItem(`player:${sessionId}`, JSON.stringify(identity))
  } catch {
    /* storage unavailable: identity just won't persist */
  }
}

// Live roster via Supabase Presence. Returns my name, the other members, a
// rename(name) that returns an error code (or null), and a notice { from, to }
// set when my name was taken away by a clash. The page turns both into text.
// A name given by a clash lasts for this visit only; the stored one is kept.
export function usePlayers(sessionId) {
  const [identity] = useState(() => loadIdentity(sessionId))
  const [name, setName] = useState(identity.name)
  const [others, setOthers] = useState([])
  const [notice, setNotice] = useState(null)
  const { clientId } = identity

  const channelRef = useRef(null)
  const subscribedRef = useRef(false)
  const mineRef = useRef(identity.name)
  const othersRef = useRef([])
  // Counts over the whole visit, so rejoining the channel does not reset it.
  const clashRenamesRef = useRef(0)

  const publish = useCallback(() => {
    if (subscribedRef.current && mineRef.current != null) {
      channelRef.current?.track({ clientId, name: mineRef.current })
    }
  }, [clientId])

  useEffect(() => {
    let cancelled = false
    const channel = supabase.channel(`presence:${sessionId}`, { config: { presence: { key: clientId } } })
    channelRef.current = channel

    const resolve = () => {
      if (cancelled) return
      const list = roster(channel.presenceState(), clientId)
      othersRef.current = list
      setOthers(list)
      const mine = mineRef.current
      let next
      if (mine == null) {
        // The first pick needs some name even when every number is taken.
        next = pickFree(new Set(list.map((o) => norm(o.name)))) ?? pickFree(new Set())
        saveIdentity(sessionId, { name: next, clientId })
      } else {
        next = resolveClash(mine, clientId, list, clashRenamesRef.current)
        if (next == null) return
        clashRenamesRef.current += 1
        setNotice({ from: mine, to: next })
      }
      mineRef.current = next
      setName(next)
      publish()
    }

    channel.on('presence', { event: 'sync' }, resolve).subscribe((status) => {
      if (cancelled || status !== 'SUBSCRIBED') return
      subscribedRef.current = true
      // First join (no name yet) waits for the first sync to pick one.
      publish()
    })

    return () => {
      cancelled = true
      if (subscribedRef.current) channel.untrack()
      subscribedRef.current = false
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [sessionId, clientId, publish])

  const rename = useCallback(
    (raw) => {
      const error = nameError(raw, mineRef.current, othersRef.current)
      if (error) return error
      const next = clean(raw)
      mineRef.current = next
      saveIdentity(sessionId, { name: next, clientId })
      setName(next)
      setNotice(null)
      publish()
      return null
    },
    [sessionId, clientId, publish]
  )

  return { name, clientId, others, rename, notice }
}
