// @vitest-environment jsdom
// Check, Reveal, pencil mode and what the clue bar and live regions say.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, screen } from '@testing-library/react'
import { mocks, renderPage, reset, select } from './sessionPageHarness'
import en from './copy/en'

const s = en.solver

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
)

beforeEach(() => {
  reset()
  select('w')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const button = (name) => screen.getByRole('button', { name, exact: true })
const click = (...names) => names.forEach((name) => fireEvent.click(button(name)))

describe('Check', () => {
  it.each([
    ['cell', s.cell, '2,1', 'focusInput'],
    ['word', s.word, '2,1', 'focusInput'],
    ['board', s.wholeBoard, '2,1', 'goToCell:2,1'],
    ['board', s.wholeBoard, undefined, 'focusInput'],
  ])('of the %s shares the letters first (%s, first wrong %s)', async (scope, label, firstWrong, after) => {
    mocks.state.checkResult.firstWrong = firstWrong
    await renderPage()
    click(s.check, label)
    expect(mocks.log).toEqual(['share', `scopeKeys:${scope}`, 'checkKeys', after])
    expect(mocks.state.session.checkKeys).toHaveBeenCalledWith([`keys-of-${scope}`])
  })

  it('announces each result as a new node', async () => {
    await renderPage()
    click(s.check, s.cell)
    const first = screen.getByText(s.checkResult(mocks.state.checkResult))
    expect(first.parentElement.getAttribute('aria-live')).toBe('polite')
    click(s.check, s.cell)
    expect(screen.getByText(s.checkResult(mocks.state.checkResult))).not.toBe(first)
  })

  it('shows the line about pencil letters for 4 seconds, from the last Check', async () => {
    vi.useFakeTimers()
    mocks.state.session.pencil = { '2,2': 'ב' }
    mocks.state.checkResult.penciled = ['2,2']
    const { container } = await renderPage()
    const line = () => container.querySelector('.sv-checked')
    const wait = (ms) => act(() => vi.advanceTimersByTime(ms))
    click(s.check, s.cell)
    expect(line().textContent).toBe(s.checkResult(mocks.state.checkResult))
    wait(3000)
    click(s.check, s.cell)
    wait(3999)
    expect(line()).toBeTruthy()
    wait(1)
    expect(line()).toBeNull()
    // Screen readers keep it.
    expect(screen.getByText(s.checkResult(mocks.state.checkResult))).toBeTruthy()
  })

  it('drops the line once none of those letters is in pencil', async () => {
    mocks.state.session.pencil = { '2,2': 'ב' }
    mocks.state.checkResult.penciled = ['2,2']
    const page = await renderPage()
    click(s.check, s.cell)
    expect(page.container.querySelector('.sv-checked')).toBeTruthy()
    mocks.state.session.pencil = {}
    page.update()
    expect(page.container.querySelector('.sv-checked')).toBeNull()
  })
})

describe('Reveal', () => {
  it.each([
    ['cell', s.cell],
    ['word', s.word],
  ])('of the %s shares the letters first', async (scope, label) => {
    await renderPage()
    click(s.reveal, label, s.revealConfirm)
    expect(mocks.log).toEqual(['share', `scopeKeys:${scope}`, 'revealKeys', 'focusInput'])
    expect(mocks.state.session.revealKeys).toHaveBeenCalledWith([`keys-of-${scope}`])
  })

  it('warns that others will see it', async () => {
    mocks.state.players.others = [{ clientId: 'a', name: 'Noa' }]
    await renderPage()
    click(s.reveal, s.cell)
    expect(screen.getByText(s.confirmRevealAll.cell)).toBeTruthy()
  })
})

describe('pencil mode', () => {
  const pencil = () => screen.getByRole('button', { name: new RegExp(s.pencil) })
  const altP = (init = {}) => {
    const event = createEvent.keyDown(window, { altKey: true, code: 'KeyP', ...init })
    fireEvent(window, event)
    return event.defaultPrevented
  }
  const mode = () => mocks.cursorArgs.mock.lastCall[0].pencilMode

  it('toggles with Alt+P', async () => {
    await renderPage()
    expect(altP()).toBe(true)
    expect(pencil().getAttribute('aria-pressed')).toBe('true')
    expect(mode()).toBe(true)
    altP()
    expect(mode()).toBe(false)
  })

  it('ignores Alt+P while composing, and other keys', async () => {
    await renderPage()
    expect(altP({ isComposing: true })).toBe(false)
    expect(altP({ altKey: false })).toBe(false)
    expect(altP({ code: 'KeyO' })).toBe(false)
    expect(mode()).toBe(false)
  })

  it('ignores Alt+P on a solved board', async () => {
    const page = await renderPage()
    mocks.state.session.solved = true
    page.update()
    expect(altP()).toBe(false)
    expect(mode()).toBe(false)
    expect(pencil().disabled).toBe(true)
  })

  it('toggles with the button, which gives the input focus', async () => {
    await renderPage()
    fireEvent.click(pencil())
    expect(mode()).toBe(true)
    expect(mocks.log).toEqual(['focusInput'])
  })
})

describe('clue bar and live regions', () => {
  it('counts the filled squares and says where the cursor is', async () => {
    mocks.state.session.filled = { '2,1': 'א' }
    const page = await renderPage()
    expect(page.container.querySelector('.sv-cluebar-count').textContent).toBe('1/2')
    expect(screen.getByText(s.square(1, 2, 'א', false))).toBeTruthy()
    select('w', 1)
    mocks.state.session.pencil = { '2,2': 'ב' }
    page.update()
    expect(screen.getByText(s.square(2, 2, 'ב', true))).toBeTruthy()
  })

  it('shows the hint with no word selected', async () => {
    Object.assign(mocks.state.cursor, { active: null, activePlacement: null, activeCell: null })
    await renderPage()
    expect(screen.getByText(s.clueHint)).toBeTruthy()
  })

  const full = { '1,1': 'ג', '1,2': 'ד', '2,1': 'א' }

  it('says pencil letters are not counted', async () => {
    mocks.state.session.filled = full
    mocks.state.session.pencil = { '2,2': 'ב' }
    await renderPage()
    expect(screen.getByText(s.pencilNotCounted)).toBeTruthy()
    expect(screen.queryByRole('button', { name: s.checkBoard })).toBeNull()
  })

  it('offers a board Check on a full wrong board', async () => {
    mocks.state.session.filled = { ...full, '2,2': 'ג' }
    mocks.state.checkResult.firstWrong = '2,2'
    await renderPage()
    expect(screen.getByText(s.fullNotSolved)).toBeTruthy()
    click(s.checkBoard)
    expect(mocks.log).toEqual(['share', 'scopeKeys:board', 'checkKeys', 'goToCell:2,2'])
  })

  it.each([
    ['the letters are right and only await the server', { filled: { ...full, '2,2': 'ב' } }],
    ['letters have not been saved', { filled: { ...full, '2,2': 'ג' }, pendingCells: ['2,2'] }],
    ['a square is empty', { filled: full }],
  ])('says nothing about the fill while %s', async (_, values) => {
    Object.assign(mocks.state.session, values)
    const { container } = await renderPage()
    expect(container.querySelector('.sv-fill').textContent).toBe('')
  })
})
