// @vitest-environment jsdom
// The home page's board: the visitor's letters, and the simulated second player's around them.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import DemoBoard from './DemoBoard'
import { STEP_MS } from './useDemoPartner'
import he from '../copy/he'

// The grid's picture cells reach Storage, whose client needs the Supabase variables that CI does not set.
vi.mock('../boardImages', () => ({ imageUrl: (src) => src }))

const reduced = (matches) =>
  vi.stubGlobal('matchMedia', (query) => ({ matches: matches && query.includes('reduced-motion') }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  reduced(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const steps = (n) => {
  for (let i = 0; i < n; i++) act(() => vi.advanceTimersByTime(STEP_MS))
}
const cell = (key) => document.getElementById(`sv-cell-${key}`)
const letter = (key) => cell(key).querySelector('.sv-letter')?.textContent ?? ''
const word = () => ['2-2', '3-2', '4-2', '5-2'].map(letter).join('')
const pause = () => screen.getByRole('button', { name: he.hero.demoPause })
const type = (text) => {
  const input = screen.getByRole('textbox')
  fireEvent.change(input, { target: { value: text } })
}
const renderBoard = () => render(<DemoBoard t={he} lang="he" />)

describe('DemoBoard', () => {
  for (const key of ['Backspace', 'Delete'])
    it(`lets ${key} erase a letter of the second player`, () => {
      renderBoard()
      steps(3)
      fireEvent.click(pause())
      fireEvent.click(cell('4-2'))
      fireEvent.keyDown(screen.getByRole('textbox'), { key })
      expect(letter('4-2')).toBe('')
    })

  it('has the second player fill a word, named and marked, then start again', () => {
    renderBoard()
    expect(word()).toBe('')
    steps(1)
    expect(word()).toBe('ד')
    steps(3)
    expect(word()).toBe('דרומ')
    expect(cell('5-2').querySelector('.sv-peer-mark').dataset.mark).toBe('ה')
    expect(cell('5-2').getAttribute('aria-label')).toContain(he.hero.demoName)
    expect(cell('2-2').querySelector('.sv-letter').className).toContain('sv-letter--theirs')
    expect(screen.getByText(he.hero.demoName)).toBeTruthy()
    steps(5)
    expect(word()).toBe('')
    steps(4)
    expect(word()).toBe('דרומ')
  })

  it('pauses and resumes', () => {
    renderBoard()
    steps(1)
    fireEvent.click(pause())
    expect(pause().getAttribute('aria-pressed')).toBe('true')
    steps(5)
    expect(word()).toBe('ד')
    fireEvent.click(pause())
    steps(3)
    expect(word()).toBe('דרומ')
  })

  it("never replaces or erases the visitor's letters, or moves their cursor or focus", () => {
    renderBoard()
    // The visitor's own word crosses the second player's on its first square.
    fireEvent.click(cell('2-2'))
    type('ס')
    const cursor = () => document.querySelector('[aria-selected="true"]').id
    const [at, focused] = [cursor(), document.activeElement]
    for (let i = 0; i < 20; i++) {
      steps(1)
      expect(letter('2-2')).toBe('ס')
    }
    expect(cell('2-2').querySelector('.sv-letter').className).toBe('sv-letter')
    expect(cursor()).toBe(at)
    expect(document.activeElement).toBe(focused)
  })

  it('takes no focus by itself', () => {
    renderBoard()
    steps(10)
    expect(document.activeElement).toBe(document.body)
  })

  it('shows the word still, with nothing to pause, under reduced motion', () => {
    reduced(true)
    renderBoard()
    expect(word()).toBe('דרומ')
    expect(vi.getTimerCount()).toBe(0)
    expect(screen.queryByRole('button', { name: he.hero.demoPause })).toBeNull()
  })
})
