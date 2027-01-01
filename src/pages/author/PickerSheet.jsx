// @ts-check
// The picker on phones: a modal sheet docked at the bottom. It is mounted only while open. Every way out goes
// through dialog.close(), which hands focus back to where it was, and ends in `onClose`.

import { useEffect } from 'react'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/**
 * @param {{
 *   dialogRef: import('react').RefObject<HTMLDialogElement | null>,
 *   onClose: () => void,
 *   children: import('react').ReactNode,
 * }} props
 */
export default function PickerSheet({ dialogRef, onClose, children }) {
  const a = useAuthorCopy().form
  // The close button comes first, so showModal focuses it and no on-screen keyboard covers the list.
  useEffect(() => {
    if (!(/** @type {HTMLDialogElement} */ (dialogRef.current).open))
      /** @type {HTMLDialogElement} */ (dialogRef.current).showModal()
  }, [dialogRef])
  const close = () => /** @type {HTMLDialogElement} */ (dialogRef.current).close()
  return (
    // A click on the dialog itself is a click on the backdrop: the content covers the rest of it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      aria-label={a.pick}
      className="au-sheet"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && close()}
      // Handled here so that a filled search box does not take the first press to clear itself.
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        close()
      }}
    >
      <div className="au-sheet__body">
        <button type="button" onClick={close} className={BTN_GHOST}>
          {a.closePicker}
        </button>
        {children}
      </div>
    </dialog>
  )
}
