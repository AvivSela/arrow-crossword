// @ts-check
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

/** @import { SiteCopy } from './types.js' */
/** @import { StartSession } from './sessions.js' */

/**
 * @param {{
 *   t: SiteCopy,
 *   usedReveal: boolean,
 *   onViewGrid: () => void,
 *   onPlayAgain: StartSession['start'],
 *   playingAgain: boolean,
 *   playAgainFailed: StartSession['failed'],
 * }} props
 */
export default function SolvedOverlay({ t, usedReveal, onViewGrid, onPlayAgain, playingAgain, playAgainFailed }) {
  const s = t.solver
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null))
  const firstRef = useRef(/** @type {HTMLButtonElement | null} */ (null))

  // On opening only: the page re-renders while it is open, and the player may have moved on.
  // showModal makes the page inert. Without it (Safari before 15.4) the fixed card still overlays the page.
  useEffect(() => {
    const dialog = /** @type {HTMLDialogElement} */ (dialogRef.current)
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else {
      dialog.setAttribute('open', '')
    }
    firstRef.current?.focus()
    return () => {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      // close() would hand focus back to the answer input, which then loses it again when the page moves focus
      // to the "Solved!" line (a keyboard flash on phones). Let the page place focus once.
      if (document.activeElement !== document.body) /** @type {HTMLElement | null} */ (document.activeElement)?.blur()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="solved-title"
      className="sv-overlay"
      // Escape: handled here, so it also works without native dialogs, and nothing else reacts to it.
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onViewGrid()
      }}
    >
      <div className="sv-menu sv-card">
        <span className="sv-confetti" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <h2 id="solved-title" className="sv-stamp">
          {usedReveal ? s.completed : s.solved}
        </h2>
        <button ref={firstRef} onClick={onViewGrid} className="sv-btn">
          {s.viewGrid}
        </button>
        <button onClick={onPlayAgain} disabled={playingAgain} className="sv-btn sv-btn--primary">
          {playingAgain ? t.board.starting : s.playAgain}
        </button>
        <Link to="/play" className="sv-btn">
          {s.toList}
        </Link>
        {playAgainFailed && <p style={{ margin: 0 }}>{t.board[playAgainFailed]}</p>}
      </div>
    </dialog>
  )
}
