import { describe, expect, it } from 'vitest'
import { DEFAULT_ZOOM, ZOOM_LEVELS, parseZoom, stepZoom } from './zoomLevels'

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
