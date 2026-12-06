import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The hook outside React: state is its initializer, and the store is read without subscribing.
vi.mock('react', () => ({ useState: (init) => [init()], useSyncExternalStore: (_sub, get) => get() }))
vi.mock('./supabaseClient', () => ({ supabase: {} }))
const made = []
vi.mock('./sessionWriter', () => ({
  createSessionWriter: (options) => {
    const writer = { options, kick: vi.fn(), getSnapshot: () => ({}), subscribe: vi.fn(() => () => {}) }
    made.push(writer)
    return writer
  },
}))

const { useSessionWriter } = await import('./useSessionWriter')

function fakeTarget() {
  const handlers = new Map()
  return {
    handlers,
    addEventListener: (type, fn) => {
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type).add(fn)
    },
    removeEventListener: (type, fn) => handlers.get(type)?.delete(fn),
    has: (type) => !!handlers.get(type)?.size,
  }
}

describe('useSessionWriter', () => {
  let win
  let doc
  beforeEach(() => {
    made.length = 0
    win = fakeTarget()
    doc = Object.assign(fakeTarget(), { visibilityState: 'visible' })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the close prompt while any writer is unsaved', () => {
    useSessionWriter('a')
    useSessionWriter('b')
    made[0].options.onUnsaved(true)
    made[1].options.onUnsaved(true)
    expect(win.has('beforeunload')).toBe(true)
    made[0].options.onUnsaved(false)
    expect(win.has('beforeunload')).toBe(true)
    made[1].options.onDispose()
    expect(win.has('beforeunload')).toBe(false)
  })

  it('listens to the window only once subscribed, and stops when disposed', () => {
    const { writer } = useSessionWriter('c')
    expect(win.has('online')).toBe(false)
    expect(doc.has('visibilitychange')).toBe(false)
    writer.subscribe(() => {})
    writer.subscribe(() => {})
    expect(win.handlers.get('online').size).toBe(1)
    expect(doc.has('visibilitychange')).toBe(true)
    made[0].options.onDispose()
    expect(win.has('online')).toBe(false)
    expect(doc.has('visibilitychange')).toBe(false)
  })

  it('hands out the same writer for the same session, and a new one after disposal', () => {
    const first = useSessionWriter('d').writer
    expect(useSessionWriter('d').writer).toBe(first)
    made[0].options.onDispose()
    expect(useSessionWriter('d').writer).not.toBe(first)
  })
})
