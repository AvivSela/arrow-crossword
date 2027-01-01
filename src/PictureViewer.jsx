// @ts-check
import { useEffect, useRef } from 'react'
import { imageUrl } from './boardImages'

// A picture definition, large, over the page. `description` (optional) is shown under it; `alt` is that or a
// general name.
/**
 * @param {{
 *   t: import('./types.js').SiteCopy,
 *   image: string,
 *   description?: string,
 *   alt: string,
 *   onClose: () => void,
 * }} props
 */
export default function PictureViewer({ t, image, description, alt, onClose }) {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null))
  const closeRef = useRef(/** @type {HTMLButtonElement | null} */ (null))

  // As in SolvedOverlay: browsers without showModal (Safari before 15.4) get the card without the inert background.
  useEffect(() => {
    const dialog = /** @type {HTMLDialogElement} */ (dialogRef.current) // set before effects run
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else {
      dialog.setAttribute('open', '')
    }
    ;/** @type {HTMLButtonElement} */ (closeRef.current).focus()
    return () => {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label={alt}
      className="sv-overlay"
      // Escape: handled here, so it also works without native dialogs.
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onClose()
      }}
      // A close the browser makes itself (the Android back gesture).
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="sv-menu sv-card sv-viewer">
        <img className="sv-viewer__img" src={imageUrl(image)} alt={alt} />
        {/* Hidden from screen readers: the picture's alt already says it. */}
        {description && (
          <p className="sv-viewer__desc" dir="rtl" lang="he" aria-hidden="true">
            {description}
          </p>
        )}
        <button type="button" ref={closeRef} onClick={onClose} className="sv-btn">
          {t.solver.close}
        </button>
      </div>
    </dialog>
  )
}
