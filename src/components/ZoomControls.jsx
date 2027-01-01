// @ts-check
import { Fragment } from 'react'
import { DEFAULT_ZOOM, ZOOM_LEVELS } from '../zoomLevels'

/** @typedef {import('../types.js').SiteCopy['solver']} SolverCopy */

// The − / level / + / reset group of the solver and the editor. `labels` is the copy (zoom, zoomOut, zoomIn,
// zoomReset, zoomLevels).
/**
 * @param {{
 *   labels: Pick<SolverCopy, 'zoom' | 'zoomOut' | 'zoomIn' | 'zoomReset' | 'zoomLevels'>,
 *   zoom: string,
 *   onStep: (step: number) => void,
 *   onReset: () => void,
 *   className: string,
 *   levelClassName: string,
 *   buttonClassName: string,
 *   onMouseDown?: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function ZoomControls({
  labels,
  zoom,
  onStep,
  onReset,
  className,
  levelClassName,
  buttonClassName,
  onMouseDown,
}) {
  return (
    <div role="group" aria-label={labels.zoom} className={className}>
      {[
        { key: 'out', glyph: '−', label: labels.zoomOut, run: () => onStep(-1), off: zoom === ZOOM_LEVELS[0] },
        { key: 'in', glyph: '+', label: labels.zoomIn, run: () => onStep(1), off: zoom === ZOOM_LEVELS.at(-1) },
        { key: 'reset', glyph: '↺', label: labels.zoomReset, run: onReset, off: zoom === DEFAULT_ZOOM },
      ].map(({ key, glyph, label, run, off }, i) => (
        <Fragment key={key}>
          {i === 1 && (
            <span className={levelClassName}>
              {labels.zoomLevels[/** @type {keyof SolverCopy['zoomLevels']} */ (zoom)]}
            </span>
          )}
          <button
            type="button"
            onMouseDown={onMouseDown}
            // aria-disabled, not disabled: a button that reaches its limit must not drop keyboard focus.
            onClick={off ? undefined : run}
            aria-disabled={off}
            aria-label={label}
            title={label}
            className={buttonClassName}
          >
            {glyph}
          </button>
        </Fragment>
      ))}
    </div>
  )
}
