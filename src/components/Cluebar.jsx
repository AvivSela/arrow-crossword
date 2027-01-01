// @ts-check
import { keepFocus } from '../useSolverCursor'
import { fillNotice, showsCheckLine } from '../solverView'
import { CluebarDefinition } from './CluebarDefinition'
import { FillNotice } from './FillNotice'
import { OverviewMapHost } from './OverviewMapHost'
import { SolverActions } from './SolverActions'
import { HangingNotice, SyncNotice } from './SyncNotice'

/** @import { SiteCopy } from '../types.js' */
/** @import { ReadySession } from '../solverView.js' */
/** @import { CheckActions } from '../useCheckActions.js' */
/** @import { PictureViewing } from '../usePictureViewer.js' */
/** @typedef {ReturnType<typeof import('../useSolverCursor.js').useSolverCursor>} SolverCursor */

// The selected clue, between the buttons that step through the words.
/**
 * @param {{ t: SiteCopy, filled: Record<string, string>, cursor: SolverCursor,
 *   onEnlarge: PictureViewing['enlarge'] }} props
 */
function SelectedClue({ t, filled, cursor, onEnlarge }) {
  const { activePlacement, keyAt } = cursor
  return (
    <div className="sv-cluebar-text" aria-live="polite">
      {activePlacement ? (
        <>
          <span className="sv-cluebar-count">
            {activePlacement.path.filter((_, i) => filled[keyAt(activePlacement, i)]).length}/
            {activePlacement.path.length}
          </span>
          <CluebarDefinition
            placement={activePlacement}
            t={t}
            lang={t.dir === 'rtl' ? 'he' : 'en'}
            onEnlarge={(e) => onEnlarge(e, activePlacement.snapshot)}
          />
        </>
      ) : (
        <span className="sv-cluebar-hint" dir={t.dir}>
          {t.solver.clueHint}
        </span>
      )}
    </div>
  )
}

// The sticky clue bar. The order of its children matters: the bar's layout and what hangs under it read it.
/**
 * @param {{
 *   t: SiteCopy,
 *   session: ReadySession,
 *   cursor: SolverCursor,
 *   check: CheckActions,
 *   othersPresent: boolean,
 *   scroller: Element | null,
 *   onEnlarge: PictureViewing['enlarge'],
 * }} props
 */
export function Cluebar({ t, session, cursor, check, othersPresent, scroller, onEnlarge }) {
  const s = t.solver
  const { board, analysis, filled, pencil, solved } = session
  const { jumpWord, focusInput } = cursor
  const fill = fillNotice(s, session)

  return (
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
      <SelectedClue t={t} filled={filled} cursor={cursor} onEnlarge={onEnlarge} />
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
        hasActive={!!cursor.activePlacement}
        onCheck={check.runCheck}
        onReveal={check.runReveal}
        othersPresent={othersPresent}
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
      {/* In the sticky bar, so the bar never covers it. The page's live region is what screen readers hear. */}
      {showsCheckLine(check.result, check.expired, pencil) && (
        <p className="sv-checked" dir={t.dir} aria-hidden="true">
          {
            // The line shows only with a result.
            s.checkResult(/** @type {NonNullable<CheckActions['result']>} */ (check.result))
          }
        </p>
      )}
      <FillNotice
        t={t}
        text={fill.text}
        onCheck={fill.mistake ? () => check.runCheck('board') : undefined}
        keepFocus={keepFocus}
      />
      {scroller && (
        <OverviewMapHost scroller={scroller} board={board} analysis={analysis} filled={filled} keepFocus={keepFocus} />
      )}
    </div>
  )
}
