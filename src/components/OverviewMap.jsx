import { memo, useMemo } from 'react'
import { getCellInfo } from '../boardRender'

// Column 0 at the right, like the grid.
const cellPath = (r, c, cols) => `M${cols - 1 - c} ${r}h1v1h-1z`

const MAX_W = 96
const MAX_H = 48

// The cells of the map as three SVG paths (one per tone), mirrored like the grid (column 0 at the right).
// Memoised on the board and the filled letters, so scrolling only moves the viewport rectangle.
const Cells = memo(function Cells({ board, analysis, filled }) {
  const { rows, cols } = board
  const base = useMemo(() => {
    const out = { block: '', clue: '', answer: '' }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const type = getCellInfo(board, analysis, r, c, { rtl: true }).type
        if (type in out) out[type] += cellPath(r, c, cols)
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
      <path className="sv-map-block" d={base.block} />
      <path className="sv-map-filled" d={done} />
    </>
  )
})

// A thumbnail of the whole board with the visible part outlined. Props in, `onJump(fx, fy)` out; decorative
// (aria-hidden): the zoom buttons and the follow-the-cursor scrolling do everything it does.
export const OverviewMap = memo(function OverviewMap({ board, analysis, filled, viewport, onJump, keepFocus }) {
  const { rows, cols } = board
  const scale = Math.min(MAX_W / cols, MAX_H / rows)
  const at = (e, smooth) => {
    const box = e.currentTarget.getBoundingClientRect()
    onJump((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, smooth)
  }
  return (
    <svg
      className="sv-map"
      aria-hidden="true"
      data-testid="overview-map"
      viewBox={`0 0 ${cols} ${rows}`}
      style={{ width: cols * scale, height: rows * scale }}
      onMouseDown={keepFocus}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        at(e, true)
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture?.(e.pointerId) && at(e, false)}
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
