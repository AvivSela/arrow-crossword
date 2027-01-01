// The fields and the picker are one area: the pair is saved when focus leaves all of it, so that moving around
// inside it does not save half-typed text.

import { useEffect, useRef } from 'react'

export function useLeaveArea({ onCommit, onFieldFocus }) {
  const area = useRef(null)
  const holdsFocus = useRef(false)
  const deleteButton = useRef(null)
  const leaveArea = () => {
    holdsFocus.current = false
    onCommit()
  }
  // A focused element that a render removes (the picker, when the layout switches) fires no blur here.
  useEffect(() => {
    if (holdsFocus.current && !area.current.contains(document.activeElement)) leaveArea()
  })
  // Pressing anything here but an input must not move focus out of the area.
  const onMouseDown = (e) => e.target.tagName !== 'INPUT' && e.preventDefault()
  const onFocus = (e) => {
    holdsFocus.current = true
    // Not the picker's search box, which has its own list to show.
    if (e.target.tagName === 'INPUT' && e.target.type !== 'search') onFieldFocus(e.target)
  }
  const onBlur = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return
    // A clue about to be deleted is not saved on the way out.
    if (e.relatedTarget && e.relatedTarget === deleteButton.current) holdsFocus.current = false
    else leaveArea()
  }
  return { area, deleteButton, onMouseDown, onFocus, onBlur }
}
