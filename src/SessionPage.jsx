// @ts-check
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import SiteShell from './landing/SiteShell'
import { usePlayers } from './usePlayers'
import { useStartSession } from './sessions'
import { clearLastGame } from './lastGame'
import { useSessionState } from './useSessionState'
import { cellKey } from './boardRender'
import { useSolverCursor } from './useSolverCursor'
import { stepZoom } from './zoomLevels'
import { usePinchZoom } from './usePinchZoom'
import { useZoomLevel } from './useZoomLevel'
import { useOpenOnClue } from './useOpenOnClue'
import { useInviteStep } from './useInviteStep'
import { usePencilMode } from './usePencilMode'
import { useCheckActions } from './useCheckActions'
import { useSolvedCelebration } from './useSolvedCelebration'
import { usePictureViewer } from './usePictureViewer'
import SessionStatus from './SessionStatus'
import CutOffLink from './CutOffLink'
import { SolverView } from './SolverView'
import './solver.css'

// A session id at the start of the fragment. Chats and mail apps stick punctuation, marks and tracking to a link's end.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

// The session id is the fragment of the address (/b/:boardId/s#id), so the host never receives it (ADR 0048).
// Keyed on the ids so navigating to another session remounts with fresh state.
export default function SessionPage() {
  // The route has the param.
  const { boardId } = /** @type {{ boardId: string }} */ (useParams())
  const { pathname, search, hash } = useLocation()
  const sessionId = hash.slice(1).match(SESSION_ID)?.[0]
  if (!sessionId) return <CutOffLink key={boardId} boardId={boardId} />
  // The invite button copies the address, so whatever followed the id is dropped from it (ADR 0065).
  if (hash !== `#${sessionId}`) return <Navigate to={{ pathname, search, hash: sessionId }} replace />
  return <Solver key={`${boardId}:${sessionId}`} boardId={boardId} sessionId={sessionId} />
}

/** @param {{ boardId: string, sessionId: string }} props */
function Solver({ boardId, sessionId }) {
  const session = useSessionState(boardId, sessionId)
  const { status, board, solved } = session
  const pencil = usePencilMode(solved)
  const inviteStep = useInviteStep(solved)
  const [zoom, setZoom] = useZoomLevel()
  const [scroller, setScroller] = useState(/** @type {HTMLDivElement | null} */ (null))
  const [frame, setFrame] = useState(/** @type {HTMLDivElement | null} */ (null))
  useOpenOnClue(scroller)
  // From this game, so that friends who also play again arrive in the same one.
  const again = useStartSession(boardId, board?.title, sessionId)
  const players = usePlayers(sessionId, solved)
  const { sendCursor } = players
  const cursor = useSolverCursor({ ...session, pencilMode: pencil[0] })

  // A solved board has no cursors.
  const myCell = !solved && cursor.activeCell ? cellKey(cursor.activeCell.r, cursor.activeCell.c) : null
  useEffect(() => sendCursor(myCell), [myCell, sendCursor])

  usePinchZoom(frame, scroller, {
    enabled: !solved,
    zoom,
    onSteps: (n) => n && setZoom((z) => stepZoom(z, n)),
  })

  const check = useCheckActions(session, cursor)

  // A solved or expired game is not one to come back to.
  useEffect(() => {
    if (solved || status === 'no-session') clearLastGame({ boardId, sessionId })
  }, [solved, status, boardId, sessionId])

  const celebration = useSolvedCelebration(solved, session.openedFinished)
  const picture = usePictureViewer(cursor.inputProps.ref)

  return (
    <SiteShell game onSkipToBoard={status === 'ready' && !solved ? cursor.enterGrid : undefined}>
      {/* A render function: the solver's state lives above the frame, the language inside it. */}
      {({ t }) =>
        status === 'ready' ? (
          <SolverView
            t={t}
            boardId={boardId}
            sessionId={sessionId}
            // 'ready' is set with the board.
            session={/** @type {import('./solverView.js').ReadySession} */ (session)}
            cursor={cursor}
            players={players}
            pencil={pencil}
            check={check}
            zoom={zoom}
            setZoom={setZoom}
            scroller={scroller}
            setScroller={setScroller}
            setFrame={setFrame}
            inviteStep={inviteStep}
            celebration={celebration}
            picture={picture}
            again={again}
          />
        ) : (
          <SessionStatus t={t} status={status} boardId={boardId} title={session.title} onRetry={session.retry} />
        )
      }
    </SiteShell>
  )
}
