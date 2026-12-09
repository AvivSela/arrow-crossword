import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { MAX_NAME, loses, nameError, norm, pickFree, parseIdentity, validName, clean } from './playerIdentity'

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

  const publish = useCallback(() => {
    if (subscribedRef.current && mineRef.current != null) {
      channelRef.current?.track({ clientId, name: mineRef.current })
    }
  }, [clientId])

  useEffect(() => {
    let cancelled = false
    const channel = supabase.channel(`presence:${sessionId}`, { config: { presence: { key: clientId } } })
    channelRef.current = channel

    const readOthers = () => {
      // One entry per clientId: several tabs of the same browser share one.
      const byId = new Map()
      for (const metas of Object.values(channel.presenceState())) {
        for (const m of metas) {
          if (m.clientId !== clientId && validName(m.name)) byId.set(m.clientId, { clientId: m.clientId, name: m.name })
        }
      }
      return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.clientId < b.clientId ? -1 : 1))
    }

    const resolve = () => {
      if (cancelled) return
      const list = readOthers()
      othersRef.current = list
      setOthers(list)
      const taken = new Set(list.map((o) => norm(o.name)))
      const mine = mineRef.current
      let next = null
      if (mine == null) next = pickFree(taken)
      else if (loses(mine, clientId, list)) {
        next = pickFree(taken)
        setNotice({ from: mine, to: next })
      }
      if (next != null) {
        mineRef.current = next
        saveIdentity(sessionId, { name: next, clientId })
        setName(next)
        publish()
      }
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
