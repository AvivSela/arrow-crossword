// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { usePinchZoom } from './usePinchZoom'
import { pinchSteps } from './zoomLevels'

let frame, grid, input, scroller, onSteps

const rect = (left, top, width, height) => () => ({ left, top, width, height })

beforeEach(() => {
  vi.useFakeTimers()
  frame = document.createElement('div')
  grid = Object.assign(document.createElement('div'), { className: 'sv-grid' })
  input = document.createElement('input')
  frame.append(grid, input)
  document.body.append(frame)
  frame.getBoundingClientRect = rect(10, 20, 300, 300)
  grid.getBoundingClientRect = rect(10, 20, 200, 100)
  scroller = { scrollBy: vi.fn() }
  onSteps = vi.fn()
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  frame.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const mount = (props = {}) =>
  renderHook((p) => usePinchZoom(p.frame, p.scroller, p), {
    initialProps: { frame, scroller, enabled: true, zoom: 'fit', onSteps, ...props },
  })

const fire = (target, type, id, x, y = 70, pointerType = 'touch') =>
  target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType, clientX: x, clientY: y, bubbles: true }))
const down = (id, x, target = grid, pointerType) => fire(target, 'pointerdown', id, x, 70, pointerType)
const move = (id, x) => fire(window, 'pointermove', id, x)
const up = (id, type = 'pointerup') => fire(window, type, id, 0)

// Two fingers 100px apart, centred on (110, 70).
const twoFingers = () => {
  down(1, 60)
  down(2, 160)
}
// Moves the second finger so the fingers end up `d` apart.
const spread = (d) => move(2, 60 + d)
const release = (type) => {
  up(1, type)
  up(2, type)
}

const untouched = () => {
  expect(frame.style.transform).toBe('')
  expect(onSteps).not.toHaveBeenCalled()
}

describe('usePinchZoom ignores', () => {
  it('a mouse', () => {
    mount()
    down(1, 60, grid, 'mouse')
    down(2, 160, grid, 'mouse')
    spread(200)
    release()
    untouched()
  })

  it('touches while disabled', () => {
    mount({ enabled: false })
    twoFingers()
    spread(200)
    release()
    untouched()
  })

  it('a finger that starts on the hidden input', () => {
    mount()
    down(1, 60, input)
    down(2, 160)
    spread(200)
    release()
    untouched()
  })

  it('one finger', () => {
    mount()
    down(1, 60)
    move(1, 300)
    up(1)
    untouched()
  })

  it('a change under the threshold', () => {
    mount()
    twoFingers()
    spread(111)
    expect(frame.style.transform).toBe('')
    release()
    untouched()
  })

  it('a null frame', () => {
    expect(() => mount({ frame: null }).unmount()).not.toThrow()
  })
})

describe('usePinchZoom pinching', () => {
  it('scales from the point between the fingers, within limits', () => {
    mount()
    twoFingers()
    spread(150)
    expect(frame.style.transform).toBe('scale(1.5)')
    expect(frame.style.transformOrigin).toBe('100px 50px')
    spread(900)
    expect(frame.style.transform).toBe('scale(2.2)')
    spread(10)
    expect(frame.style.transform).toBe('scale(0.5)')
  })

  it('measures from where a lone finger is now, not where it landed', () => {
    mount()
    down(1, 0)
    move(1, 60)
    down(2, 160)
    spread(200)
    expect(frame.style.transform).toBe('scale(2)')
  })

  it('sets the level once on release and clears the transform', () => {
    mount()
    twoFingers()
    spread(220)
    release()
    expect(frame.style.transform).toBe('')
    expect(frame.style.transformOrigin).toBe('')
    expect(onSteps.mock.calls).toEqual([[pinchSteps(2.2)]])
  })

  it('leaves the zoom alone when the browser cancels the gesture', () => {
    mount()
    twoFingers()
    spread(200)
    release('pointercancel')
    untouched()
  })
})

describe('usePinchZoom anchor', () => {
  // A pinch centred on (160, 70) when it ends: 0.75 across and 0.5 down the grid.
  const pinch = () => {
    twoFingers()
    spread(200)
    release()
  }
  const grow = () => (grid.getBoundingClientRect = rect(10, 20, 400, 200))

  it('scrolls the board point back under the fingers after the level changes', () => {
    const hook = mount()
    pinch()
    grow()
    hook.rerender({ frame, scroller, enabled: true, zoom: 'large', onSteps })
    expect(scroller.scrollBy).toHaveBeenCalledWith({ left: 150, behavior: 'instant' })
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 50, behavior: 'instant' })
  })

  it('is dropped when no level change follows', () => {
    const hook = mount()
    pinch()
    vi.advanceTimersToNextFrame()
    grow()
    hook.rerender({ frame, scroller, enabled: true, zoom: 'large', onSteps })
    expect(scroller.scrollBy).not.toHaveBeenCalled()
  })

  it('is not kept if zooming is disabled by the time the fingers lift', () => {
    const hook = mount()
    twoFingers()
    spread(200)
    hook.rerender({ frame, scroller, enabled: false, zoom: 'fit', onSteps })
    release()
    grow()
    hook.rerender({ frame, scroller, enabled: false, zoom: 'large', onSteps })
    expect(scroller.scrollBy).not.toHaveBeenCalled()
  })

  it('does nothing if the grid is gone', () => {
    const hook = mount()
    pinch()
    grid.remove()
    hook.rerender({ frame, scroller, enabled: true, zoom: 'large', onSteps })
    expect(scroller.scrollBy).not.toHaveBeenCalled()
  })
})

describe('usePinchZoom unmount', () => {
  it('clears the transform and stops listening', () => {
    const hook = mount()
    twoFingers()
    spread(200)
    hook.unmount()
    expect(frame.style.transform).toBe('')
    spread(150)
    release()
    untouched()
  })
})
