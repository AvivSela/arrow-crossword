// @ts-check
// The fields and the picker are one area: the pair is saved when focus leaves all of it, so that moving around
// inside it does not save half-typed text.

import { useEffect, useRef } from 'react'

/** @param {Pick<import('./ClueForm').ClueFormProps, 'onCommit' | 'onFieldFocus'>} handlers */
export function useLeaveArea({ onCommit, onFieldFocus }) {
  const area = useRef(/** @type {HTMLDivElement | null} */ (null))
  const holdsFocus = useRef(false)
  const deleteButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const leaveArea = () => {
    holdsFocus.current = false
    onCommit()
  }
  // A focused element that a render removes (the picker, when the layout switches) fires no blur here.
  useEffect(() => {
    // Focus is held only once the area has mounted.
    if (holdsFocus.current && !(/** @type {HTMLDivElement} */ (area.current).contains(document.activeElement)))
      leaveArea()
  })
  // Pressing anything here but an input must not move focus out of the area.
  const onMouseDown = (/** @type {import('react').MouseEvent} */ e) =>
    /** @type {Element} */ (e.target).tagName !== 'INPUT' && e.preventDefault()
  const onFocus = (/** @type {import('react').FocusEvent} */ e) => {
    holdsFocus.current = true
    // Not the picker's search box, which has its own list to show.
    // `type` is read, and the element passed on, only once `tagName` says it is an input.
    if (
      /** @type {Element} */ (e.target).tagName === 'INPUT' &&
      /** @type {HTMLInputElement} */ (e.target).type !== 'search'
    )
      onFieldFocus(/** @type {HTMLInputElement} */ (e.target))
  }
  const onBlur = (/** @type {import('react').FocusEvent} */ e) => {
    if (e.currentTarget.contains(/** @type {Node | null} */ (e.relatedTarget))) return
    // A clue about to be deleted is not saved on the way out.
    if (e.relatedTarget && e.relatedTarget === deleteButton.current) holdsFocus.current = false
    else leaveArea()
  }
  return { area, deleteButton, onMouseDown, onFocus, onBlur }
}
