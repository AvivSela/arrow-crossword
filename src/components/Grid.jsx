// @ts-check
import { cellKey, getCellInfo } from '../boardRender'
import { AnswerCell } from './AnswerCell'
import { ClueCell } from './ClueCell'
import { PictureCell } from './PictureCell'
import { fitClues } from '../fitClues'

/** @import { Analysis, Board, Pos, Placement, SiteCopy } from '../types.js' */

// The solver grid. Pure rendering: all state comes in as props and every
// interaction goes out through the callbacks, so there are no Supabase calls here.
/**
 * @param {{
 *   board: Pick<Board, 'rows' | 'cols' | 'cells' | 'placements'>,
 *   analysis: Analysis,
 *   active?: import('../cursorMoves.js').Cursor | null,
 *   activeCell?: Pos | null,
 *   activePathKeys: Set<string>,
 *   filled: Record<string, string>,
 *   pencil: Record<string, string>,
 *   checked: Record<string, boolean>,
 *   revealedCells?: Record<string, boolean>,
 *   pendingCells?: string[],
 *   pendingText?: string,
 *   pendingLang?: string,
 *   pictureText: string,
 *   gridLabel: string,
 *   cellLabel: SiteCopy['solver']['cellLabel'],
 *   wordLengthsText: SiteCopy['solver']['wordLengths'],
 *   flash: Record<string, boolean>,
 *   peers?: Map<string, import('./AnswerCell.jsx').Peer[]>,
 *   letterSlots?: Record<string, string>,
 *   onSelectPlacement: (placement: Placement) => void,
 *   onSelectCell: (r: number, c: number) => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function Grid({
  board,
  analysis,
  active,
  activeCell,
  activePathKeys,
  filled,
  pencil,
  checked,
  revealedCells = {},
  pendingCells = [],
  pendingText,
  pendingLang,
  pictureText,
  gridLabel,
  cellLabel,
  wordLengthsText,
  flash,
  peers = new Map(),
  letterSlots = {}, // cell key -> the colour slot of the player whose letter it is, where it is shown
  onSelectPlacement,
  onSelectCell,
  keepFocus,
}) {
  const { rows, cols } = board
  const pendingSet = new Set(pendingCells)
  return (
    <div
      className="sv-grid"
      role="grid"
      aria-label={gridLabel}
      ref={fitClues}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} role="row" className="sv-row" aria-rowindex={r + 1}>
          {Array.from({ length: cols }).map((_, c) => {
            const info = getCellInfo(board, analysis, r, c, { rtl: true })
            const key = `${r}-${c}`
            const col = c + 1

            if (info.type === 'block')
              return <div key={key} role="gridcell" aria-colindex={col} className="sv-cell sv-cell--block" />

            if (info.type === 'image') {
              // One element spans the whole picture, so the cells under it render nothing.
              if (!info.anchor) return null
              return (
                <PictureCell
                  key={key}
                  board={board}
                  analysis={analysis}
                  image={info.image}
                  col={col}
                  active={active}
                  fallbackAlt={pictureText}
                  fallbackLang={pendingLang}
                  onSelectPlacement={onSelectPlacement}
                  keepFocus={keepFocus}
                />
              )
            }

            if (info.type === 'clue')
              return (
                <ClueCell
                  key={key}
                  info={info}
                  col={col}
                  activePid={active?.pid}
                  onSelectPlacement={onSelectPlacement}
                  keepFocus={keepFocus}
                />
              )

            if (info.type === 'answer') {
              const cellId = cellKey(r, c)
              return (
                <AnswerCell
                  key={key}
                  info={info}
                  r={r}
                  c={c}
                  activePid={active?.pid}
                  inWord={activePathKeys.has(cellId)}
                  isCursor={activeCell && activeCell.r === r && activeCell.c === c}
                  isRight={flash[cellId]}
                  isWrong={checked[cellId]}
                  isPending={pendingSet.has(cellId)}
                  revealed={!!revealedCells[cellId]}
                  letter={filled[cellId]}
                  pencilLetter={pencil[cellId]}
                  theirSlot={letterSlots[cellId]}
                  here={peers.get(cellId) ?? []}
                  pendingText={pendingText}
                  lang={pendingLang}
                  pictureText={pictureText}
                  cellLabel={cellLabel}
                  wordLengthsText={wordLengthsText}
                  onSelectCell={onSelectCell}
                  keepFocus={keepFocus}
                />
              )
            }

            return <div key={key} role="gridcell" aria-colindex={col} className="sv-cell sv-cell--empty" />
          })}
        </div>
      ))}
    </div>
  )
}
