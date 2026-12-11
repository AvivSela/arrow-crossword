import { getCellInfo, imageCells, layoutClues } from '../boardRender'
import { imageUrl } from '../boardImages'
import { Arrow } from './Arrow'
import { cx } from '../cx'

// A picture clue in the solver grid: the image over 2x2 cells, split into quarters that behave like clue
// cells without text. Each answer's question is the button's name and shows in the clue bar.
export function PictureCell({
  board,
  analysis,
  image,
  active,
  fallbackAlt,
  fallbackLang,
  onSelectPlacement,
  keepFocus,
}) {
  return (
    <div className="sv-cell sv-picture">
      <img
        className="sv-picture__img"
        src={imageUrl(image.src)}
        alt={image.alt || fallbackAlt}
        lang={image.alt ? 'he' : fallbackLang}
        draggable={false}
      />
      {imageCells(image).map(({ r, c }) => {
        const { orientation, clues } = layoutClues(getCellInfo(board, analysis, r, c, { rtl: true }).clues)
        return (
          <div key={`${r}-${c}`} className={cx('sv-quad', orientation === 'side' && 'sv-quad--side')}>
            {clues.map((clue) => (
              <button
                type="button"
                key={clue.placement.id}
                onMouseDown={keepFocus}
                onClick={() => onSelectPlacement(clue.placement)}
                aria-current={active?.pid === clue.placement.id ? 'true' : undefined}
                className={cx('sv-quad__clue', active?.pid === clue.placement.id && 'sv-quad__clue--active')}
              >
                <span className="lp-sr" lang="he">
                  {clue.placement.snapshot.clue}
                </span>
              </button>
            ))}
            {clues.map((clue, i) => (
              <Arrow
                key={clue.placement.id}
                entry={clue.arrowDirection}
                turn={clue.turnDirection}
                slot={i}
                orientation={orientation}
                inset={0.5}
              />
            ))}
          </div>
        )
      })}
    </div>
  )
}
