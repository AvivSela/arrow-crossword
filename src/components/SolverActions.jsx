// @ts-check
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** @import { SiteCopy } from '../types.js' */

/** @typedef {'cell' | 'word'} RevealScope */
/** @typedef {null | 'check' | 'reveal' | { reveal: RevealScope }} Menu null: closed; an object awaits confirm */

// A menu item closes or changes the popover, so a double-click's second press would hit the grid or an unread
// button: swallow a quick press on the same spot. Not mousedown, which the grid cancels to keep the keyboard open.
/** @param {Pick<import('react').MouseEvent, 'detail' | 'clientX' | 'clientY'>} press */
function swallowSecondPress({ detail, clientX, clientY }) {
  if (detail === 0) return // from the keyboard
  const types = ['pointerdown', 'click', 'keydown']
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  const stop = () => types.forEach((type) => window.removeEventListener(type, swallow, true))
  const swallow = (/** @type {Event} */ e) => {
    // A key, or a press elsewhere (a trigger is never under the popover): the player has moved on.
    const elsewhere =
      e.type === 'keydown' ||
      // Not a keydown here, so the other two types: mouse events.
      Math.hypot(/** @type {MouseEvent} */ (e).clientX - clientX, /** @type {MouseEvent} */ (e).clientY - clientY) >
        30 ||
      /** @type {Element} */ (e.target).closest('.sv-cluebar > button')
    if (elsewhere) return stop()
    e.stopPropagation()
    e.preventDefault()
    // A press that began in time is swallowed whole, however late it is released.
    clearTimeout(timer)
    if (e.type === 'click') timer = setTimeout(stop, 500)
  }
  types.forEach((type) => window.addEventListener(type, swallow, true))
  timer = setTimeout(stop, 500)
}

// The popover's drop shadow (--shadow).
const SHADOW = 4

// The Check / Reveal buttons and their popover, in the sticky clue bar. Props in, no Supabase calls: the page
// owns the handlers that act on the cursor cell or active word. A fragment, so the bar lays the buttons out.
/**
 * @param {{
 *   t: SiteCopy,
 *   solved: boolean,
 *   hasActive: boolean,
 *   onCheck: (scope: RevealScope | 'board') => void,
 *   onReveal: (scope: RevealScope) => void,
 *   othersPresent: boolean,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function SolverActions({ t, solved, hasActive, onCheck, onReveal, othersPresent, keepFocus }) {
  const [menu, setMenu] = useState(/** @type {Menu} */ (null))
  const s = t.solver
  const triggers = useRef(/** @type {Partial<Record<'check' | 'reveal', HTMLButtonElement | null>>} */ ({}))
  const popover = useRef(/** @type {HTMLDivElement | null} */ (null))
  const isOpen = menu !== null && !solved && hasActive

  // The popover opens below the whole bar, so it never covers the clue; sideways it is centred on the button
  // that opened it and kept within the bar. Every render: its text, and so its width, can change while open.
  useLayoutEffect(() => {
    if (!isOpen) return
    const place = () => {
      const el = /** @type {HTMLDivElement} */ (popover.current)
      // Both buttons are mounted whenever the popover is.
      const button = /** @type {HTMLButtonElement} */ (triggers.current[menu === 'check' ? 'check' : 'reveal'])
      const centred = button.offsetLeft + (button.offsetWidth - el.offsetWidth) / 2
      const max = /** @type {Element} */ (el.offsetParent).clientWidth - el.offsetWidth
      el.style.left = `${Math.max(0, Math.min(centred, max))}px`
    }
    place()
    window.addEventListener('resize', place)
    // The overview map comes and goes without a render here, and moves the buttons along their row.
    const observer = new MutationObserver(place)
    observer.observe(/** @type {Element} */ (/** @type {HTMLDivElement} */ (popover.current).offsetParent), {
      childList: true,
      subtree: true,
    })
    return () => {
      window.removeEventListener('resize', place)
      observer.disconnect()
    }
  })

  // On a short screen the menu can open below the edge, so its tap seems to do nothing: scroll by what is cut off,
  // at most until the bar sticks (past that only the board moves). Only as the menu opens or changes.
  useLayoutEffect(() => {
    if (!isOpen) return
    const vv = window.visualViewport
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight
    const below = /** @type {HTMLDivElement} */ (popover.current).getBoundingClientRect().bottom + SHADOW - bottom
    const bar = /** @type {Element} */ (/** @type {HTMLDivElement} */ (popover.current).offsetParent)
    const travel = bar.getBoundingClientRect().top - (parseFloat(getComputedStyle(bar).top) || 0)
    const by = Math.min(below, travel)
    if (by > 0) window.scrollBy({ top: by, behavior: 'instant' })
  }, [isOpen, menu])

  // Escape closes the menu and puts focus back on the button that opened it; a press outside closes it.
  useEffect(() => {
    if (!isOpen) return
    const name = menu === 'check' ? 'check' : 'reveal'
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setMenu(null)
      triggers.current[name]?.focus()
    }
    const onPointer = (/** @type {PointerEvent} */ e) => {
      const inside =
        popover.current?.contains(/** @type {Node} */ (e.target)) ||
        triggers.current[name]?.contains(/** @type {Node} */ (e.target))
      if (!inside) setMenu(null)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [isOpen, menu])

  return (
    <>
      {
        /** @type {const} */ (['check', 'reveal']).map((name) => (
          <button
            key={name}
            // The cast: React ignores what a ref callback returns unless it is a function.
            ref={/** @type {(el: HTMLButtonElement | null) => void} */ ((el) => (triggers.current[name] = el))}
            type="button"
            onMouseDown={keepFocus}
            onClick={() => setMenu((m) => (m === name ? null : name))}
            disabled={solved || !hasActive}
            // Prettier would drop the parentheses the cast needs.
            // prettier-ignore
            aria-expanded={menu === name || ((/** @type {{ reveal?: RevealScope } | null} */ (menu))?.reveal != null && name === 'reveal')}
            className={`sv-btn sv-cluebar-${name}`}
          >
            {s[name]}
          </button>
        ))
      }
      {menu && !solved && hasActive && (
        <div
          ref={popover}
          role="group"
          aria-label={menu === 'check' ? s.check : s.reveal}
          className="sv-menu sv-popover"
          dir={t.dir}
          onClickCapture={swallowSecondPress}
        >
          {menu === 'check' && (
            <>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('cell')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.cell}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('word')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.word}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('board')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.wholeBoard}
              </button>
            </>
          )}
          {menu === 'reveal' && (
            <>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setMenu({ reveal: 'cell' })}
                className="sv-btn"
              >
                {s.cell}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setMenu({ reveal: 'word' })}
                className="sv-btn"
              >
                {s.word}
              </button>
            </>
          )}
          {
            /** @type {{ reveal?: RevealScope }} */ (menu).reveal && (
              <>
                <span>
                  {
                    (othersPresent ? s.confirmRevealAll : s.confirmReveal)[
                      /** @type {{ reveal: RevealScope }} */ (menu).reveal
                    ]
                  }
                </span>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => {
                    onReveal(/** @type {{ reveal: RevealScope }} */ (menu).reveal)
                    setMenu(null)
                  }}
                  className="sv-btn sv-btn--danger"
                >
                  {s.revealConfirm}
                </button>
                <button type="button" onMouseDown={keepFocus} onClick={() => setMenu(null)} className="sv-btn">
                  {s.cancel}
                </button>
              </>
            )
          }
        </div>
      )}
    </>
  )
}
