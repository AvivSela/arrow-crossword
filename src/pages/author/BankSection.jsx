// @ts-check
// The clue form's part for the bank: where the clue stands with it, why a save failed, and the picker, beside the
// fields or on a phone in a sheet.

import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import BankPicker from './BankPicker'
import Msg from './Msg'
import PickerSheet from './PickerSheet'
import { BTN_GHOST } from './ui'

/** @import { ClueFormProps } from './ClueForm' */

/**
 * @typedef {Pick<ClueFormProps, 'commitError' | 'phone' | 'sheetOpen' | 'onSheetOpen' | 'onSheetClose' | 'pattern' |
 *   'inputRef'> & {
 *   status: ReturnType<typeof import('./clueFormState').bankStatus>,
 *   linked: boolean,
 *   picking: boolean,
 *   combobox: import('./useBankCombobox').BankCombobox,
 *   length: number,
 *   dialogRef: import('react').RefObject<HTMLDialogElement | null>,
 * }} BankSectionProps
 */

/** @param {BankSectionProps} props */
export default function BankSection(props) {
  const { status, linked, commitError, picking, phone, sheetOpen, onSheetOpen, onSheetClose } = props
  const { combobox, length, pattern, dialogRef, inputRef } = props
  const { form: a } = useAuthorCopy()
  const writeNew = () => {
    dialogRef.current?.close() // first: closing hands focus back to whatever opened the sheet
    // The form's fields are rendered whenever the picker is, and one of them has the ref.
    ;/** @type {HTMLInputElement} */ (inputRef.current).focus()
  }
  const list = <BankPicker combobox={combobox} length={length} pattern={pattern} onWriteNew={writeNew} />
  const sheet = (
    <>
      {/* Focused by hand: iOS Safari does not focus a tapped button, and focus has to stay in the area. */}
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault()
          e.currentTarget.focus()
        }}
        onClick={onSheetOpen}
        className={BTN_GHOST}
      >
        {a.pick}
      </button>
      {sheetOpen && (
        <PickerSheet
          dialogRef={dialogRef}
          onClose={() => {
            combobox.type('')
            onSheetClose()
          }}
        >
          {list}
        </PickerSheet>
      )}
    </>
  )
  return (
    <>
      <span role="status" className={cx('au-state', linked && 'au-state--ok')}>
        {a[status]}
      </span>
      {commitError && (
        <span role="alert" className="au-error">
          <Msg m={commitError} />
        </span>
      )}
      {picking && (phone ? sheet : list)}
    </>
  )
}
