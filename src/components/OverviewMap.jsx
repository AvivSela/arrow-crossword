// @ts-check
import { memo, useMemo, useRef } from 'react'
import { getCellInfo } from '../boardRender'

/** @import { Analysis, Board } from '../types.js' */
/**
 * @typedef {{ board: Board, analysis: Analysis, filled: Record<string, string> }} CellsProps
 * @typedef {CellsProps & {
 *   viewport: ReturnType<typeof import('../overviewMath.js').visibleFraction>,
 *   onJump: (fx: number, fy: number, smooth?: boolean) => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} OverviewMapProps
 */

// Column 0 at the right, like the grid.
const cellPath = (/** @type {number} */ r, /** @type {number} */ c, /** @type {number} */ cols) =>
  `M${cols - 1 - c} ${r}h1v1h-1z`

const MAX_W = 96
const MAX_H = 48
const DRAG_MIN = 4 // px a finger must travel before a press becomes a drag

// The cells of the map as SVG paths (one per tone), mirrored like the grid (column 0 at the right).
// Memoised on the board and the filled letters, so scrolling only moves the viewport rectangle.
const Cells = memo(function Cells(/** @type {CellsProps} */ { board, analysis, filled }) {
  const { rows, cols } = board
  const base = useMemo(() => {
    const out = { block: '', clue: '', answer: '', image: '' }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const type = getCellInfo(board, analysis, r, c, { rtl: true }).type
        if (type in out) out[/** @type {keyof typeof out} */ (type)] += cellPath(r, c, cols)
      }
    }
    return out
  }, [board, analysis, rows, cols])
  const done = useMemo(() => {
    let d = ''
    for (const key of Object.keys(filled)) {
      const [r, c] = key.split(',').map(Number)
      if (filled[key] && r < rows && c < cols) d += cellPath(r, c, cols)
    }
    return d
  }, [filled, rows, cols])
  return (
    <>
      <path className="sv-map-answer" d={base.answer} />
      <path className="sv-map-clue" d={base.clue} />
      <path className="sv-map-image" d={base.image} />
      <path className="sv-map-block" d={base.block} />
      <path className="sv-map-filled" d={done} />
    </>
  )
})

// A thumbnail of the whole board with the visible part outlined. Props in, `onJump(fx, fy)` out; decorative
// (aria-hidden): the zoom buttons and the follow-the-cursor scrolling do everything it does.
export const OverviewMap = memo(function OverviewMap(
  /** @type {OverviewMapProps} */ { board, analysis, filled, viewport, onJump, keepFocus }
) {
  const { rows, cols } = board
  const scale = Math.min(MAX_W / cols, MAX_H / rows)
  // The map's rect as it was on press: a jump scrolls the page, which can move the map under the finger.
  const press = useRef(/** @type {{ box: DOMRect, x: number, y: number, dragging: boolean } | null} */ (null))
  const at = (/** @type {import('react').PointerEvent} */ e, /** @type {boolean} */ smooth) => {
    // Only called during a press.
    const { box } = /** @type {NonNullable<typeof press.current>} */ (press.current)
    onJump((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, smooth)
  }
  return (
    <svg
      className="sv-map"
      aria-hidden="true"
      data-testid="overview-map"
      viewBox={`0 0 ${cols} ${rows}`}
      style={
        /** @type {import('react').CSSProperties} */ ({
          '--map-w': `${cols * scale}px`,
          '--map-h': `${rows * scale}px`,
        })
      }
      onMouseDown={keepFocus}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        press.current = { box: e.currentTarget.getBoundingClientRect(), x: e.clientX, y: e.clientY, dragging: false }
        at(e, true)
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p || !e.currentTarget.hasPointerCapture?.(e.pointerId)) return
        p.dragging ||= Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG_MIN
        if (p.dragging) at(e, false)
      }}
    >
      <Cells board={board} analysis={analysis} filled={filled} />
      {viewport && (
        <rect
          className="sv-map-view"
          x={viewport.x * cols}
          y={viewport.y * rows}
          width={viewport.w * cols}
          height={viewport.h * rows}
        />
      )}
    </svg>
  )
})
