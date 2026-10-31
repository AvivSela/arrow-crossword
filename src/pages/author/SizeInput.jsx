import { useState } from 'react'
import { MAX_SIZE } from '../../boardRender'
import { INPUT } from './editorStyles'

// Applies on blur/Enter rather than per keystroke: clearing the field to retype
// a size would otherwise pass through 0 -> 1 and drop every placement outside it.
export default function SizeInput({ label, value, onCommit, disabled }) {
  const [text, setText] = useState(String(value))
  const [seen, setSeen] = useState(value)
  // Re-sync the field when the prop changes (adjusting state during render, not in an effect).
  if (seen !== value) {
    setSeen(value)
    setText(String(value))
  }
  const commit = () => {
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n !== value) onCommit(n)
    else setText(String(value))
  }
  return (
    <label>
      {label}{' '}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        value={text}
        disabled={disabled}
        style={{ ...INPUT, width: 64 }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}
