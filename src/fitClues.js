// Callback ref for the grid: shrinks each clue from its CSS size (the print's
// ~0.25 x cell) just enough to fit its box, never below MIN_PX, and refits on resize.
const MIN_PX = 6
const STEP = 0.25

function fits(el) {
  return el.scrollHeight <= el.clientHeight + 0.5 && el.scrollWidth <= el.clientWidth + 0.5
}

function fit(grid) {
  const clues = [...grid.querySelectorAll('.sv-clue')]
  for (const el of clues) el.style.fontSize = ''
  for (const el of clues) {
    let size = parseFloat(getComputedStyle(el).fontSize)
    while (!fits(el) && size > MIN_PX) {
      size -= STEP
      el.style.fontSize = `${size}px`
    }
  }
}

// React 18 ignores a callback ref's return value, so the observer lives here.
let observer = null

export function fitClues(grid) {
  observer?.disconnect()
  observer = null
  if (!grid) return
  observer = new ResizeObserver(() => fit(grid))
  observer.observe(grid)
  document.fonts?.ready.then(() => fit(grid))
}
