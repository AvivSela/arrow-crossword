// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LAST_GAME_KEY, clearLastGame, gamePath, getLastGame, setLastGame } from './lastGame'

const game = { boardId: 'b1', sessionId: 's1', title: 'שבת' }

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('lastGame', () => {
  it('keeps one game, the latest', () => {
    expect(getLastGame()).toBeNull()
    setLastGame(game)
    setLastGame({ ...game, sessionId: 's2' })
    expect(getLastGame()).toEqual({ ...game, sessionId: 's2' })
  })

  it('forgets only the game named, by board and session', () => {
    setLastGame(game)
    clearLastGame({ boardId: 'b1', sessionId: 'other' })
    clearLastGame({ boardId: 'other', sessionId: 's1' })
    expect(getLastGame()).toEqual(game)
    clearLastGame(game)
    expect(localStorage.getItem(LAST_GAME_KEY)).toBeNull()
  })

  it('reads a missing title as blank', () => {
    setLastGame({ boardId: 'b1', sessionId: 's1', title: null })
    expect(getLastGame().title).toBe('')
  })

  it.each(['nonsense', 'null', '{}', '{"boardId":"b1"}', '[1]'])('ignores the stored value %s', (raw) => {
    localStorage.setItem(LAST_GAME_KEY, raw)
    expect(getLastGame()).toBeNull()
  })

  it('tolerates a blocked storage', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'])
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked')
      })
    expect(() => setLastGame(game)).not.toThrow()
    expect(getLastGame()).toBeNull()
    expect(() => clearLastGame(game)).not.toThrow()
  })

  it('builds the address with the session id in the fragment', () => {
    expect(gamePath(game)).toBe('/b/b1/s#s1')
  })
})
