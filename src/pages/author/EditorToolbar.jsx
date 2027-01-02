// @ts-check
// Around the editor's grid: above it the mode and zoom buttons and the hint for the mode, below it how to draw.

import { cx } from '../../cx'
import { ZoomControls } from '../../components/ZoomControls'
import { DEFAULT_ZOOM, stepZoom } from '../../zoomLevels'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/** @import { EditorFocus } from './useEditorFocus.js' */
/** @import { EditorMode } from './useEditorSelection.js' */

/**
 * @param {{
 *   mode: EditorMode,
 *   onMode: (mode: EditorMode) => void,
 *   zoom: EditorFocus['zoom'],
 *   setZoom: EditorFocus['setZoom'],
 *   readOnly: boolean,
 *   hasSelection: boolean,
 * }} props
 */
export default function EditorToolbar({ mode, onMode, zoom, setZoom, readOnly, hasSelection }) {
  const a = useAuthorCopy().editor
  const modeButton = (/** @type {EditorMode} */ value, /** @type {string} */ label) => (
    <button
      type="button"
      disabled={readOnly}
      aria-pressed={mode === value}
      onClick={() => onMode(value)}
      className={cx(BTN_GHOST, 'au-toggle')}
    >
      {label}
    </button>
  )
  const hint = { cells: a.hintCells, clues: hasSelection ? a.hintSelected : a.hintIdle }[mode]

  return (
    <>
      <div className="au-bar">
        <div className="au-bar" role="group" aria-label={a.modes}>
          {modeButton('cells', a.cellsMode)}
          {modeButton('clues', a.cluesMode)}
        </div>
        <ZoomControls
          labels={a.zoomControls}
          zoom={zoom}
          onStep={(step) => setZoom((z) => stepZoom(z, step))}
          onReset={() => setZoom(DEFAULT_ZOOM)}
          className="au-zoom"
          levelClassName="au-zoom__level"
          buttonClassName={BTN_GHOST}
        />
      </div>
      {/* Every hint takes the same place, so the tallest holds it and the grid stays still. */}
      <div className="au-modehint">
        {[a.hintCells, a.hintIdle, a.hintSelected].map((text) => (
          <p key={text} className={cx('au-hint', text !== hint && 'au-hint--off')}>
            {text}
          </p>
        ))}
      </div>
    </>
  )
}

// Below the grid, so opening it never moves the grid.
export function HowToDraw() {
  const a = useAuthorCopy().editor
  return (
    <details className="lp-details">
      <summary>{a.howToDraw}</summary>
      {a.howToDrawSteps.map((step) => (
        <p key={step}>{step}</p>
      ))}
    </details>
  )
}
