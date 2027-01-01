// @ts-check
// A board's title and optional short description. Both are single lines: the database refuses
// control characters, so typed or pasted newlines become spaces.

import { useId } from 'react'
import { MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'

const oneLine = (/** @type {string} */ text) => text.replace(/[\r\n\t]/g, ' ')

/**
 * @param {{
 *   title: string,
 *   description: string,
 *   disabled?: boolean,
 *   onChange: (change: { title?: string, description?: string }) => void,
 * }} props
 */
export default function BoardTextFields({ title, description, disabled, onChange }) {
  const a = useAuthorCopy().editor
  const countId = useId()
  return (
    <>
      <label className="au-field">
        {a.title}
        <input
          value={title}
          dir="rtl"
          maxLength={MAX_TITLE_LENGTH}
          disabled={disabled}
          onChange={(e) => onChange({ title: oneLine(e.target.value) })}
          className="au-input"
        />
      </label>
      <div className="au-field">
        <label className="au-field">
          {a.description}
          <textarea
            value={description}
            dir="rtl"
            rows={3}
            maxLength={MAX_DESCRIPTION_LENGTH}
            disabled={disabled}
            aria-describedby={countId}
            onChange={(e) => onChange({ description: oneLine(e.target.value) })}
            className="au-input"
          />
        </label>
        <span id={countId} className="au-meta">
          <bdi dir="ltr">
            {description.length} / {MAX_DESCRIPTION_LENGTH}
          </bdi>
        </span>
      </div>
    </>
  )
}
