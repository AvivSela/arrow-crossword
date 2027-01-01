// @ts-check
import { useEffect, useState } from 'react'
import { cellKey } from '../boardRender'
import { DEMO_BOARD } from './demoPuzzle'

/** @import { Placement } from '../types.js' */

export const STEP_MS = 900

// The word it fills: דרום, which crosses three of the others.
const WORD = /** @type {Placement} */ (DEMO_BOARD.placements.find((p) => p.id === 'p9'))
const KEYS = WORD.path.map(({ r, c }) => cellKey(r, c))
const LETTERS = [...WORD.snapshot.answer]
// Nothing, then a letter a step, then the word held for a few steps before it starts again.
const ROUND = 1 + LETTERS.length + 4

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')

// The simulated second player of the home page's board. `letters` is what it has on the board (cell key -> letter)
// and `cell` where it is. With reduced motion (`still`) the word is simply there.
export function useDemoPartner() {
  const [still, setStill] = useState(() => !!reducedMotion()?.matches)
  const [paused, setPaused] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    const query = reducedMotion()
    const onChange = () => setStill(query.matches)
    query?.addEventListener?.('change', onChange)
    return () => query?.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    if (still || paused) return
    const timer = setTimeout(() => setStep((n) => (n + 1) % ROUND), STEP_MS)
    return () => clearTimeout(timer)
  }, [still, paused, step])

  const count = still ? LETTERS.length : Math.min(step, LETTERS.length)
  return {
    letters: Object.fromEntries(KEYS.slice(0, count).map((key, i) => [key, LETTERS[i]])),
    cell: count ? KEYS[count - 1] : null,
    still,
    paused,
    toggle: () => setPaused((p) => !p),
  }
}
