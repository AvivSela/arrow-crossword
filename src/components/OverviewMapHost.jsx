// @ts-check
import { OverviewMap } from './OverviewMap'
import { useGridViewport } from '../useGridViewport'
import { overflows } from '../overviewMath'

// Owns the scroll-driven viewport state, so a scroll frame re-renders only the map, not the solver and grid.
// Shown only while part of the board is out of view.
/**
 * @param {Omit<import('./OverviewMap.jsx').OverviewMapProps, 'viewport' | 'onJump'> & { scroller: Element }} props
 */
export function OverviewMapHost({ scroller, ...props }) {
  const { viewport, jump } = useGridViewport(scroller)
  if (!overflows(viewport)) return null
  return <OverviewMap {...props} viewport={viewport} onJump={jump} />
}
