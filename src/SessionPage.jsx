import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import SiteShell from './landing/SiteShell'
import PageMessage from './landing/PageMessage'
import InviteButton from './InviteButton'
import InviteDialog from './InviteDialog'
import PlayerBadge, { PlayerChips } from './PlayerBadge'
import { usePlayers } from './usePlayers'
import { pickSlots } from './playerIdentity'
import { peersByCell } from './cursorSignal'
import SolvedOverlay from './SolvedOverlay'
import PictureViewer from './PictureViewer'
import SessionMenu from './SessionMenu'
import { useStartSession } from './sessions'
import { supabase } from './supabaseClient'
import { clearLastGame } from './lastGame'
import { useSessionState } from './useSessionState'
import { boardFill, cellKey, isSolved, wordLengths } from './boardRender'
import { keepFocus, useSolverCursor } from './useSolverCursor'
import { FillNotice } from './components/FillNotice'
import { Grid } from './components/Grid'
import { OverviewMapHost } from './components/OverviewMapHost'
import { SolverActions } from './components/SolverActions'
import { SolverToolbar } from './components/SolverToolbar'
import { HangingNotice, SyncNotice } from './components/SyncNotice'
import { cx } from './cx'
import { imageUrl } from './boardImages'
import { sectionFor } from './sectionColor'
import { DEFAULT_ZOOM, stepZoom } from './zoomLevels'
import { usePinchZoom } from './usePinchZoom'
import { useZoomLevel } from './useZoomLevel'
import { useOpenOnClue } from './useOpenOnClue'
import { useInviteStep } from './useInviteStep'
import { DocumentTitle } from './useDocumentTitle'
import './solver.css'

// The word lengths of an answer of several words, as `(4, 2)`. Right to left, with the space after the comma, or
// `4,2` would read backwards. Screen readers get `text` instead, as a new node for each clue.
function WordLengths({ id, lengths, text, lang }) {
  return (
    <>
      <span className="sv-enum" dir="rtl" aria-hidden="true">
        {`(${lengths.join(', ')})`}
      </span>
      <span key={id} className="lp-sr" lang={lang}>
        {text(lengths)}
      </span>
    </>
  )
}

// The selected answer's definition in the clue bar: its text, or its picture, which is the button that shows it
// large, with the description (cut at two lines; the large view has all of it). `onEnlarge` gets the click, to
// tell a pointer from a keyboard.
function CluebarDefinition({ placement, t, lang, onEnlarge }) {
  const { snapshot } = placement
  const lengths = wordLengths(snapshot.answer)
  const note = lengths.length > 1 && (
    <WordLengths id={placement.id} lengths={lengths} text={t.solver.wordLengths} lang={lang} />
  )
  // Inside a text clue, so it follows the last line; the no-break space keeps it with the last word.
  if (!snapshot.image)
    return (
      <span lang="he">
        {snapshot.clue}
        {note && '\u00a0'}
        {note}
      </span>
    )
  return (
    <>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={onEnlarge}
        className="sv-btn sv-cluebar-enlarge"
        aria-label={t.solver.enlarge}
      >
        <img className="sv-cluebar-picture" src={imageUrl(snapshot.image)} alt="" />
        <span className="sv-cluebar-badge" aria-hidden="true">
          ⤢
        </span>
      </button>
      <span className="sv-cluebar-desc" lang={snapshot.clue ? 'he' : undefined}>
        {snapshot.clue || t.solver.picture}
      </span>
      {/* Outside the description, whose two-line cut would hide it. */}
      {note}
    </>
  )
}

// Keeps its room while hidden: the page is centred, so a new line would move the board. Not read aloud, as each
// revealed cell's label already says so.
function RevealLegend({ t, shown }) {
  return (
    <p className={cx('sv-keys-hint sv-legend', !shown && 'sv-legend--none')} dir={t.dir} aria-hidden="true">
      {t.solver.revealedLegend}
    </p>
  )
}

// Starts a game on the board and opens it, as the board page's button does.
function NewGame({ t, boardId, title }) {
  const { start, starting, failed } = useStartSession(boardId, title)
  return (
    <>
      <button type="button" className="lp-cta" onClick={start} disabled={starting}>
        {starting ? t.board.starting : t.solver.newSession}
      </button>
      {failed && (
        <p role="alert" className="lp-note">
          {t.board[failed]}
        </p>
      )}
    </>
  )
}

// The page while there is no board to solve: loading, no such game, a failed load or a missing board.
function SessionStatus({ t, status, boardId, title, onRetry }) {
  if (status === 'loading') {
    return (
      <section className="sv-page">
        <DocumentTitle />
        <p role="status">{t.board.loading}</p>
      </section>
    )
  }
  const back = (
    <Link to="/play" className="lp-cta lp-cta--ghost">
      {t.board.back}
    </Link>
  )
  if (status === 'no-session') {
    return (
      <PageMessage title={t.solver.noSession}>
        <NewGame t={t} boardId={boardId} title={title} />
        {back}
      </PageMessage>
    )
  }
  return (
    <PageMessage title={status === 'error' ? t.board.error : t.board.missing}>
      {status === 'error' && (
        <button type="button" className="lp-cta" onClick={onRetry}>
          {t.board.retry}
        </button>
      )}
      {back}
    </PageMessage>
  )
}

// A session id at the start of the fragment. Chats and mail apps stick punctuation, marks and tracking to a link's end.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

// The session id is the fragment of the address (/b/:boardId/s#id), so the host never receives it (ADR 0048).
// Keyed on the ids so navigating to another session remounts with fresh state.
export default function SessionPage() {
  const { boardId } = useParams()
  const { pathname, search, hash } = useLocation()
  const sessionId = hash.slice(1).match(SESSION_ID)?.[0]
  if (!sessionId) return <CutOffLink key={boardId} boardId={boardId} />
  // The invite button copies the address, so whatever followed the id is dropped from it (ADR 0065).
  if (hash !== `#${sessionId}`) return <Navigate to={{ pathname, search, hash: sessionId }} replace />
  return <Solver key={`${boardId}:${sessionId}`} boardId={boardId} sessionId={sessionId} />
}

// An address with no whole session id. On a board that exists it offers a new game, like an unknown id (ADR 0065).
function CutOffLink({ boardId }) {
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const [title, setTitle] = useState()

  useEffect(() => {
    let cancelled = false
    supabase
      .from('boards')
      .select('id, title')
      .eq('id', boardId)
      .eq('status', 'published')
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        setTitle(data?.title)
        setStatus(error ? 'error' : data ? 'no-session' : 'no-board')
      })
      .catch(() => !cancelled && setStatus('error'))
    return () => {
      cancelled = true
    }
  }, [boardId, attempt])

  const retry = () => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }

  return (
    <SiteShell game>
      {({ t }) => <SessionStatus t={t} status={status} boardId={boardId} title={title} onRetry={retry} />}
    </SiteShell>
  )
}

function Solver({ boardId, sessionId }) {
  const session = useSessionState(boardId, sessionId)
  const { status, board, filled, solved, checkKeys, revealKeys } = session
  const [pencilMode, setPencilMode] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  // The dialog is for a game that finishes while the page is open; a finished one opens on the grid.
  const celebrate = solved && !dismissed && !session.openedFinished
  // The last Check's counts, for screen readers; `n` makes a repeat of the same result a new announcement.
  const [checkResult, setCheckResult] = useState(null)
  const [expiredCheck, setExpiredCheck] = useState(0) // the `n` of the last result whose time on screen is over
  const inviteStep = useInviteStep(solved)
  const [viewing, setViewing] = useState(null) // the snapshot whose picture is shown large
  const opener = useRef(null) // where focus goes when the large picture closes
  const [zoom, setZoom] = useZoomLevel()
  const [scroller, setScroller] = useState(null)
  const [frame, setFrame] = useState(null)
  useOpenOnClue(scroller)
  // From this game, so that friends who also play again arrive in the same one.
  const {
    start: playAgain,
    starting: playingAgain,
    failed: playAgainFailed,
  } = useStartSession(boardId, board?.title, sessionId)
  const { name: myName, clientId, others, rename, notice, cursors, sendCursor } = usePlayers(sessionId, solved)
  const cursor = useSolverCursor({ ...session, pencilMode })
  const { active, activePlacement, activeCell, activePathKeys, keyAt, focusInput, jumpWord } = cursor

  // A solved board has no cursors.
  const myCell = !solved && activeCell ? cellKey(activeCell.r, activeCell.c) : null
  useEffect(() => sendCursor(myCell), [myCell, sendCursor])

  usePinchZoom(frame, scroller, {
    enabled: !solved,
    zoom,
    onSteps: (n) => n && setZoom((z) => stepZoom(z, n)),
  })

  useEffect(() => {
    if (!checkResult) return
    const timer = setTimeout(() => setExpiredCheck(checkResult.n), 4000)
    return () => clearTimeout(timer)
  }, [checkResult])

  // A check of the whole board takes the cursor to the first mistake, which may be off screen.
  const runCheck = (scope) => {
    cursor.share()
    const result = checkKeys(cursor.scopeKeys(scope))
    setCheckResult((last) => ({ ...result, n: (last?.n ?? 0) + 1 }))
    if (scope === 'board' && result.firstWrong) cursor.goToCell(result.firstWrong)
    else focusInput()
  }

  // The toolbar's zoom buttons; a pinch keeps its own point in place.
  const zoomFromButton = (next) => {
    cursor.keepThroughZoom()
    setZoom(next)
  }

  // A solved or expired game is not one to come back to.
  useEffect(() => {
    if (solved || status === 'no-session') clearLastGame({ boardId, sessionId })
  }, [solved, status, boardId, sessionId])

  // The dialog was modal, so focus can only move once it has closed. A solved board takes no typing,
  // so focus lands on the "solved" line.
  const solvedLineRef = useRef(null)
  useEffect(() => {
    if (dismissed) solvedLineRef.current?.focus()
  }, [dismissed])

  // As above, focus moves once the modal picture has gone.
  useEffect(() => {
    if (!viewing) opener.current?.focus()
  }, [viewing])

  // Back to the grid, so typing goes on; a keyboard or screen reader user of the button stays on it.
  const enlargePicture = (e) => {
    const button = e.currentTarget
    const fromButton = e.detail === 0 || document.activeElement === button
    opener.current = fromButton ? button : cursor.inputProps.ref.current
    setViewing(activePlacement.snapshot)
  }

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

  // A render function, not a component: the solver's state lives above the frame, the language inside it.
  const render = ({ t }) => {
    const s = t.solver
    const pageLang = t.dir === 'rtl' ? 'he' : 'en'
    if (status !== 'ready') {
      return <SessionStatus t={t} status={status} boardId={boardId} title={session.title} onRetry={session.retry} />
    }
    const { rows, cols } = board
    // Why a board with a letter in every answer square is not solved. Not while letters have failed to save.
    const fill = !solved && !session.pendingCells.length && boardFill(session.analysis, filled, session.pencil)
    // Read from the letters, not `solved`: that waits for the server and would call the winning letter a mistake.
    const mistake = fill === 'full' && !isSolved(board, filled)
    const fillText = (fill === 'pencil' && s.pencilNotCounted) || (mistake && s.fullNotSolved)
    // Pencil letters a Check passed over are said on screen for a few seconds, while one of them is still in pencil.
    const showCheckResult = checkResult?.n !== expiredCheck && checkResult?.penciled.some((k) => session.pencil[k])
    const section = sectionFor(board)
    const slots = pickSlots([clientId, ...others.map((o) => o.clientId)])
    const peers = peersByCell(solved ? [] : others, cursors, slots)
    // Focus stays in one input whatever the square, so a live line says where the cursor is.
    const here = activePlacement && keyAt(activePlacement, active.i)
    const squareText = here
      ? s.square(active.i + 1, activePlacement.path.length, filled[here] || session.pencil[here], !filled[here])
      : ''

    return (
      <div
        className={cx(
          'sv-page',
          solved && 'sv-page--solved',
          cursor.typing && 'sv-page--typing',
          cursor.typing === 'tight' && 'sv-page--tight'
        )}
        style={{ '--section': section.color, '--section-ink': section.ink, '--title-shadow': section.shadow }}
      >
        <DocumentTitle name={board.title} />
        {board.title?.trim() && (
          <header className="sv-header">
            <h1 className="sv-title" lang="he" dir="auto">
              {board.title}
            </h1>
          </header>
        )}
        <div className="sv-rule">
          <bdi dir="ltr">
            {rows}×{cols}
          </bdi>
        </div>
        <SolverToolbar
          t={t}
          top={
            <>
              <PlayerBadge t={t} name={myName} slot={slots.get(clientId)} onRename={rename} />
              <PlayerChips t={t} others={others} slots={slots} />
              <InviteButton ref={inviteStep.buttonRef} t={t} title={board.title} />
            </>
          }
          solved={solved}
          pencilMode={pencilMode}
          pencilRef={cursor.pencilRef}
          onTogglePencil={() => {
            setPencilMode((m) => !m)
            focusInput()
          }}
          zoom={zoom}
          onZoomStep={(step) => zoomFromButton((z) => stepZoom(z, step))}
          onZoomReset={() => zoomFromButton(DEFAULT_ZOOM)}
          keepFocus={keepFocus}
        >
          <SessionMenu t={t} boardId={boardId} sessionId={sessionId} solved={solved} />
        </SolverToolbar>
        {notice && (
          <p role="status" style={{ margin: 0, fontSize: 14 }}>
            {s.nameClash(notice.from, notice.to)}
          </p>
        )}
        {solved && !celebrate && (
          <p ref={solvedLineRef} tabIndex={-1} style={{ margin: 0, fontWeight: 700 }}>
            {session.usedReveal ? s.completedLine : s.solvedLine}
          </p>
        )}
        <div className="sv-cluebar" dir="rtl">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => jumpWord(-1)}
            disabled={solved}
            className="sv-btn sv-cluebar-nav"
            aria-label={s.prevClue}
          >
            →
          </button>
          <div className="sv-cluebar-text" aria-live="polite">
            {activePlacement ? (
              <>
                <span className="sv-cluebar-count">
                  {activePlacement.path.filter((_, i) => filled[keyAt(activePlacement, i)]).length}/
                  {activePlacement.path.length}
                </span>
                <CluebarDefinition placement={activePlacement} t={t} lang={pageLang} onEnlarge={enlargePicture} />
              </>
            ) : (
              <span className="sv-cluebar-hint" dir={t.dir}>
                {s.clueHint}
              </span>
            )}
          </div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => jumpWord(1)}
            disabled={solved}
            className="sv-btn sv-cluebar-nav"
            aria-label={s.nextClue}
          >
            ←
          </button>
          <SolverActions
            t={t}
            solved={solved}
            hasActive={!!activePlacement}
            onCheck={runCheck}
            onReveal={(scope) => {
              cursor.share()
              revealKeys(cursor.scopeKeys(scope))
              focusInput()
            }}
            othersPresent={others.length > 0}
            keepFocus={keepFocus}
          />
          {/* Hangs under the bar, over the grid: in the page flow it would push the board down. */}
          <SyncNotice
            t={t}
            warning={session.warning}
            throttled={session.throttled}
            notices={session.notices}
            lost={session.lost}
            onGoTo={cursor.goToCell}
            solved={solved}
            onDismiss={(notice) => {
              session.dismissNotice(notice)
              focusInput()
            }}
            keepFocus={keepFocus}
          />
          <HangingNotice t={t} revealed={session.revealed} wrongKeyboard={cursor.wrongKeyboard} />
          {/* In the sticky bar, so the bar never covers it. The live region below is what screen readers hear. */}
          {showCheckResult && (
            <p className="sv-checked" dir={t.dir} aria-hidden="true">
              {s.checkResult(checkResult)}
            </p>
          )}
          <FillNotice
            t={t}
            text={fillText}
            onCheck={mistake ? () => runCheck('board') : undefined}
            keepFocus={keepFocus}
          />
          {scroller && (
            <OverviewMapHost
              scroller={scroller}
              board={board}
              analysis={session.analysis}
              filled={filled}
              keepFocus={keepFocus}
            />
          )}
        </div>
        <p className="lp-sr" aria-live="polite" aria-atomic="true">
          {/* A new node for each square, so one that reads like the last is announced too. */}
          {squareText && <span key={`${active.pid}:${active.i}`}>{squareText}</span>}
        </p>
        <div className="lp-sr" aria-live="polite" aria-atomic="true">
          {checkResult && <span key={checkResult.n}>{s.checkResult(checkResult)}</span>}
        </div>
        {/* The puzzle is Hebrew whatever the page language: a wide grid starts scrolled to column 0. */}
        <div className="sv-scroll" dir="rtl" lang="he" ref={setScroller}>
          <div className="sv-frame" ref={setFrame} data-zoom={zoom} style={{ '--cols': cols }}>
            <Grid
              board={board}
              analysis={session.analysis}
              active={active}
              activeCell={activeCell}
              activePathKeys={activePathKeys}
              filled={filled}
              pencil={session.pencil}
              checked={session.checked}
              revealedCells={session.revealedCells}
              pendingCells={session.pendingCells}
              pendingText={s.cellPending}
              pictureText={s.picture}
              gridLabel={s.grid}
              cellLabel={s.cellLabel}
              wordLengthsText={s.wordLengths}
              pendingLang={pageLang}
              flash={session.flash}
              peers={peers}
              onSelectPlacement={cursor.selectPlacement}
              onSelectCell={cursor.selectCell}
              keepFocus={keepFocus}
            />
            {/* A screen reader picks the label's voice from the input's own lang. Phone browsers don't pick the
                keyboard from it, so it need not say Hebrew. */}
            <input {...cursor.inputProps} lang={pageLang} aria-label={s.inputLabel} />
          </div>
        </div>
        <RevealLegend t={t} shown={Object.keys(session.revealedCells).length > 0} />
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- not a control: a focus stop that only redirects Shift+Tab */}
        <p
          id="sv-keys-hint"
          ref={cursor.exitRef}
          tabIndex={-1}
          onKeyDown={cursor.onExitKeyDown}
          className="sv-keys-hint"
          dir={t.dir}
        >
          {s.keysHint}
        </p>
        {/* Outside the clue bar, which is a live region. */}
        {viewing && (
          <PictureViewer
            t={t}
            image={viewing.image}
            description={viewing.clue}
            alt={viewing.clue || s.picture}
            onClose={() => setViewing(null)}
          />
        )}
        <InviteDialog t={t} title={board.title} open={inviteStep.open} onClose={inviteStep.close} />
        {celebrate && (
          <SolvedOverlay
            t={t}
            usedReveal={session.usedReveal}
            onViewGrid={() => setDismissed(true)}
            onPlayAgain={playAgain}
            playingAgain={playingAgain}
            playAgainFailed={playAgainFailed}
          />
        )}
      </div>
    )
  }

  return (
    <SiteShell game onSkipToBoard={status === 'ready' && !solved ? cursor.enterGrid : undefined}>
      {render}
    </SiteShell>
  )
}
