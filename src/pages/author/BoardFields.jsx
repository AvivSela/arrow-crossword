// @ts-check
// The board's own fields: id (left out with `fixedId`), title and description (`textFields` replaces them) and size.
// `onResize` returns false when the new size is declined.

import { useAuthorCopy } from './authorCopy'
import BoardTextFields from './BoardTextFields'
import SizeInput from './SizeInput'

/** @import { Draft } from '../../types.js' */

/**
 * @param {{
 *   draft: Draft,
 *   readOnly: boolean,
 *   fixedId: boolean,
 *   textFields?: import('react').ReactNode,
 *   onChange: (change: { id?: string, title?: string, description?: string }) => void,
 *   onResize: (rows: number, cols: number) => boolean | void,
 * }} props
 */
export default function BoardFields({ draft, readOnly, fixedId, textFields, onChange, onResize }) {
  const a = useAuthorCopy().editor
  const { rows, cols } = draft
  return (
    <>
      {!fixedId && (
        <div className="au-bar au-bar--end">
          <label className="au-field">
            {a.id}
            <input
              value={draft.id}
              dir="ltr"
              disabled={readOnly}
              onChange={(e) => onChange({ id: e.target.value.trim() })}
              className="au-input au-input--short"
            />
          </label>
        </div>
      )}
      {textFields ?? (
        <BoardTextFields
          title={draft.title}
          description={draft.description ?? ''}
          disabled={readOnly}
          onChange={onChange}
        />
      )}
      <div className="au-bar au-bar--end">
        <SizeInput label={a.rows} value={rows} disabled={readOnly} onCommit={(n) => onResize(n, cols)} />
        <SizeInput label={a.cols} value={cols} disabled={readOnly} onCommit={(n) => onResize(rows, n)} />
      </div>
    </>
  )
}
