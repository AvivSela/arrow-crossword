// @ts-check
import { useState } from 'react'
import { MAX_SIZE } from '../../boardRender'

// Applies on blur/Enter rather than per keystroke: clearing the field to retype
// a size would otherwise pass through 0 -> 1 and drop every placement outside it.
/**
 * @param {{
 *   label: string,
 *   value: number,
 *   onCommit: (n: number) => boolean | void,
 *   disabled?: boolean,
 * }} props
 */
export default function SizeInput({ label, value, onCommit, disabled }) {
  const [text, setText] = useState(String(value))
  const [seen, setSeen] = useState(value)
  // Re-sync the field when the prop changes (adjusting state during render, not in an effect).
  if (seen !== value) {
    setSeen(value)
    setText(String(value))
  }
  const commit = () => {
    const typed = Number(text)
    // A size above the limit means the largest one. The field then shows the real size, even when that is unchanged.
    const n = Math.min(MAX_SIZE, typed)
    // onCommit returns false when the change is declined: show the old size again.
    if (Number.isInteger(n) && n >= 1 && n !== value && onCommit(n) !== false) {
      setText(String(n))
      return
    }
    setText(String(value))
  }
  return (
    <label className="au-field">
      {label}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        value={text}
        disabled={disabled}
        className="au-input au-input--num"
        // A tap selects the old size, so typed digits replace it. Not onFocus: the field may have focus already.
        onClick={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}
