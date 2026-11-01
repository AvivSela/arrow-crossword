import { useEffect, useLayoutEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Message, NotFound } from './pages/Message'
import InviteButton from './InviteButton'
import PlayerBadge, { PlayerChips } from './PlayerBadge'
import { usePlayers } from './usePlayers'
import SolvedOverlay from './SolvedOverlay'
import SessionMenu from './SessionMenu'
import { useStartSession } from './sessions'
import { useSessionState } from './useSessionState'
import { keepFocus, useSolverCursor } from './useSolverCursor'
import { Grid } from './components/Grid'
import { SolverToolbar } from './components/SolverToolbar'
import { cx } from './cx'
import { sectionFor } from './sectionColor'
import './solver.css'

// Keyed on the URL ids so navigating to another session remounts with fresh state.
export default function SessionPage() {
  const { boardId, sessionId } = useParams()
  return <Solver key={`${boardId}:${sessionId}`} boardId={boardId} sessionId={sessionId} />
}

function Solver({ boardId, sessionId }) {
  const session = useSessionState(boardId, sessionId)
  const { status, board, filled, solved, syncError, checkKeys, revealKeys } = session
  const [pencilMode, setPencilMode] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const { start: playAgain, starting: playingAgain, failed: playAgainFailed } = useStartSession(boardId)
  const { name: myName, clientId, others, rename, notice } = usePlayers(sessionId)
  const cursor = useSolverCursor({ ...session, pencilMode })
  const { active, activePlacement, activeCell, activePathKeys, keyAt, focusInput, jumpWord } = cursor

  // Paper behind the loading and not-found screens too, not just .sv-page.
  useLayoutEffect(() => {
    document.body.classList.add('sv-body')
    return () => document.body.classList.remove('sv-body')
  }, [])

  // Window-level so Alt+P works before any cell has focus.
  useEffect(() => {
    if (solved) return
    const onKey = (e) => {
      if (e.altKey && e.code === 'KeyP' && !e.isComposing) {
        e.preventDefault()
        setPencilMode((m) => !m)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [solved])

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'no-board') return <NotFound message="This puzzle isn't available right now." />
  if (status === 'no-session') {
    return (
      <NotFound
        message="Session not found."
        action={{ to: `/b/${boardId}`, label: 'Start a new session on this puzzle' }}
      />
    )
  }

  const { rows, cols } = board
  const section = sectionFor(board)

  return (
    <div
      className={cx('sv-page', solved && 'sv-page--solved')}
      style={{ '--section': section.color, '--section-ink': section.ink, '--title-shadow': section.shadow }}
    >
      {board.title?.trim() && (
        <header className="sv-header">
          <h1 className="sv-title">{board.title}</h1>
        </header>
      )}
      <div className="sv-rule">
        <bdi dir="ltr">
          {rows}×{cols}
        </bdi>
      </div>
      <SolverToolbar
        top={
          <>
            <PlayerBadge name={myName} clientId={clientId} onRename={rename} />
            <PlayerChips others={others} />
            <InviteButton title={board.title} />
          </>
        }
        solved={solved}
        hasActive={!!activePlacement}
        pencilMode={pencilMode}
        onTogglePencil={() => {
          setPencilMode((m) => !m)
          focusInput()
        }}
        onCheck={(scope) => {
          checkKeys(cursor.scopeKeys(scope))
          focusInput()
        }}
        onReveal={(scope) => {
          revealKeys(cursor.scopeKeys(scope))
          focusInput()
        }}
        keepFocus={keepFocus}
      >
        <SessionMenu boardId={boardId} solved={solved} />
      </SolverToolbar>
      {syncError && (
        <p dir="rtl" role="alert" className="sv-warning">
          <span aria-hidden="true">⚠</span> לא הצלחנו לשמור את השינוי האחרון. בדקו את החיבור ונסו שוב.
        </p>
      )}
      {notice && (
        <p dir="rtl" role="status" style={{ margin: 0, fontSize: 14 }}>
          {notice}
        </p>
      )}
      {solved && dismissed && (
        <p dir="rtl" style={{ margin: 0, fontWeight: 700 }}>
          פתרתם! ✓
        </p>
      )}
      <div className="sv-cluebar" dir="rtl" aria-live="polite">
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => jumpWord(-1)}
          disabled={solved}
          className="sv-btn sv-cluebar-nav"
          aria-label="החידה הקודמת"
        >
          →
        </button>
        <div className="sv-cluebar-text">
          {activePlacement ? (
            <>
              <span className="sv-cluebar-count">
                {activePlacement.path.filter((_, i) => filled[keyAt(activePlacement, i)]).length}/
                {activePlacement.path.length}
              </span>
              {activePlacement.snapshot.clue}
            </>
          ) : (
            <span className="sv-cluebar-hint">לחצו על משבצת או על הגדרה כדי להתחיל</span>
          )}
        </div>
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => jumpWord(1)}
          disabled={solved}
          className="sv-btn sv-cluebar-nav"
          aria-label="החידה הבאה"
        >
          ←
        </button>
      </div>
      <div className="sv-scroll">
        <div className="sv-frame" style={{ '--cols': cols }}>
          <Grid
            board={board}
            analysis={session.analysis}
            active={active}
            activeCell={activeCell}
            activePathKeys={activePathKeys}
            filled={filled}
            pencil={session.pencil}
            checked={session.checked}
            flash={session.flash}
            onSelectPlacement={cursor.selectPlacement}
            onSelectCell={cursor.selectCell}
            keepFocus={keepFocus}
          />
          <input {...cursor.inputProps} />
        </div>
      </div>
      {solved && !dismissed && (
        <SolvedOverlay
          onViewGrid={() => setDismissed(true)}
          onPlayAgain={playAgain}
          playingAgain={playingAgain}
          playAgainFailed={playAgainFailed}
        />
      )}
    </div>
  )
}
