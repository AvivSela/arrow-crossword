// @vitest-environment jsdom
// Which way the invite link leaves the page: the share sheet on touch devices, the clipboard elsewhere.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import InviteButton from './InviteButton'
import en from './copy/en'
import he from './copy/he'

const share = vi.fn()
const writeText = vi.fn()
const url = window.location.href

const setPointer = (coarse) =>
  vi.stubGlobal('matchMedia', (query) => ({ matches: coarse && query === '(pointer: coarse)' }))

const click = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button'))
  })
}

beforeEach(() => {
  share.mockReset().mockResolvedValue()
  writeText.mockReset().mockResolvedValue()
  Object.defineProperty(navigator, 'share', { value: share, configurable: true })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const announced = () => document.querySelector('[aria-live]').textContent

describe('InviteButton', () => {
  it('opens the share sheet with a message on a touch device', async () => {
    setPointer(true)
    render(<InviteButton t={en} title="Sun" />)
    await click()
    expect(share).toHaveBeenCalledWith({ title: 'Sun', text: 'Solve a crossword with me: Sun', url })
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link on a computer, announces it, and resets after 3 seconds', async () => {
    vi.useFakeTimers()
    setPointer(false)
    render(<InviteButton t={en} title="Sun" />)
    await click()
    expect(share).not.toHaveBeenCalled()
    expect(writeText).toHaveBeenCalledWith(url)
    expect(announced()).toBe(en.solver.inviteCopied)
    act(() => vi.advanceTimersByTime(2999))
    expect(screen.getByRole('button').textContent).toBe(en.solver.inviteCopied)
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByRole('button').textContent).toBe(en.solver.invite)
    expect(announced()).toBe('')
  })

  it('gives a second click its full 3 seconds', async () => {
    vi.useFakeTimers()
    setPointer(false)
    render(<InviteButton t={en} title="Sun" />)
    await click()
    act(() => vi.advanceTimersByTime(2000))
    await click()
    act(() => vi.advanceTimersByTime(2999))
    expect(screen.getByRole('button').textContent).toBe(en.solver.inviteCopied)
  })

  it('does nothing more when the share sheet is closed', async () => {
    setPointer(true)
    share.mockRejectedValue(Object.assign(new Error(), { name: 'AbortError' }))
    render(<InviteButton t={en} title="Sun" />)
    await click()
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link when sharing fails', async () => {
    setPointer(true)
    share.mockRejectedValue(new Error('not allowed'))
    render(<InviteButton t={en} title="Sun" />)
    await click()
    expect(writeText).toHaveBeenCalledWith(url)
  })

  it('shows the link to copy by hand when copying fails, until a copy succeeds', async () => {
    setPointer(false)
    writeText.mockRejectedValueOnce(new Error('blocked'))
    render(<InviteButton t={en} title="Sun" />)
    await click()
    const field = screen.getByRole('textbox', { name: en.solver.inviteCopyFailed })
    expect(field.value).toBe(url)
    expect(field.readOnly).toBe(true)
    expect(announced()).toBe(en.solver.inviteCopyFailed)
    fireEvent.focus(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, url.length])
    await click()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(announced()).toBe(en.solver.inviteCopied)
  })

  it('drops the confirmation when a second copy fails', async () => {
    setPointer(false)
    render(<InviteButton t={en} title="Sun" />)
    await click()
    writeText.mockRejectedValue(new Error('blocked'))
    await click()
    expect(screen.getByRole('button').textContent).toBe(en.solver.invite)
    expect(announced()).toBe(en.solver.inviteCopyFailed)
  })

  it('leaves the colon out of the message for a blank title', () => {
    expect(he.solver.inviteMessage(' ')).toBe('בואו לפתור איתי תשבץ')
    expect(he.solver.inviteMessage()).toBe('בואו לפתור איתי תשבץ')
    expect(en.solver.inviteMessage('')).toBe('Solve a crossword with me')
  })
})
