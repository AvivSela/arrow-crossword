import { Grid } from '../components/Grid'
import { keepFocus, useSolverCursor } from '../useSolverCursor'
import { useDemoSession } from './useDemoSession'
import '../solver.css'

// The home page's board, typed in like a game's, with the game's grid and cursor. A lazy chunk, so the board's code
// and styles don't hold up the page. `lang` is the page's.
export default function DemoBoard({ t, lang }) {
  const s = t.solver
  const session = useDemoSession()
  const { board, analysis, filled } = session
  const cursor = useSolverCursor({ ...session, pencilMode: false })
  const { active, activePlacement, activeCell, activePathKeys, keyAt, inputProps } = cursor

  const here = activePlacement && keyAt(activePlacement, active.i)
  const squareText = here ? s.square(active.i + 1, activePlacement.path.length, filled[here], !filled[here]) : ''

  // In a game Tab moves between words; here it leaves the board, so the page stays reachable by keyboard.
  const onKeyDown = (e) => {
    if (e.key !== 'Tab') inputProps.onKeyDown(e)
  }

  return (
    <div className="lp-demo">
      <div className="lp-demo__board">
        <div className="sv-scroll" dir="rtl" lang="he">
          <div className="sv-frame" style={{ '--cols': board.cols }}>
            <Grid
              board={board}
              analysis={analysis}
              active={active}
              activeCell={activeCell}
              activePathKeys={activePathKeys}
              filled={filled}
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
        {squareText && <span key={`${active.pid}:${active.i}`}>{squareText}</span>}
      </p>
    </div>
  )
}
