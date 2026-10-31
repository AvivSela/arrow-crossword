import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'

const MAX_CHIPS = 5
const MAX_NAME = 12

const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
// Uniqueness is compared on this form, so "Dana" and "dana " are the same name.
const norm = (s) => clean(s).toLowerCase()
const validName = (s) => typeof s === 'string' && s.length >= 1 && s.length <= MAX_NAME && /^[\p{L}\p{N} ]+$/u.test(s)

const SLOTS = ['sky', 'pink', 'sunshine', 'teal']

// Chip colour from the clientId alone, so it never changes when others join,
// leave or reconnect and every browser computes the same one.
export const slotFor = (clientId) => {
  // FNV-1a plus a final avalanche, so ids differing by one character still
  // land on different slots.
  let h = 0x811c9dc5
  for (const ch of String(clientId)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  return SLOTS[(h >>> 0) % SLOTS.length]
}

function newClientId() {
  try { return crypto.randomUUID() } catch { /* insecure context: fall back below */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

// Stored as JSON { name, clientId }. Older formats: { n, clientId } and a bare
// number; both keep their number as the name. name is null until one has been
// picked (first join).
function loadIdentity(sessionId) {
  let name = null
  let clientId = null
  try {
    const raw = localStorage.getItem(`player:${sessionId}`)
    if (raw != null) {
      const parsed = JSON.parse(raw)
      if (typeof parsed === 'number') name = String(parsed)
      else if (parsed && typeof parsed === 'object') {
        name = typeof parsed.name === 'string' ? parsed.name : parsed.n != null ? String(parsed.n) : null
        clientId = parsed.clientId
      }
    }
  } catch { /* storage unavailable or corrupt: use a fresh identity */ }
  name = name == null ? null : clean(name)
  if (!validName(name)) name = null
  const upgraded = !clientId
  if (upgraded) clientId = newClientId()
  if (upgraded && name != null) saveIdentity(sessionId, { name, clientId })
  return { name, clientId }
}

function saveIdentity(sessionId, identity) {
  try { localStorage.setItem(`player:${sessionId}`, JSON.stringify(identity)) } catch { /* storage unavailable: identity just won't persist */ }
}

// Random 1-99 as text, avoiding names already in use.
function pickFree(taken) {
  const free = []
  for (let i = 1; i <= 99; i++) if (!taken.has(String(i))) free.push(String(i))
  return free.length ? free[Math.floor(Math.random() * free.length)] : String(1 + Math.floor(Math.random() * 99))
}

// Live roster via Supabase Presence. Returns my name, the other members, a
// rename(name) that resolves to an error message (or null), and a notice set
// when my name was taken away by a clash.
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
      else if (list.some((o) => norm(o.name) === norm(mine) && clientId > o.clientId)) {
        next = pickFree(taken)
        setNotice(`השם "${mine}" נתפס על ידי מישהו אחר, קיבלת את השם ${next}`)
      }
      if (next != null) {
        mineRef.current = next
        saveIdentity(sessionId, { name: next, clientId })
        setName(next)
        publish()
      }
    }

    channel
      .on('presence', { event: 'sync' }, resolve)
      .subscribe((status) => {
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

  const rename = useCallback((raw) => {
    const next = clean(raw)
    if (!next) return 'צריך להקליד שם'
    if (next.length > MAX_NAME) return `עד ${MAX_NAME} תווים`
    if (!validName(next)) return 'אותיות, ספרות ורווחים בלבד'
    if (norm(next) !== norm(mineRef.current) && othersRef.current.some((o) => norm(o.name) === norm(next))) return 'השם תפוס'
    mineRef.current = next
    saveIdentity(sessionId, { name: next, clientId })
    setName(next)
    setNotice(null)
    publish()
    return null
  }, [sessionId, clientId, publish])

  return { name, clientId, others, rename, notice }
}

// My own chip. Tap to rename.
export default function PlayerBadge({ name, clientId, onRename }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(null)

  if (name == null) return null

  const start = () => { setDraft(name); setError(null); setEditing(true) }
  const cancel = () => setEditing(false)
  const save = (e) => {
    e.preventDefault()
    const err = onRename(draft)
    if (err) setError(err)
    else setEditing(false)
  }

  if (editing) {
    return (
      <form onSubmit={save} style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'inline-flex', gap: 4 }}>
          <input
            autoFocus
            value={draft}
            maxLength={MAX_NAME}
            aria-label="השם שלך"
            aria-invalid={!!error}
            onChange={(e) => { setDraft(e.target.value); setError(null) }}
            onKeyDown={(e) => { if (e.key === 'Escape') cancel() }}
            className="sv-field"
          />
          <button type="submit" className="sv-btn">שמור</button>
          <button type="button" onClick={cancel} className="sv-btn">ביטול</button>
        </span>
        {error && <span role="alert" style={{ fontSize: 13, color: 'var(--tomato-deep)' }}>{error}</span>}
      </form>
    )
  }

  return (
    <button
      type="button"
      onClick={start}
      aria-label={`אתה ${name}, לחיצה לשינוי שם`}
      className={`sv-chip sv-chip--me sv-chip--${slotFor(clientId)}`}
    >
      אתה{' '}
      <bdi dir="auto">{name}</bdi>
    </button>
  )
}

export function PlayerChips({ others }) {
  if (!others.length) return null
  const shown = others.slice(0, MAX_CHIPS)
  const extra = others.length - shown.length
  return (
    <div dir="rtl" className="sv-chips">
      {shown.map((o) => (
        <span
          key={o.clientId}
          aria-label={`שחקן ${o.name}`}
          className={`sv-chip sv-chip--${slotFor(o.clientId)}`}
        >
          <bdi dir="auto">{o.name}</bdi>
        </span>
      ))}
      {extra > 0 && (
        <span className="sv-chip-more">
          <bdi dir="ltr">+{extra}</bdi>
        </span>
      )}
    </div>
  )
}
