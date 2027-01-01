// @vitest-environment jsdom
// The solver page around its hooks: the route, the status screens and the effects.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { BOARD_ID, SESSION_ID, board, mocks, renderPage, reset, select } from './sessionPageHarness'
import en from './copy/en'

const s = en.solver

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

beforeEach(reset)
afterEach(cleanup)

const button = (name) => screen.getByRole('button', { name })
const game = { boardId: BOARD_ID, sessionId: SESSION_ID }

describe('the address', () => {
  it('drops whatever followed the session id', async () => {
    const { router } = await renderPage({ hash: `#${SESSION_ID}).?x=1` })
    expect(router.state.location.hash).toBe(`#${SESSION_ID}`)
    expect(screen.getByRole('grid')).toBeTruthy()
  })

  it('offers a new game on a link with no whole id', async () => {
    await renderPage({ hash: '#1111' })
    expect(screen.getByRole('heading', { name: s.noSession })).toBeTruthy()
    fireEvent.click(button(s.newSession))
    expect(mocks.state.start.start).toHaveBeenCalled()
    expect(mocks.startArgs).toHaveBeenLastCalledWith(BOARD_ID, board.title)
  })

  it('says a board is missing', async () => {
    mocks.boardRead.mockResolvedValue({ data: null, error: null })
    await renderPage({ hash: '' })
    expect(screen.getByRole('heading', { name: en.board.missing })).toBeTruthy()
  })

  it.each([
    ['an error result', () => mocks.boardRead.mockResolvedValueOnce({ data: null, error: {} })],
    ['a rejected read', () => mocks.boardRead.mockRejectedValueOnce(new Error('offline'))],
  ])('reads the board again after %s', async (_, fail) => {
    fail()
    await renderPage({ hash: '' })
    expect(screen.getByRole('heading', { name: en.board.error })).toBeTruthy()
    await act(async () => fireEvent.click(button(en.board.retry)))
    expect(screen.getByRole('heading', { name: s.noSession })).toBeTruthy()
    expect(mocks.boardRead).toHaveBeenCalledTimes(2)
  })
})

describe('status screens', () => {
  const show = async (status) => {
    mocks.state.session.status = status
    return renderPage()
  }

  it('says it is loading, and clears no game', async () => {
    await show('loading')
    expect(screen.getByRole('status').textContent).toBe(en.board.loading)
    expect(screen.queryByRole('grid')).toBeNull()
    expect(mocks.clearLastGame).not.toHaveBeenCalled()
  })

  it('retries after a failed load', async () => {
    await show('error')
    fireEvent.click(button(en.board.retry))
    expect(mocks.state.session.retry).toHaveBeenCalled()
  })

  it('shows a missing board with a way back only', async () => {
    await show('no-board')
    expect(screen.getByRole('heading', { name: en.board.missing })).toBeTruthy()
    expect(screen.getByRole('link', { name: en.board.back }).getAttribute('href')).toBe('/play')
    expect(screen.queryByRole('button', { name: en.board.retry })).toBeNull()
  })

  it('offers a new game when this one is not found, and forgets it', async () => {
    mocks.state.start = { start: vi.fn(), starting: true, failed: 'startFailed' }
    await show('no-session')
    expect(button(en.board.starting).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe(en.board.startFailed)
    expect(mocks.clearLastGame).toHaveBeenCalledWith(game)
  })
})

describe('other players', () => {
  it('sends the cursor square, and none without a selection', async () => {
    const page = await renderPage()
    expect(mocks.state.players.sendCursor).toHaveBeenLastCalledWith(null)
    select('w', 1)
    page.update()
    expect(mocks.state.players.sendCursor).toHaveBeenLastCalledWith('2,2')
  })

  it('sends null once solved, and forgets the game', async () => {
    select('w')
    const page = await renderPage()
    expect(mocks.state.players.sendCursor).toHaveBeenLastCalledWith('2,1')
    expect(mocks.clearLastGame).not.toHaveBeenCalled()
    mocks.state.session.solved = true
    page.update()
    expect(mocks.state.players.sendCursor).toHaveBeenLastCalledWith(null)
    expect(mocks.clearLastGame).toHaveBeenCalledWith(game)
  })

  it('shows them on the grid until the board is solved', async () => {
    mocks.state.players.others = [{ clientId: 'a', name: 'Noa' }]
    mocks.state.players.cursors = new Map([['a', '2,1']])
    const page = await renderPage()
    expect(page.container.querySelectorAll('.sv-peer')).toHaveLength(1)
    mocks.state.session.solved = true
    page.update()
    expect(page.container.querySelectorAll('.sv-peer')).toHaveLength(0)
  })

  it('says when my name was changed by a clash', async () => {
    mocks.state.players.notice = { from: 'Dana', to: 'Dana 2' }
    await renderPage()
    expect(screen.getByText(s.nameClash('Dana', 'Dana 2'))).toBeTruthy()
  })
})

describe('a finished game', () => {
  const solve = async (extra = {}) => {
    const page = await renderPage()
    Object.assign(mocks.state.session, { solved: true, ...extra })
    page.update()
    return page
  }

  it('celebrates, then moves focus to the solved line', async () => {
    await solve()
    expect(screen.queryByText(s.solvedLine)).toBeNull()
    fireEvent.click(button(s.viewGrid))
    expect(document.activeElement).toBe(screen.getByText(s.solvedLine))
    expect(screen.queryByRole('button', { name: s.viewGrid })).toBeNull()
  })

  it('plays again from this game', async () => {
    await solve()
    expect(mocks.startArgs).toHaveBeenCalledWith(BOARD_ID, board.title, SESSION_ID)
    fireEvent.click(button(s.playAgain))
    expect(mocks.state.start.start).toHaveBeenCalled()
  })

  it('does not celebrate one opened finished, nor take focus', async () => {
    await solve({ openedFinished: true, usedReveal: true })
    expect(screen.queryByRole('button', { name: s.viewGrid })).toBeNull()
    expect(document.activeElement).not.toBe(screen.getByText(s.completedLine))
  })

  it('turns pinch zoom and the skip to the grid off', async () => {
    const page = await renderPage()
    expect(mocks.pinch.mock.lastCall[2].enabled).toBe(true)
    fireEvent.click(screen.getByRole('link', { name: en.skipToBoard }))
    expect(mocks.state.cursor.enterGrid).toHaveBeenCalled()
    mocks.state.session.solved = true
    page.update()
    expect(mocks.pinch.mock.lastCall[2].enabled).toBe(false)
    expect(screen.queryByRole('link', { name: en.skipToBoard })).toBeNull()
  })
})

describe('the large picture', () => {
  const openPicture = async (detail) => {
    select('img')
    const page = await renderPage()
    const enlarge = button(s.enlarge)
    fireEvent.click(enlarge, { detail })
    expect(screen.getByRole('dialog', { name: 'חתול' })).toBeTruthy()
    fireEvent.click(button(s.close))
    expect(screen.queryByRole('dialog')).toBeNull()
    return { page, enlarge }
  }

  it('returns focus to the input after a pointer click', async () => {
    const { page } = await openPicture(1)
    expect(document.activeElement).toBe(page.container.querySelector('input'))
  })

  it('returns focus to the button after a keyboard press', async () => {
    const { enlarge } = await openPicture(0)
    expect(document.activeElement).toBe(enlarge)
  })
})

describe('the rest of the page', () => {
  it('asks to invite on a game opened for that, then focuses the invite button', async () => {
    await renderPage({ state: { invite: true } })
    expect(screen.getByRole('dialog', { name: s.inviteTitle })).toBeTruthy()
    fireEvent.click(button(s.close))
    expect(document.activeElement).toBe(button(s.invite))
  })

  it('hands the grid scroller to the opening view and pinch zoom', async () => {
    const { container } = await renderPage()
    const scroller = container.querySelector('.sv-scroll')
    expect(mocks.openOnClue).toHaveBeenLastCalledWith(scroller)
    expect(mocks.pinch.mock.lastCall.slice(0, 2)).toEqual([container.querySelector('.sv-frame'), scroller])
  })

  it('keeps the cursor through a zoom button, and jumps words', async () => {
    const { container } = await renderPage()
    fireEvent.click(button(s.zoomIn))
    expect(mocks.log).toEqual(['keepThroughZoom'])
    expect(container.querySelector('.sv-frame').dataset.zoom).not.toBe('1')
    fireEvent.click(button(s.prevClue))
    fireEvent.click(button(s.nextClue))
    expect(mocks.state.cursor.jumpWord.mock.calls).toEqual([[-1], [1]])
  })

  it('focuses the input after a sync notice is closed', async () => {
    mocks.state.session.notices = ['rejected']
    await renderPage()
    fireEvent.click(button(s.dismiss))
    expect(mocks.log).toEqual(['dismissNotice:rejected', 'focusInput'])
  })
})
