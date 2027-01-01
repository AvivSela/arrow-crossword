// @ts-check
// Where the board editor puts focus and what it scrolls: the clue fields, the "Undo" and "Other clue" buttons, the
// grid's cells (with the flash of a clue picked from the validation list), the side column and the upload status.
// `root` is the editor, `side` its side column. The order of the effects matters: keep it.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EDITOR_ZOOM_STORAGE_KEY } from '../../zoomLevels'
import { useZoomLevel } from '../../useZoomLevel'
import { useFieldAbovePath } from './useFieldAbovePath'

/** @import { Draft, Placement, Pos } from '../../types.js' */
/** @import { UploadMessage } from './usePictureUpload.js' */

/** @typedef {{ cell: Pos, n: number }} Flash */

// As long as the flash's animation in author.css.
const FLASH_MS = 1500

/**
 * @typedef {{
 *   draft: Draft,
 *   sel: number | null,
 *   selected: Placement | null,
 *   uploading: boolean,
 *   message: UploadMessage | null,
 * }} EditorFocusOptions
 */

/** @param {EditorFocusOptions} options */
export function useEditorFocus({ draft, sel, selected, uploading, message }) {
  const root = useRef(/** @type {HTMLDivElement | null} */ (null))
  const cellAt = (/** @type {Pos} */ { r, c }) =>
    /** @type {HTMLElement | null} */ (
      /** @type {HTMLDivElement} */ (root.current).querySelector(`[data-cell="${r}-${c}"]`)
    )

  // A button at the bottom edge has no room under it for the status. Only a change scrolls: the status also
  // remounts with the form on every selection.
  const lastStatus = useRef({ uploading, message })
  useEffect(() => {
    const last = lastStatus.current
    lastStatus.current = { uploading, message }
    if ((uploading && !last.uploading) || (message && message !== last.message))
      /** @type {HTMLDivElement} */ (root.current).querySelector('.au-upload')?.scrollIntoView({ block: 'nearest' })
  }, [uploading, message])

  // In two columns the side column scrolls by itself (author.css), and may be down at the error list: a clue picked
  // there or in the grid shows its form, at the top. On the pick, as the clue may be selected already.
  const side = useRef(/** @type {HTMLDivElement | null} */ (null))
  const showForm = () => {
    ;/** @type {HTMLDivElement} */ (side.current).scrollTop = 0
  }

  const revealPath = useFieldAbovePath(() => {
    // A field has focus only in the open form, which has a selected clue.
    const cells =
      /** @type {Placement} */ (selected).path.length > 0
        ? /** @type {Placement} */ (selected).path
        : [/** @type {Placement} */ (selected).clueCellPos]
    // A clue cell outside the grid has no element.
    return /** @type {HTMLElement[]} */ (cells.map(cellAt).filter(Boolean))
  })

  // The cell of a clue picked from the validation list is scrolled to, focused and flashed. `n` replays the flash, and
  // the effect runs even when the clue was already selected.
  const [flash, setFlash] = useState(/** @type {Flash | null} */ (null))
  const flashAt = (/** @type {Pos} */ cell) => setFlash((last) => ({ cell, n: (last?.n ?? 0) + 1 }))
  useEffect(() => {
    if (!flash) return
    // A clue cell outside the grid has no element: the clue is only selected.
    const el = cellAt(flash.cell)
    el?.focus({ preventScroll: true })
    // `inline` covers wide boards, which scroll sideways.
    el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const timer = setTimeout(() => setFlash(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])

  const [zoom, setZoom] = useZoomLevel(EDITOR_ZOOM_STORAGE_KEY)
  // The grid changes size under the author: keep the selected clue's cell in view.
  const lastZoom = useRef(zoom)
  useLayoutEffect(() => {
    if (lastZoom.current === zoom) return
    lastZoom.current = zoom
    if (selected) cellAt(selected.clueCellPos)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a zoom change scrolls
  }, [zoom])

  // After adding a clue, taking a pick back or F2, move focus to its first field (a picture clue has only the answer)
  // so the author can type at once.
  const clueInput = useRef(/** @type {HTMLInputElement | null} */ (null))
  const focusClueInput = useRef(false)
  useEffect(() => {
    if (focusClueInput.current && clueInput.current) {
      focusClueInput.current = false
      clueInput.current.focus()
    }
  }, [sel, draft])

  // "Other clue in this cell" goes with its form: focus the same button in the next one, not a field, which would
  // open a phone's keyboard. A layout effect, so that it runs before the picker's sheet opens, which then hands
  // focus back to the new button.
  const otherClueButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const focusOtherClue = useRef(false)
  useLayoutEffect(() => {
    if (!focusOtherClue.current) return
    focusOtherClue.current = false
    otherClueButton.current?.focus({ preventScroll: true })
  }, [sel])

  // Deleting removes the button that had focus: move it to the one that brings the clue back.
  const undoButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const focusUndo = useRef(false)
  useEffect(() => {
    if (focusUndo.current && undoButton.current) {
      focusUndo.current = false
      undoButton.current.focus()
    }
  }, [draft])

  return {
    refs: { root, side, clueInput, otherClueButton, undoButton },
    flash,
    zoom,
    setZoom,
    revealPath,
    flashAt,
    showForm,
    focusCell: (/** @type {Pos} */ pos) => cellAt(pos)?.focus(),
    revealCell: (/** @type {Pos} */ pos) => cellAt(pos)?.scrollIntoView({ block: 'nearest', behavior: 'instant' }),
    focusInput: () => /** @type {HTMLInputElement} */ (clueInput.current).focus(),
    // The next three focus once the change that is being made has rendered.
    focusInputNext: () => {
      focusClueInput.current = true
    },
    focusOtherClueNext: () => {
      focusOtherClue.current = true
    },
    focusUndoNext: () => {
      focusUndo.current = true
    },
  }
}

/** @typedef {ReturnType<typeof useEditorFocus>} EditorFocus */
