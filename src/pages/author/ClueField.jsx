// @ts-check
// One of the clue form's text fields, which also drives the bank picker's list when it is shown beside them.

import { useAuthorCopy } from './authorCopy'

/** @import { ClueFormProps } from './ClueForm' */

/**
 * What the two text fields have in common.
 * @typedef {Pick<ClueFormProps, 'onEdit' | 'onCommit'> & {
 *   keys: { 'aria-describedby'?: string, 'aria-keyshortcuts'?: string },
 *   combobox: import('./useBankCombobox').BankCombobox,
 *   suggesting: boolean,
 * }} TextField
 * @typedef {TextField & {
 *   field: 'clue' | 'answer',
 *   value: string,
 *   inputRef?: ClueFormProps['inputRef'],
 *   invalid?: boolean,
 *   describedBy?: string,
 * }} ClueFieldProps
 */

/** @param {ClueFieldProps} props */
export default function ClueField(props) {
  const { field, value, inputRef, keys, invalid, describedBy, combobox, suggesting, onEdit, onCommit } = props
  const { form: a, clues } = useAuthorCopy()
  return (
    <label className="au-field">
      {clues[field]}
      <input
        {...(suggesting && combobox.inputProps(field))}
        ref={inputRef}
        {...keys}
        {...(invalid && { 'aria-invalid': true })}
        {...(describedBy && { 'aria-describedby': describedBy })}
        value={value}
        dir="rtl"
        lang="he"
        placeholder={a[field]}
        onChange={(e) => {
          onEdit(field, e.target.value)
          if (suggesting) combobox.type(e.target.value)
        }}
        onKeyDown={(e) => {
          if (suggesting && combobox.onKeyDown(e)) return
          if (e.key === 'Enter') onCommit()
        }}
        className="au-input au-input--board"
      />
    </label>
  )
}
