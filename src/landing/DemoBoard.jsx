// @ts-check
import { Grid } from '../components/Grid'
import { keepFocus, useSolverCursor } from '../useSolverCursor'
import { useDemoPartner } from './useDemoPartner'
import { useDemoSession } from './useDemoSession'
import '../solver.css'

/** @import { SiteCopy } from '../types.js' */
/** @import { Cursor } from '../cursorMoves.js' */

// The simulated second player: nobody is there, and the name says so.
const PARTNER = { clientId: 'demo', slot: 'teal' }

// The home page's board, typed in like a game's, with the game's grid and cursor. A lazy chunk, so the board's code
// and styles don't hold up the page. `lang` is the page's.
/** @param {{ t: SiteCopy, lang: string }} props */
export default function DemoBoard({ t, lang }) {
  const s = t.solver
  const session = useDemoSession()
  const { board, analysis, filled } = session
  const partner = useDemoPartner()
  // The other player's letters are shown only where the visitor has not been, so they can't replace or bring back one.
  const theirs = Object.entries(partner.letters).filter(([key]) => !session.touched[key])
  const shown = { ...filled, ...Object.fromEntries(theirs) }
  const letterSlots = Object.fromEntries(theirs.map(([key]) => [key, PARTNER.slot]))
  // The cursor works on what is on screen, as in a game, so the other player's letters can be erased too.
  const cursor = useSolverCursor({ ...session, filled: shown, pencilMode: false })
  const { active, activePlacement, activeCell, activePathKeys, keyAt, inputProps } = cursor
  const name = t.hero.demoName
  const peers = new Map(
    partner.cell && !session.touched[partner.cell] ? [[partner.cell, [{ ...PARTNER, name, mark: [...name][0] }]]] : []
  )

  const here = activePlacement && keyAt(activePlacement, /** @type {Cursor} */ (active).i)
  // The visitor's own letter only: the other player's come and go by themselves, and each change would be read out.
  const squareText = here
    ? s.square(/** @type {Cursor} */ (active).i + 1, activePlacement.path.length, filled[here], !filled[here])
    : ''

  // In a game Tab moves between words; here it leaves the board, so the page stays reachable by keyboard.
  const onKeyDown = (/** @type {import('react').KeyboardEvent<HTMLInputElement>} */ e) => {
    if (e.key !== 'Tab') inputProps.onKeyDown(e)
  }

  return (
    <div className="lp-demo">
      <div className="lp-demo__board">
        <div className="sv-scroll" dir="rtl" lang="he">
          <div className="sv-frame" style={/** @type {import('react').CSSProperties} */ ({ '--cols': board.cols })}>
            <Grid
              board={board}
              analysis={analysis}
              active={active}
              activeCell={activeCell}
              activePathKeys={activePathKeys}
              filled={shown}
              letterSlots={letterSlots}
              peers={peers}
              pencil={session.pencil}
              checked={session.checked}
              pictureText={s.picture}
              gridLabel={s.grid}
              cellLabel={s.cellLabel}
              wordLengthsText={s.wordLengths}
              pendingLang={lang}
              flash={{}}
              onSelectPlacement={cursor.selectPlacement}
              onSelectCell={cursor.selectCell}
              keepFocus={keepFocus}
            />
            <input {...inputProps} onKeyDown={onKeyDown} lang={lang} aria-label={s.inputLabel} />
          </div>
        </div>
      </div>
      <div className="lp-demo__partner">
        <span className={`sv-chip sv-chip--${PARTNER.slot}`}>
          <bdi aria-hidden="true">{[...name][0]}</bdi>·<span>{name}</span>
        </span>
        {!partner.still && (
          <button type="button" className="lp-demo__pause" aria-pressed={partner.paused} onClick={partner.toggle}>
            {t.hero.demoPause}
          </button>
        )}
      </div>
      {/* The clue in full: in the grid it is small on a phone. */}
      <p className="lp-demo__clue" aria-live="polite">
        {cursor.wrongKeyboard ? (
          s.wrongKeyboard
        ) : activePlacement ? (
          <bdi lang="he">{activePlacement.snapshot.clue}</bdi>
        ) : (
          s.clueHint
        )}
      </p>
      <p id="sv-keys-hint" className="lp-sr">
        {t.hero.demoKeys}
      </p>
      <p className="lp-sr" aria-live="polite" aria-atomic="true">
        {squareText && (
          <span key={`${/** @type {Cursor} */ (active).pid}:${/** @type {Cursor} */ (active).i}`}>{squareText}</span>
        )}
      </p>
    </div>
  )
}
