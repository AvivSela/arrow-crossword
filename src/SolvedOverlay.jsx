import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

export default function SolvedOverlay({ onViewGrid, onPlayAgain, playingAgain, playAgainFailed }) {
  const firstRef = useRef(null)

  useEffect(() => {
    firstRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onViewGrid()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onViewGrid])

  return (
    <div className="sv-overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="solved-title" dir="rtl" className="sv-menu sv-card">
        <span className="sv-confetti" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <h2 id="solved-title" className="sv-stamp">
          פתרתם!
        </h2>
        <button ref={firstRef} onClick={onViewGrid} className="sv-btn">
          הצג את הלוח
        </button>
        <button onClick={onPlayAgain} disabled={playingAgain} className="sv-btn sv-btn--primary">
          {playingAgain ? 'מתחילים…' : 'שחקו שוב'}
        </button>
        <Link to="/play" className="sv-btn">
          חזרה לחידות
        </Link>
        {playAgainFailed && <p style={{ margin: 0 }}>Couldn't start a session. Try again.</p>}
      </div>
    </div>
  )
}
