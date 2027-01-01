// @ts-check
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react'

/** @import { SiteCopy } from '../types.js' */
/** @import { Notice } from '../writerState.js' */
/** @import { Lost } from '../writeReads.js' */

/** @typedef {(e: import('react').MouseEvent) => void} KeepFocus */

// A notice's copy key in `t.solver`.
/** @type {Record<Notice, 'syncRejected' | 'syncOverwritten' | 'syncFinished' | 'checkFailed' | 'finishRejected'>} */
const TEXT = {
  rejected: 'syncRejected',
  overwritten: 'syncOverwritten',
  finished: 'syncFinished',
  checkFailed: 'checkFailed',
  finishRejected: 'finishRejected',
}

// How many lost letters are named before the rest are only counted.
const LISTED = 3

// Which letters a friend's change replaced, and where; `onGoTo` puts the cursor there.
/**
 * @param {{ s: SiteCopy['solver'], lost: Lost[], onGoTo?: (key: string) => void, keepFocus: KeepFocus }} props
 */
function LostList({ s, lost, onGoTo, keepFocus }) {
  const id = useId()
  const more = lost.length - LISTED
  return (
    <ul className="sv-lost">
      {lost.slice(-LISTED).map(({ key, letter, pencil }) => {
        const [row, col] = key.split(',').map((n) => Number(n) + 1)
        return (
          <li key={key}>
            <span id={`${id}-${key}`}>{s.lostLetter(letter, pencil, row, col)}</span>
            {onGoTo && (
              <button
                type="button"
                aria-describedby={`${id}-${key}`}
                onMouseDown={keepFocus}
                onClick={() => onGoTo(key)}
                className="sv-btn"
              >
                {s.goToCell}
              </button>
            )}
          </li>
        )
      })}
      {more > 0 && <li>{s.lostMore(more)}</li>}
    </ul>
  )
}

const GAP = 4

// Puts the strip clear of the cursor's square: under the clue bar, else below the square, else cut short on the
// side with more room. With `overBar`, a note too tall for either side covers the bar: a few pixels say nothing.
function placeClear(/** @type {HTMLElement} */ box, /** @type {boolean} */ overBar) {
  const at = box.scrollTop
  box.style.marginTop = box.style.maxHeight = ''
  const cell = document.querySelector('.sv-grid .is-cursor')?.getBoundingClientRect()
  if (!cell) return
  const strip = box.getBoundingClientRect()
  const overlaps =
    cell.bottom > strip.top && cell.top < strip.bottom && cell.right > strip.left && cell.left < strip.right
  if (overlaps) {
    const vv = window.visualViewport
    const above = cell.top - strip.top - GAP
    const below = (vv ? vv.offsetTop + vv.height : window.innerHeight) - cell.bottom - GAP
    if (overBar && Math.max(above, below) < strip.height) {
      box.style.marginTop = `${/** @type {Element} */ (box.offsetParent).getBoundingClientRect().top - strip.top}px`
    } else if (below >= strip.height || below >= above) {
      box.style.marginTop = `${cell.bottom - strip.top + GAP}px`
      if (below < strip.height) box.style.maxHeight = `${Math.max(below, 0)}px`
    } else box.style.maxHeight = `${above}px`
  }
  box.scrollTop = at
}

// The strip hangs over the top of the grid, so it is placed again whenever it or the cursor may have moved.
function useClearOfCursor(overBar = false) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null))
  // Every render: the cursor and the text can change.
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const place = () => placeClear(box, overBar)
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let settled
    // Only once scrolling stops, so the buttons do not move under a finger. The strip's own scroll moves nothing.
    const onScroll = (/** @type {Event} */ e) => {
      if (box.contains(/** @type {Node} */ (e.target))) return
      clearTimeout(settled)
      settled = setTimeout(place, 150)
    }
    place()
    // The overview map comes and goes without a render here, and changes the clue bar's height.
    const observer = new ResizeObserver(place)
    observer.observe(/** @type {Element} */ (box.offsetParent)) // the strip is positioned in the bar
    window.addEventListener('scroll', onScroll, { capture: true, passive: true }) // capture: the grid's own too
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      clearTimeout(settled)
      observer.disconnect()
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
    }
  })
  return ref
}

// Placed like the strip below, so it moves off the cursor's square. Always mounted, so screen readers announce
// the text when it appears.
/** @param {{ t: SiteCopy, revealed: boolean, wrongKeyboard: boolean }} props */
export function HangingNotice({ t, revealed, wrongKeyboard }) {
  const box = useClearOfCursor(true)
  return (
    <p ref={box} role="status" aria-live="polite" aria-atomic="false" className="sv-hanging" dir={t.dir}>
      {revealed && <span>{t.solver.revealedByOther}</span>}
      {wrongKeyboard && <span className="sv-hanging-warn">{t.solver.wrongKeyboard}</span>}
    </p>
  )
}

// What could not be saved: a warning while saves are failing, and notices that stay until closed.
// A hidden status says once that everything is saved when the warning goes away.
/**
 * @param {{
 *   t: SiteCopy,
 *   warning: boolean,
 *   throttled: boolean,
 *   notices: Notice[],
 *   lost: Lost[],
 *   onDismiss: (notice: Notice) => void,
 *   onGoTo: (key: string) => void,
 *   solved: boolean,
 *   keepFocus: KeepFocus,
 * }} props
 */
export function SyncNotice({ t, warning, throttled, notices, lost, onDismiss, onGoTo, solved, keepFocus }) {
  const s = t.solver
  const [wasWarned, setWasWarned] = useState(false)
  const [saved, setSaved] = useState(false)
  const box = useClearOfCursor()
  if (warning !== wasWarned) {
    setWasWarned(warning)
    setSaved(wasWarned && !warning)
  }
  return (
    <>
      <p role="status" className="lp-sr">
        {saved && notices.length === 0 ? s.syncSaved : ''}
      </p>
      {(warning || notices.length > 0) && (
        <div ref={box} role="alert" className="sv-warning" dir={t.dir}>
          {warning && (
            <p>
              <span aria-hidden="true">⚠</span> {throttled ? s.syncThrottled : s.syncError}
            </p>
          )}
          {notices.map((notice) => (
            <Fragment key={notice}>
              <p className="sv-notice">
                <span>{notice === 'overwritten' && lost.length > 1 ? s.syncOverwrittenMany : s[TEXT[notice]]}</span>
                <button type="button" onMouseDown={keepFocus} onClick={() => onDismiss(notice)} className="sv-btn">
                  {s.dismiss}
                </button>
              </p>
              {notice === 'overwritten' && (
                <LostList s={s} lost={lost} onGoTo={solved ? undefined : onGoTo} keepFocus={keepFocus} />
              )}
            </Fragment>
          ))}
        </div>
      )}
    </>
  )
}
