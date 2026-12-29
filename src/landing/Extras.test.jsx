// @vitest-environment jsdom
// The home page's optional sections and their flags.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Extras from './Extras'
import en from '../copy/en'
import he from '../copy/he'

const config = vi.hoisted(() => ({}))
vi.mock('../siteConfig', () => ({
  GAME_NAME: 'x',
  GAME_NAME_EN: 'x',
  get SHOW_PLAYER_COLORS() {
    return config.colors
  },
  get SHOW_GIFT() {
    return config.gift
  },
  get WHATSAPP_NUMBER() {
    return config.number
  },
}))

afterEach(cleanup)

const show = async (t, { colors = false, gift = false, number = '' }) => {
  Object.assign(config, { colors, gift, number })
  const view = render(<Extras t={t} />)
  if (colors) await screen.findByRole('heading', { name: t.together.title })
  return view
}

describe.each([
  ['he', he],
  ['en', en],
])('the home page sections (%s)', (_, t) => {
  it('renders nothing with everything off', async () => {
    const { container } = await show(t, {})
    expect(container.firstChild).toBeNull()
  })

  it('shows four players, each with a colour, a mark and a chip', async () => {
    const { container } = await show(t, { colors: true })
    expect(screen.getByText(t.together.text)).toBeTruthy()
    expect(screen.getByRole('img', { name: t.together.boardAlt })).toBeTruthy()
    expect([...container.querySelectorAll('.sv-peer-mark')].map((m) => m.textContent)).toEqual(['7', '24', '41', '86'])
    expect(new Set([...container.querySelectorAll('.sv-chip')].map((c) => c.className)).size).toBe(4)
  })

  it('shows the gift section, whose button opens WhatsApp with the message', async () => {
    await show(t, { gift: true, number: '972500000000' })
    expect(screen.getByRole('heading', { name: t.gift.title })).toBeTruthy()
    expect(screen.getByText(t.gift.text)).toBeTruthy()
    const link = screen.getByRole('link', { name: t.gift.button })
    expect(link.href).toBe(`https://wa.me/972500000000?text=${encodeURIComponent(t.gift.message)}`)
    expect(link.rel).toBe('noopener noreferrer')
    expect(link.className).toContain('lp-cta--ghost')
  })

  it('has no gift section while the flag is off or the number is missing', async () => {
    await show(t, { number: '972500000000' })
    expect(screen.queryByRole('link')).toBeNull()
    cleanup()
    await show(t, { gift: true })
    expect(screen.queryByRole('heading')).toBeNull()
  })
})
