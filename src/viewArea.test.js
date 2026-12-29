import { afterEach, describe, expect, it, vi } from 'vitest'
import { visibleArea } from './viewArea'

const scroller = { getBoundingClientRect: () => ({ left: 10, right: 350, top: 0, bottom: 900 }) }

describe('visibleArea', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is clipped to the visual viewport on all sides under page zoom', () => {
    vi.stubGlobal('document', { querySelector: () => null })
    vi.stubGlobal('window', {
      innerWidth: 360,
      innerHeight: 640,
      visualViewport: { offsetLeft: 40, offsetTop: 100, width: 180, height: 320 },
    })
    expect(visibleArea(scroller)).toEqual({ left: 40, right: 220, top: 100, bottom: 420 })
  })

  it('stays below a sticky page header', () => {
    const header = { getBoundingClientRect: () => ({ bottom: 62 }) }
    vi.stubGlobal('document', { querySelector: (selector) => (selector === '.lp-header' ? header : null) })
    vi.stubGlobal('getComputedStyle', () => ({ position: 'sticky' }))
    vi.stubGlobal('window', { innerWidth: 320, innerHeight: 640 })
    expect(visibleArea(scroller).top).toBe(62)
  })

  it('falls back to the window without a visual viewport', () => {
    vi.stubGlobal('document', { querySelector: () => null })
    vi.stubGlobal('window', { innerWidth: 320, innerHeight: 640 })
    expect(visibleArea(scroller)).toEqual({ left: 10, right: 320, top: 0, bottom: 640 })
  })
})
