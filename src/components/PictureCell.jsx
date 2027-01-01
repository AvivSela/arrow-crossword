// @ts-check
import { getCellInfo, imageCells } from '../boardRender'
import { imageUrl } from '../boardImages'
import { Arrow } from './Arrow'
import { cx } from '../cx'

/** @import { Analysis, Board, BoardImage, CellInfo, Placement } from '../types.js' */

// A picture clue in the solver grid: the image over 2x2 cells, all of it one button for its answer. The
// arrow sits in the quarter the answer leaves from, and the question shows in the clue bar.
/**
 * @param {{
 *   board: Pick<Board, 'cells'>,
 *   analysis: Analysis,
 *   image: BoardImage,
 *   col: number,
 *   active?: import('../cursorMoves.js').Cursor | null,
 *   fallbackAlt: string,
 *   fallbackLang?: string,
 *   onSelectPlacement: (placement: Placement) => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function PictureCell({
  board,
  analysis,
  image,
  col,
  active,
  fallbackAlt,
  fallbackLang,
  onSelectPlacement,
  keepFocus,
}) {
  const quads = imageCells(image).map(({ r, c }) => ({
    r,
    c,
    // Every cell of a picture is an 'image' cell.
    clues: /** @type {Extract<CellInfo, { type: 'image' }>} */ (getCellInfo(board, analysis, r, c, { rtl: true }))
      .clues,
  }))
  const [clue] = quads.flatMap((q) => q.clues)
  const selected = clue != null && active?.pid === clue.placement.id
  return (
    <div className="sv-cell sv-picture" role="gridcell" aria-colindex={col} aria-colspan={2} aria-rowspan={2}>
      <img
        className="sv-picture__img"
        src={imageUrl(image.src)}
        alt={image.alt || fallbackAlt}
        lang={image.alt ? 'he' : fallbackLang}
        draggable={false}
      />
      {clue && (
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => onSelectPlacement(clue.placement)}
          aria-current={selected ? 'true' : undefined}
          className={cx('sv-picture__clue', selected && 'sv-picture__clue--active')}
        >
          <span className="lp-sr" lang={clue.placement.snapshot.clue ? 'he' : fallbackLang}>
            {clue.placement.snapshot.clue || fallbackAlt}
          </span>
        </button>
      )}
      {quads.map(({ r, c, clues }) => (
        <div key={`${r}-${c}`} className="sv-quad">
          {clues.map((q) => (
            <Arrow
              key={q.placement.id}
              entry={q.arrowDirection}
              turn={q.turnDirection}
              slot={0}
              orientation="single"
              inset={0.5}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
