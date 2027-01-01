// @ts-check
import InviteButton from './InviteButton'
import PlayerBadge, { PlayerChips } from './PlayerBadge'
import SessionMenu from './SessionMenu'
import { pickSlots } from './playerIdentity'
import { peersByCell } from './cursorSignal'
import { keepFocus } from './useSolverCursor'
import { Cluebar } from './components/Cluebar'
import { Grid } from './components/Grid'
import { SolverOverlays } from './components/SolverOverlays'
import { SolverToolbar } from './components/SolverToolbar'
import { cx } from './cx'
import { sectionFor } from './sectionColor'
import { squareText } from './solverView'
import { DEFAULT_ZOOM, stepZoom } from './zoomLevels'
import { DocumentTitle } from './useDocumentTitle'

/** @import { SiteCopy, Board } from './types.js' */
/** @import { Cursor } from './cursorMoves.js' */
/** @import { ReadySession } from './solverView.js' */
/** @import { Players } from './usePlayers.js' */
/** @import { PencilMode } from './usePencilMode.js' */
/** @import { CheckActions } from './useCheckActions.js' */
/** @import { SolvedCelebration } from './useSolvedCelebration.js' */
/** @import { PictureViewing } from './usePictureViewer.js' */
/** @import { ZoomLevelState } from './useZoomLevel.js' */
/** @import { StartSession } from './sessions.js' */
/** @typedef {ReturnType<typeof import('./useSolverCursor.js').useSolverCursor>} SolverCursor */
/** @typedef {ReturnType<typeof import('./useInviteStep.js').useInviteStep>} InviteStep */
/** @typedef {import('react').CSSProperties} Css */
// The hook types the ref as any element; here it is on the keys hint's <p>.
/** @typedef {SolverCursor & { exitRef: import('react').RefObject<HTMLParagraphElement | null> }} CursorWithExit */

// Keeps its room while hidden: the page is centred, so a new line would move the board. Not read aloud, as each
// revealed cell's label already says so.
/** @param {{ t: SiteCopy, shown: boolean }} props */
function RevealLegend({ t, shown }) {
  return (
    <p className={cx('sv-keys-hint sv-legend', !shown && 'sv-legend--none')} dir={t.dir} aria-hidden="true">
      {t.solver.revealedLegend}
    </p>
  )
}

// The title and the board's size.
/** @param {{ board: Board }} props */
function Heading({ board }) {
  return (
    <>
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
          {board.rows}×{board.cols}
        </bdi>
      </div>
    </>
  )
}

// What screen readers hear: the cursor's square and the last Check.
/**
 * @param {{ t: SiteCopy, session: ReadySession, cursor: SolverCursor,
 *   checkResult: CheckActions['result'] }} props
 */
function Announcements({ t, session, cursor, checkResult }) {
  const here = squareText(t.solver, cursor, session)
  return (
    <>
      <p className="lp-sr" aria-live="polite" aria-atomic="true">
        {/* A new node for each square, so one that reads like the last is announced too. */}
        {here && (
          <span key={`${/** @type {Cursor} */ (cursor.active).pid}:${/** @type {Cursor} */ (cursor.active).i}`}>
            {here}
          </span>
        )}
      </p>
      <div className="lp-sr" aria-live="polite" aria-atomic="true">
        {checkResult && <span key={checkResult.n}>{t.solver.checkResult(checkResult)}</span>}
      </div>
    </>
  )
}

// The ready solver page. It holds no state and stays one component type, so that a language switch cannot remount
// the hidden input.
/**
 * @param {{
 *   t: SiteCopy,
 *   boardId: string,
 *   sessionId: string,
 *   session: ReadySession,
 *   cursor: SolverCursor,
 *   players: Players,
 *   pencil: PencilMode,
 *   check: CheckActions,
 *   zoom: ZoomLevelState[0],
 *   setZoom: ZoomLevelState[1],
 *   scroller: HTMLDivElement | null,
 *   setScroller: (el: HTMLDivElement | null) => void,
 *   setFrame: (el: HTMLDivElement | null) => void,
 *   inviteStep: InviteStep,
 *   celebration: SolvedCelebration,
 *   picture: PictureViewing,
 *   again: StartSession,
 * }} props
 */
export function SolverView({
  t,
  boardId,
  sessionId,
  session,
  cursor,
  players,
  pencil: [pencilMode, togglePencil],
  check,
  zoom,
  setZoom,
  scroller,
  setScroller,
  setFrame,
  inviteStep,
  celebration,
  picture,
  again,
}) {
  const s = t.solver
  const pageLang = t.dir === 'rtl' ? 'he' : 'en'
  const { board, filled, solved } = session
  const { name: myName, clientId, others, rename, notice, cursors } = players
  // Taken apart here: a ref read as a property of a larger object counts as a ref access in render.
  const { celebrate, dismiss, solvedLineRef } = celebration
  const { buttonRef, open, close } = inviteStep
  const { exitRef, onExitKeyDown, pencilRef, inputProps } = /** @type {CursorWithExit} */ (cursor)
  const section = sectionFor(board)
  const slots = pickSlots([clientId, ...others.map((o) => o.clientId)])
  const peers = peersByCell(solved ? [] : others, cursors, slots)

  // The toolbar's zoom buttons; a pinch keeps its own point in place.
  const zoomFromButton = (/** @type {import('react').SetStateAction<string>} */ next) => {
    cursor.keepThroughZoom()
    setZoom(next)
  }

  return (
    <div
      className={cx(
        'sv-page',
        solved && 'sv-page--solved',
        cursor.typing && 'sv-page--typing',
        cursor.typing === 'tight' && 'sv-page--tight'
      )}
      style={
        /** @type {Css} */ ({
          '--section': section.color,
          '--section-ink': section.ink,
          '--title-shadow': section.shadow,
        })
      }
    >
      <Heading board={board} />
      <SolverToolbar
        t={t}
        top={
          <>
            <PlayerBadge t={t} name={myName} slot={slots.get(clientId)} onRename={rename} />
            <PlayerChips t={t} others={others} slots={slots} />
            <InviteButton ref={buttonRef} t={t} title={board.title} />
          </>
        }
        solved={solved}
        pencilMode={pencilMode}
        pencilRef={pencilRef}
        onTogglePencil={() => {
          togglePencil()
          cursor.focusInput()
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
      <Cluebar
        t={t}
        session={session}
        cursor={cursor}
        check={check}
        othersPresent={others.length > 0}
        scroller={scroller}
        onEnlarge={picture.enlarge}
      />
      <Announcements t={t} session={session} cursor={cursor} checkResult={check.result} />
      {/* The puzzle is Hebrew whatever the page language: a wide grid starts scrolled to column 0. */}
      <div className="sv-scroll" dir="rtl" lang="he" ref={setScroller}>
        <div className="sv-frame" ref={setFrame} data-zoom={zoom} style={/** @type {Css} */ ({ '--cols': board.cols })}>
          <Grid
            board={board}
            analysis={session.analysis}
            active={cursor.active}
            activeCell={cursor.activeCell}
            activePathKeys={cursor.activePathKeys}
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
          <input {...inputProps} lang={pageLang} aria-label={s.inputLabel} />
        </div>
      </div>
      <RevealLegend t={t} shown={Object.keys(session.revealedCells).length > 0} />
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- not a control: a focus stop that only redirects Shift+Tab */}
      <p id="sv-keys-hint" ref={exitRef} tabIndex={-1} onKeyDown={onExitKeyDown} className="sv-keys-hint" dir={t.dir}>
        {s.keysHint}
      </p>
      <SolverOverlays
        t={t}
        title={board.title}
        viewing={picture.viewing}
        onCloseViewer={picture.close}
        invite={{ open, close }}
        celebrate={celebrate}
        solvedDialog={{
          usedReveal: session.usedReveal,
          onViewGrid: dismiss,
          onPlayAgain: again.start,
          playingAgain: again.starting,
          playAgainFailed: again.failed,
        }}
      />
    </div>
  )
}
