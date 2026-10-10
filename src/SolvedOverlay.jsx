import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

const button = { fontSize: 16, padding: '10px 16px', width: '100%', boxSizing: 'border-box', textAlign: 'center', textDecoration: 'none', cursor: 'pointer' }

export default function SolvedOverlay({ onViewGrid, onPlayAgain, playingAgain, playAgainFailed }) {
  const firstRef = useRef(null)

  useEffect(() => {
    firstRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onViewGrid()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onViewGrid])

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 10 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="solved-title" dir="rtl" style={{ background: '#fff', borderRadius: 8, padding: 24, width: 'min(100%, 320px)', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
        <h2 id="solved-title" style={{ margin: 0 }}>פתרתם!</h2>
        <button ref={firstRef} onClick={onViewGrid} style={button}>הצג את הלוח</button>
        <button onClick={onPlayAgain} disabled={playingAgain} style={button}>{playingAgain ? 'מתחילים…' : 'שחקו שוב'}</button>
        <Link to="/" style={{ ...button, border: '1px solid #767676', borderRadius: 2, background: '#efefef', color: '#000' }}>חזרה לחידות</Link>
        {playAgainFailed && <p style={{ margin: 0 }}>Couldn't start a session. Try again.</p>}
      </div>
    </div>
  )
}
