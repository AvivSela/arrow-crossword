import { describe, expect, it } from 'vitest'
import { DEFAULT_ZOOM, ZOOM_LEVELS, parseZoom, pinchSteps, stepZoom } from './zoomLevels'

describe('zoom levels', () => {
  it('lists fit, comfortable, large with comfortable as the default', () => {
    expect(ZOOM_LEVELS).toEqual(['fit', 'comfortable', 'large'])
    expect(DEFAULT_ZOOM).toBe('comfortable')
  })
  it('steps up and down and stops at the ends', () => {
    expect(stepZoom('comfortable', 1)).toBe('large')
    expect(stepZoom('comfortable', -1)).toBe('fit')
    expect(stepZoom('large', 1)).toBe('large')
    expect(stepZoom('fit', -1)).toBe('fit')
  })
  it('falls back to the default for an unknown level', () => {
    expect(stepZoom('banana', 1)).toBe('comfortable')
  })
  it('parses a stored value, falling back to the default when invalid', () => {
    expect(parseZoom('large')).toBe('large')
    expect(parseZoom('fit')).toBe('fit')
    expect(parseZoom('banana')).toBe('comfortable')
    expect(parseZoom(null)).toBe('comfortable')
  })
})

describe('pinchSteps', () => {
  it('snaps a small pinch back to no change', () => {
    expect(pinchSteps(1)).toBe(0)
    expect(pinchSteps(1.15)).toBe(0)
    expect(pinchSteps(0.87)).toBe(0)
  })
  it('moves one level for a clear pinch out or in', () => {
    expect(pinchSteps(1.5)).toBe(1)
    expect(pinchSteps(0.65)).toBe(-1)
  })
  it('moves two levels for a long pinch and ignores nonsense', () => {
    expect(pinchSteps(2.2)).toBe(2)
    expect(pinchSteps(0)).toBe(0)
    expect(pinchSteps(NaN)).toBe(0)
  })
})
