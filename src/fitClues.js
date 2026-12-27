// Callback refs for a grid: shrink each clue from its CSS size (in the solver, the print's
// ~0.25 x cell) just enough to fit its box, never below the grid's floor, and refit on resize.
// An editor clue (its text in .au-clue__text) that still doesn't fit is cut at a line with an ellipsis.
const SOLVER_MIN_PX = 6
const EDITOR_MIN_PX = 8 // also the CSS minimum of .au-clue
const STEP = 0.25

function fits(el) {
  return el.scrollHeight <= el.clientHeight + 0.5 && el.scrollWidth <= el.clientWidth + 0.5
}

// Whole lines in a box of this height, at least one.
export function linesThatFit(height, lineHeight) {
  return Math.max(1, Math.floor((height + 0.5) / lineHeight))
}

function setClamp(text, lines) {
  text.style.webkitLineClamp = lines ?? ''
  text.toggleAttribute('data-clamped', lines != null)
}

function clamp(el, text) {
  const box = getComputedStyle(el)
  const height = el.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom)
  setClamp(text, linesThatFit(height, parseFloat(getComputedStyle(text).lineHeight)))
}

function fit(grid, selector, minPx) {
  const clues = [...grid.querySelectorAll(selector)]
  for (const el of clues) {
    el.style.fontSize = ''
    const text = el.querySelector('.au-clue__text')
    if (text) setClamp(text, null)
  }
  for (const el of clues) {
    let size = parseFloat(getComputedStyle(el).fontSize)
    while (!fits(el) && size > minPx) {
      size = Math.max(minPx, size - STEP)
      el.style.fontSize = `${size}px`
    }
    const text = el.querySelector('.au-clue__text')
    if (text && !fits(el)) clamp(el, text)
  }
}

// React 18 ignores a callback ref's return value, so the observers live here. `watchText` also
// refits when the grid's clues change, for the editor, where they are typed.
function fitter(selector, minPx, { watchText = false } = {}) {
  let observers = []
  return (grid) => {
    for (const o of observers) o.disconnect()
    observers = []
    if (!grid) return
    const refit = () => fit(grid, selector, minPx)
    const size = new ResizeObserver(refit)
    size.observe(grid)
    observers.push(size)
    if (watchText) {
      // Attributes are left out: fit() writes style, which would call it again.
      const text = new MutationObserver(refit)
      text.observe(grid, { subtree: true, childList: true, characterData: true })
      observers.push(text)
    }
    document.fonts?.ready.then(refit)
  }
}

export const fitClues = fitter('.sv-clue', SOLVER_MIN_PX)
export const fitEditorClues = fitter('.au-clue', EDITOR_MIN_PX, { watchText: true })
