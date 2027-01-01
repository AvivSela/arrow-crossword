// @ts-check
// The part of the screen the player can actually see around the solver grid, and how to scroll it.
// Shared by cursor-follow and the overview map so the clue bar and keyboard rules live in one place.
// Rects and scrollBy deltas only, so it is the same in RTL.

// { left, right, top, bottom } in viewport coordinates: `scroller` clipped to the window, below the sticky
// clue bar and the site's sticky header, above an overlaid on-screen keyboard (the visual viewport is shorter than the window on iOS),
// and inside the visual viewport sideways (it is narrower than the window under page zoom).
/** @param {Element} scroller */
export function visibleArea(scroller) {
  const box = scroller.getBoundingClientRect()
  const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
  // The site pages' header stays over the content; the game page's scrolls away with it.
  const header = document.querySelector('.lp-header')
  const covered = header && getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().bottom : 0
  const vv = window.visualViewport
  return {
    // The visual viewport's offsets are added because rects are relative to the layout viewport.
    left: Math.max(box.left, vv ? vv.offsetLeft : 0, 0),
    right: Math.min(box.right, vv ? vv.offsetLeft + vv.width : window.innerWidth),
    top: Math.max(bar ? bar.bottom : 0, covered, vv ? vv.offsetTop : 0, 0),
    bottom: vv ? vv.offsetTop + vv.height : window.innerHeight,
  }
}

// Scrolls the grid sideways and the page vertically; instant under prefers-reduced-motion or when not `smooth`.
// 'instant', not 'auto': 'auto' follows the stylesheet's smooth scrolling.
/** @param {Element} scroller @param {number} dx @param {number} dy */
export function scrollViewBy(scroller, dx, dy, smooth = true) {
  const behavior = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
  if (dx) scroller.scrollBy({ left: dx, behavior })
  if (dy) window.scrollBy({ top: dy, behavior })
}
