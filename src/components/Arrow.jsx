// Clue arrow shared by the solver (SessionPage) and the dev-only author page.

// Unit screen vectors (x right, y down) for mapping the arrow glyphs.
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

// Where each arrow starts: the midpoint of the border between the clue cell
// and the first answer cell, relative to the clue cell's padding box. `inset`
// is half the border width, so the point lands between the two cells' borders.
const borderPoints = (inset) => ({
  up: ['50%', `-${inset}px`],
  down: ['50%', `100% + ${inset}px`],
  left: [`-${inset}px`, '50%'],
  right: [`100% + ${inset}px`, '50%'],
})

// In a split clue cell the tail slides along the border to line up with its
// own half (see layoutClues in boardRender.js; slot 0 = top / left half).
// Stacked halves only move side-pointing arrows (y = 25%/75%); up/down arrows
// stay centred since layoutClues puts them in the half next to their edge.
// Side-by-side halves (two arrows on the same top/bottom edge) move x instead.
function borderPoint(entry, slot, orientation, inset) {
  const [x, y] = borderPoints(inset)[entry]
  const along = slot === 0 ? '25%' : '75%'
  if (orientation === 'stacked' && (entry === 'left' || entry === 'right')) return [x, along]
  if (orientation === 'side') return [along, y]
  return [x, y]
}

// Clue arrows are drawn once in canonical form and mapped onto the real
// direction with a linear transform, so straight and bent arrows share one
// look (2px shaft, 7x10 head). Straight: drawn pointing down; the y axis
// maps to entry. Bent (path turns after its first cell): drawn entering
// downward then turning left; the x axis maps to -turn and y to entry.
// Both shapes start at their tail point (ORIGIN), which is pinned to the
// border and used as the transform origin, so the arrow starts on the
// border and runs into the first answer cell rather than sitting in the clue.
export function Arrow({ entry, turn, slot, orientation, inset = 1 }) {
  const [ex, ey] = VEC[entry]
  const matrix = turn ? [-VEC[turn][0], -VEC[turn][1], ex, ey] : [ey, -ex, ex, ey]
  const [ox, oy] = turn ? [10.5, 0] : [6, 0]
  const [bx, by] = borderPoint(entry, slot, orientation, inset)
  // Glyph units to screen: 12px, unless the grid sets --arrow to shrink them with its cells.
  const size = (units) => `calc(var(--arrow, 12px) * ${units / 12})`
  return (
    <svg
      viewBox="0 0 12 12"
      style={{
        position: 'absolute',
        width: size(12),
        height: size(12),
        zIndex: 1,
        pointerEvents: 'none',
        color: 'var(--ink)',
        left: `calc(${bx} - ${size(ox)})`,
        top: `calc(${by} - ${size(oy)})`,
        transformOrigin: `${size(ox)} ${size(oy)}`,
        transform: `matrix(${matrix.join(', ')}, 0, 0)`,
      }}
    >
      {turn ? (
        <>
          <path d="M10.5 0 V7 H7" fill="none" stroke="currentColor" strokeWidth={2} />
          <polygon points="0,7 7,2 7,12" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M6 0 V5" fill="none" stroke="currentColor" strokeWidth={2} />
          <polygon points="6,12 1,5 11,5" fill="currentColor" />
        </>
      )}
    </svg>
  )
}
