import { useState } from 'react'
import { MAX_NAME } from './usePlayers'

const MAX_CHIPS = 5

const SLOTS = ['sky', 'pink', 'sunshine', 'teal']

// Chip colour from the clientId alone, so it never changes when others join,
// leave or reconnect and every browser computes the same one.
const slotFor = (clientId) => {
  // FNV-1a plus a final avalanche, so ids differing by one character still
  // land on different slots.
  let h = 0x811c9dc5
  for (const ch of String(clientId)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  return SLOTS[(h >>> 0) % SLOTS.length]
}

// My own chip. Tap to rename.
export default function PlayerBadge({ name, clientId, onRename }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(null)

  if (name == null) return null

  const start = () => {
    setDraft(name)
    setError(null)
    setEditing(true)
  }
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
            // eslint-disable-next-line jsx-a11y/no-autofocus -- inline rename input opens on a user click; focus is the expected result
            autoFocus
            value={draft}
            maxLength={MAX_NAME}
            aria-label="השם שלך"
            aria-invalid={!!error}
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') cancel()
            }}
            className="sv-field"
          />
          <button type="submit" className="sv-btn">
            שמור
          </button>
          <button type="button" onClick={cancel} className="sv-btn">
            ביטול
          </button>
        </span>
        {error && (
          <span role="alert" style={{ fontSize: 13, color: 'var(--tomato-deep)' }}>
            {error}
          </span>
        )}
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
      אתה <bdi dir="auto">{name}</bdi>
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
        <span key={o.clientId} aria-label={`שחקן ${o.name}`} className={`sv-chip sv-chip--${slotFor(o.clientId)}`}>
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
