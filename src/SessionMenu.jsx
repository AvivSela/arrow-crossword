// @ts-check
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStartSession } from './sessions'

/** @import { SiteCopy } from './types.js' */

/** @param {{ t: SiteCopy, boardId: string | undefined, sessionId: string, solved: boolean }} props */
export default function SessionMenu({ t, boardId, sessionId, solved }) {
  const s = t.solver
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const rootRef = useRef(/** @type {HTMLDivElement | null} */ (null))
  const triggerRef = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const confirmRef = useRef(/** @type {HTMLButtonElement | null} */ (null))
  // From a finished game it is "Play again" (ADR 0063): the way there once the solved dialog is gone.
  const { start, starting, failed } = useStartSession(boardId, undefined, solved ? sessionId : undefined)

  /** @param {boolean} [refocus] */
  const close = (refocus) => {
    setOpen(false)
    setConfirming(false)
    // The focused element is about to unmount; keep keyboard users on the trigger.
    if (refocus) triggerRef.current?.focus()
  }

  // The warning replaces the item that had focus, so move focus to its first button.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus()
  }, [confirming])

  useEffect(() => {
    if (!open) return
    const onKey = (/** @type {KeyboardEvent} */ e) => e.key === 'Escape' && !e.defaultPrevented && close(true)
    const onPointer = (/** @type {PointerEvent} */ e) =>
      !rootRef.current?.contains(/** @type {Node} */ (e.target)) && close()
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  // Solved sessions have nothing to lose, so skip the warning.
  const onNewSession = () => (solved ? start() : setConfirming(true))

  return (
    <div ref={rootRef} className="sv-menu-root">
      <button
        ref={triggerRef}
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={s.menu}
        aria-expanded={open}
        className="sv-btn"
      >
        ⋯
      </button>
      {open && (
        <div className="sv-menu sv-dropdown">
          {confirming ? (
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: 0 }}>{s.leaveWarning}</p>
              <button ref={confirmRef} onClick={start} disabled={starting} className="sv-btn">
                {starting ? t.board.starting : t.board.start}
              </button>
              <button onClick={() => close(true)} disabled={starting} className="sv-btn">
                {s.cancel}
              </button>
            </div>
          ) : (
            <>
              <button onClick={onNewSession} disabled={starting} className="sv-menuitem">
                {starting ? t.board.starting : s.newOnBoard}
              </button>
              <Link to="/play" className="sv-menuitem">
                {s.toList}
              </Link>
            </>
          )}
          {failed && <p style={{ margin: 0, padding: '0 12px 12px' }}>{t.board[failed]}</p>}
        </div>
      )}
    </div>
  )
}
