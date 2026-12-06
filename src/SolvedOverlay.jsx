import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

export default function SolvedOverlay({ t, onViewGrid, onPlayAgain, playingAgain, playAgainFailed }) {
  const s = t.solver
  const firstRef = useRef(null)

  // On opening only: the page re-renders while it is open, and the player may have moved on.
  useEffect(() => {
    firstRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onViewGrid()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onViewGrid])

  return (
    <div className="sv-overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="solved-title" className="sv-menu sv-card">
        <span className="sv-confetti" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <h2 id="solved-title" className="sv-stamp">
          {s.solved}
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
        {playAgainFailed && <p style={{ margin: 0 }}>{t.board.startFailed}</p>}
      </div>
    </div>
  )
}
