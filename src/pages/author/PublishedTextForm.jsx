// @ts-check
// The owner's title and description fields on a published board. Everything else there is frozen, so these save
// through set_board_text (migration 0016) on a button instead of the draft autosave.

import { useState } from 'react'
import { supabase } from '../../supabaseClient'
import { useAuthorCopy } from './authorCopy'
import { toMessage } from './messages'
import { BTN } from './ui'
import BoardTextFields from './BoardTextFields'
import Msg from './Msg'

/** @import { BoardRow } from '../../types.js' */

/**
 * @param {{ row: Pick<BoardRow, 'id' | 'title' | 'description'>, onSaved: () => void }} props
 */
export default function PublishedTextForm({ row, onSaved }) {
  const a = useAuthorCopy().editor
  const saved = { title: row.title, description: row.description ?? '' }
  const [text, setText] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(/** @type {ReturnType<typeof toMessage> | null} */ (null))
  const title = text.title.trim()
  const description = text.description.trim()
  const unchanged = title === saved.title && description === saved.description

  /** @param {import('react').FormEvent} e */
  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    const { error } = await supabase.rpc('set_board_text', {
      p_board_id: row.id,
      p_title: title,
      p_description: description,
    })
    if (error) {
      setMessage(toMessage(error))
      setSaving(false)
    } else onSaved()
  }

  return (
    <form onSubmit={save} className="au-stack">
      <BoardTextFields {...text} disabled={saving} onChange={(change) => setText({ ...text, ...change })} />
      <p className="au-meta">{a.textReview}</p>
      <div className="au-bar">
        <button type="submit" disabled={saving || !title || unchanged} className={BTN}>
          {saving ? a.savingText : a.saveText}
        </button>
      </div>
      {message && (
        <p role="alert" className="au-error">
          <Msg m={message} />
        </p>
      )}
    </form>
  )
}
