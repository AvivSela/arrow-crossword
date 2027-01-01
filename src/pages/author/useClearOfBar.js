// @ts-check
// Keeps the focused control from under a bar fixed to the top or bottom of the screen: by scroll padding, and by
// scrolling the overlap away when the bar opens, its message changes or focus moves. `--au-clear-top` (or `-bottom`)
// on `.au-editor` holds the space kept clear. A bar with a null `message` opens without scrolling, and a change of
// `under` (what the bar sits on) only re-measures.

import { useEffect, useRef } from 'react'

const RING = 8

/**
 * @param {Element | null | undefined} bar
 * @param {'top' | 'bottom'} edge
 * @param {string | null} message
 * @param {Element | null} [under]
 */
export function useClearOfBar(bar, edge, message, under) {
  const said = useRef(/** @type {{ bar?: Element, message?: string | null }} */ ({}))
  useEffect(() => {
    // The effect also runs as the bar goes, when `message` changes with it: the old element is out of the page by then.
    if (!bar?.isConnected) return
    const page = document.documentElement
    const editor = /** @type {HTMLElement} */ (bar.closest('.au-editor'))
    const atTop = edge === 'top'
    // The bar's inner edge, plus room for a focus ring: what is past it, towards the screen's edge, is covered.
    const limit = () => bar.getBoundingClientRect()[atTop ? 'bottom' : 'top'] + (atTop ? RING : -RING)
    const space = `${atTop ? limit() : window.innerHeight - limit()}px`
    page.style.setProperty(`scroll-padding-${edge}`, space)
    editor.style.setProperty(`--au-clear-${edge}`, space)

    /** @param {Element} control */
    function clear(control) {
      // A dialog is in the top layer, above the bar. A bar can leave the page before this listener does (focus moved by
      // the same render), and then measures as nothing.
      if (!(/** @type {Element} */ (bar).isConnected)) return
      if (control === document.body || /** @type {Element} */ (bar).contains(control) || control.closest('dialog'))
        return
      const { top, bottom } = control.getBoundingClientRect()
      const overlap = atTop ? top - limit() : bottom - limit()
      // One already scrolled right off screen is left there.
      const onScreen = atTop ? bottom > 0 : top < window.innerHeight
      if (onScreen && (atTop ? overlap < 0 : overlap > 0)) window.scrollBy({ top: overlap, behavior: 'instant' })
    }

    // A mouse press focuses before the click: scrolling then would move the control from under the pointer.
    let pressed = false
    let waiting = /** @type {Element | null} */ (null)
    let frame = 0
    const down = (/** @type {PointerEvent} */ ev) => {
      pressed = ev.pointerType === 'mouse'
    }
    const up = () => {
      pressed = false
      const control = waiting
      waiting = null
      if (control) frame = requestAnimationFrame(() => clear(control))
    }
    const focus = (/** @type {FocusEvent} */ ev) => {
      if (pressed) waiting = /** @type {Element} */ (ev.target)
      else clear(/** @type {Element} */ (ev.target))
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', up, true)
    document.addEventListener('focusin', focus)
    // The bottom bar opens on an edit, so whatever has focus is cleared. The top one also opens as the author
    // scrolls: only a field being typed in, as pulling the page back to a button that merely kept focus would fight
    // the scroll.
    const active = document.activeElement
    const news = message !== null && (said.current.bar !== bar || said.current.message !== message)
    said.current = { bar, message }
    if (news && active && (!atTop || active.matches('input, textarea, select'))) clear(active)

    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', up, true)
      document.removeEventListener('focusin', focus)
      page.style.removeProperty(`scroll-padding-${edge}`)
      editor.style.removeProperty(`--au-clear-${edge}`)
    }
  }, [bar, edge, message, under])
}
