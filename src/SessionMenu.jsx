import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStartSession } from './sessions'

const item = { display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 12px', boxSizing: 'border-box', width: '100%', fontSize: 16, textAlign: 'start', color: 'inherit', textDecoration: 'none', background: 'none', border: 'none', cursor: 'pointer' }

export default function SessionMenu({ boardId, solved }) {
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
    <div ref={rootRef}>
      <button
        onClick={() => (open ? close() : setOpen(true))}
        aria-label="תפריט"
        aria-haspopup="menu"
        aria-expanded={open}
        style={{ fontSize: 20, minWidth: 44, minHeight: 44 }}
      >
        ⋯
      </button>
      {open && (
        <div role="menu" dir="rtl" style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', marginTop: 4, width: 260, maxWidth: 'calc(100vw - 16px)', background: '#fff', border: '1px solid #1a1a1a', borderRadius: 4, zIndex: 5, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}>
          {confirming ? (
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: 0 }}>הקישור הנוכחי ימשיך לעבוד, אבל חברים שנמצאים בו לא יעברו למשחק החדש.</p>
              <button onClick={start} disabled={starting} style={{ ...item, justifyContent: 'center', border: '1px solid #1a1a1a', borderRadius: 4, fontWeight: 700 }}>
                {starting ? 'מתחילים…' : 'התחל משחק חדש'}
              </button>
              <button onClick={() => setConfirming(false)} disabled={starting} style={{ ...item, justifyContent: 'center' }}>ביטול</button>
            </div>
          ) : (
            <>
              <button role="menuitem" onClick={onNewSession} disabled={starting} style={item}>
                {starting ? 'מתחילים…' : 'משחק חדש בלוח הזה'}
              </button>
              <Link role="menuitem" to="/" style={item}>חזרה לחידות</Link>
            </>
          )}
          {failed && <p style={{ margin: 0, padding: '0 12px 12px' }}>Couldn't start a session. Try again.</p>}
        </div>
      )}
    </div>
  )
}
