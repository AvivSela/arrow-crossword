import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStartSession } from './sessions'

export default function SessionMenu({ t, boardId, solved }) {
  const s = t.solver
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const rootRef = useRef(null)
  const { start, starting, failed } = useStartSession(boardId)

  const close = () => {
    setOpen(false)
    setConfirming(false)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && close()
    const onPointer = (e) => !rootRef.current?.contains(e.target) && close()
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
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={s.menu}
        aria-haspopup="menu"
        aria-expanded={open}
        className="sv-btn"
      >
        ⋯
      </button>
      {open && (
        <div role="menu" className="sv-menu sv-dropdown">
          {confirming ? (
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: 0 }}>{s.leaveWarning}</p>
              <button onClick={start} disabled={starting} className="sv-btn">
                {starting ? t.board.starting : t.board.start}
              </button>
              <button onClick={() => setConfirming(false)} disabled={starting} className="sv-btn">
                {s.cancel}
              </button>
            </div>
          ) : (
            <>
              <button role="menuitem" onClick={onNewSession} disabled={starting} className="sv-menuitem">
                {starting ? t.board.starting : s.newOnBoard}
              </button>
              <Link role="menuitem" to="/play" className="sv-menuitem">
                {s.toList}
              </Link>
            </>
          )}
          {failed && <p style={{ margin: 0, padding: '0 12px 12px' }}>{t.board.startFailed}</p>}
        </div>
      )}
    </div>
  )
}
