// @vitest-environment jsdom
// The invite step of a game opened to play with others.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import InviteDialog from './InviteDialog'
import en from './copy/en'
import he from './copy/he'

const writeText = vi.fn()
const url = window.location.href

beforeEach(() => {
  writeText.mockReset().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(cleanup)

const copy = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: en.board.copy }))
  })

describe('InviteDialog', () => {
  for (const [lang, t] of Object.entries({ en, he })) {
    it(`links to WhatsApp with the encoded message and address, focused (${lang})`, () => {
      render(<InviteDialog open t={t} title="Sun & sea" onClose={() => {}} />)
      const link = screen.getByRole('link', { name: t.solver.whatsapp })
      expect(link.href).toBe(
        `https://wa.me/?text=${encodeURIComponent(`${t.solver.inviteMessage('Sun & sea')} ${url}`)}`
      )
      expect(link.rel).toBe('noopener noreferrer')
      expect(link.target).toBe('_blank')
      expect(document.activeElement).toBe(link)
      expect(screen.getByRole('dialog', { name: t.solver.inviteTitle })).toBeTruthy()
    })
  }

  it('copies the link and says so', async () => {
    render(<InviteDialog open t={en} title="Sun" onClose={() => {}} />)
    await copy()
    expect(writeText).toHaveBeenCalledWith(url)
    expect(screen.getByRole('button', { name: en.board.copied })).toBeTruthy()
  })

  it('shows the link to copy by hand when copying fails', async () => {
    writeText.mockRejectedValue(new Error('blocked'))
    render(<InviteDialog open t={en} title="Sun" onClose={() => {}} />)
    await copy()
    expect(screen.getByRole('textbox', { name: en.solver.inviteCopyFailed }).value).toBe(url)
  })

  it('renders nothing while not open', () => {
    render(<InviteDialog open={false} t={en} title="Sun" onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes on Escape and on its close button', () => {
    const onClose = vi.fn()
    render(<InviteDialog open t={en} title="Sun" onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: en.solver.close }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
