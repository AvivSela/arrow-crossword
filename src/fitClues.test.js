import { describe, it, expect } from 'vitest'
import { linesThatFit } from './fitClues.js'

describe('linesThatFit', () => {
  it('counts the whole lines in the box', () => expect(linesThatFit(30, 8)).toBe(3))
  it('allows for rounding of the box height', () => expect(linesThatFit(23.6, 8)).toBe(3))
  it('keeps one line in a box lower than a line', () => expect(linesThatFit(4, 8)).toBe(1))
})
