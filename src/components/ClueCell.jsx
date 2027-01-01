// @ts-check
import { layoutClues } from '../boardRender'
import { Arrow } from './Arrow'
import { cx } from '../cx'

/** @import { CellInfo, Placement } from '../types.js' */

/**
 * @param {{
 *   info: Extract<CellInfo, { type: 'clue' }>,
 *   col: number,
 *   activePid?: string,
 *   onSelectPlacement: (placement: Placement) => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function ClueCell({ info, col, activePid, onSelectPlacement, keepFocus }) {
  const { orientation, clues } = layoutClues(info.clues)
  return (
    <div
      role="gridcell"
      aria-colindex={col}
      className={cx(
        'sv-cell sv-cell--clue',
        orientation === 'side' && 'sv-cell--side',
        orientation === 'stacked' && 'sv-cell--stacked'
      )}
    >
      {clues.map((clue) => (
        <div
          key={clue.placement.id}
          onMouseDown={keepFocus}
          onClick={() => onSelectPlacement(clue.placement)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectPlacement(clue.placement)
            }
          }}
          role="button"
          tabIndex={0}
          aria-current={activePid === clue.placement.id ? 'true' : undefined}
          className={cx('sv-clue', activePid === clue.placement.id && 'sv-clue--active')}
        >
          {clue.placement.snapshot.clue}
        </div>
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
}
