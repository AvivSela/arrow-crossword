// @ts-check
import { useEffect, useRef, useState } from 'react'
import { MAX_NAME } from './usePlayers'

/** @import { SiteCopy } from './types.js' */
/** @import { Players } from './usePlayers.js' */

const MAX_CHIPS = 5

// My own chip. Tap to rename.
/** @param {{ t: SiteCopy, name: Players['name'], slot: string | undefined, onRename: Players['rename'] }} props */
export default function PlayerBadge({ t, name, slot, onRename }) {
  const s = t.solver
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(/** @type {ReturnType<Players['rename']>} */ (null))
  const chipRef = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const wasEditing = useRef(false)

  // Closing the form unmounts the focused input or button; put focus back on the chip.
  useEffect(() => {
    if (wasEditing.current && !editing) chipRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  if (name == null) return null

  const start = () => {
    setDraft(name)
    setError(null)
    setEditing(true)
  }
  const cancel = () => setEditing(false)
  const save = (/** @type {import('react').FormEvent} */ e) => {
    e.preventDefault()
    const err = onRename(draft)
    if (err) setError(err)
    else setEditing(false)
  }

  if (editing) {
    return (
      <form onSubmit={save} className="sv-rename">
        <span className="sv-rename-row">
          <input
            // eslint-disable-next-line jsx-a11y/no-autofocus -- inline rename input opens on a user click; focus is the expected result
            autoFocus
            value={draft}
            maxLength={MAX_NAME}
            aria-label={s.nameLabel}
            aria-invalid={!!error}
            aria-describedby="name-rules"
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') cancel()
            }}
            className="sv-field"
          />
          <span className="sv-rename-actions">
            <button type="submit" className="sv-btn">
              {s.save}
            </button>
            <button type="button" onClick={cancel} className="sv-btn">
              {s.cancel}
            </button>
          </span>
        </span>
        {error ? (
          <span id="name-rules" role="alert" style={{ fontSize: 13, color: 'var(--tomato-deep)' }}>
            {error === 'long'
              ? s.nameErrors.long(MAX_NAME)
              : s.nameErrors[/** @type {'empty' | 'invalid' | 'taken'} */ (error)]}
          </span>
        ) : (
          <span id="name-rules" style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
            {s.nameHint(MAX_NAME)}
          </span>
        )}
      </form>
    )
  }

  return (
    <button
      ref={chipRef}
      type="button"
      onClick={start}
      aria-label={s.youLabel(name)}
      className={`sv-chip sv-chip--me sv-chip--${slot}`}
    >
      {s.you} <bdi dir="auto">{name}</bdi>
    </button>
  )
}

/** @param {{ t: SiteCopy, others: Players['others'], slots: Map<string, string> }} props */
export function PlayerChips({ t, others, slots }) {
  if (!others.length) return null
  const shown = others.slice(0, MAX_CHIPS)
  const extra = others.length - shown.length
  return (
    <div className="sv-chips">
      {shown.map((o) => (
        <span
          key={o.clientId}
          aria-label={t.solver.playerLabel(o.name)}
          className={`sv-chip sv-chip--${slots.get(o.clientId)}`}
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
