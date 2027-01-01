// @ts-check
// Clue arrow shared by the solver grid and the editor grid.

/** @import { Direction } from '../types.js' */
/** @typedef {ReturnType<typeof import('../boardRender.js').layoutClues>['orientation']} Orientation */

// Unit screen vectors (x right, y down) for mapping the arrow glyphs.
/** @type {Record<Direction, number[]>} */
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

// Each arrow starts at the midpoint of the clue/answer cell border, relative to the clue cell's padding box.
// `inset` is half the border width, so the point lands between the two cells' borders.
/** @type {(inset: number) => Record<Direction, string[]>} */
const borderPoints = (inset) => ({
  up: ['50%', `-${inset}px`],
  down: ['50%', `100% + ${inset}px`],
  left: [`-${inset}px`, '50%'],
  right: [`100% + ${inset}px`, '50%'],
})

// In a split clue cell the tail slides to its own half (layoutClues in boardRender.js; slot 0 = top / left).
// Stacked: only side-pointing arrows move (y = 25%/75%); layoutClues puts up/down ones in the half by their edge.
// Side by side (two arrows on one top/bottom edge): x moves.
/** @param {Direction} entry @param {number} slot @param {Orientation} orientation @param {number} inset */
function borderPoint(entry, slot, orientation, inset) {
  const [x, y] = borderPoints(inset)[entry]
  const along = slot === 0 ? '25%' : '75%'
  if (orientation === 'stacked' && (entry === 'left' || entry === 'right')) return [x, along]
  if (orientation === 'side') return [along, y]
  return [x, y]
}

// Drawn once and mapped by a linear transform, so both shapes share one look. Straight: points down, y maps to entry.
// Bent (path turns after its first cell): down then left, x maps to -turn and y to entry. The tail point is the
// transform origin, pinned to the border, so the arrow runs into the answer cell.
/**
 * @param {{ entry: Direction, turn?: Direction | null, slot: number, orientation: Orientation, inset?: number }} props
 */
export function Arrow({ entry, turn, slot, orientation, inset = 1 }) {
  const [ex, ey] = VEC[entry]
  const matrix = turn ? [-VEC[turn][0], -VEC[turn][1], ex, ey] : [ey, -ex, ex, ey]
  const [ox, oy] = turn ? [10.5, 0] : [6, 0]
  const [bx, by] = borderPoint(entry, slot, orientation, inset)
  // Glyph units to screen: 12px, unless the grid sets --arrow to shrink them with its cells.
  const size = (/** @type {number} */ units) => `calc(var(--arrow, 12px) * ${units / 12})`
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
