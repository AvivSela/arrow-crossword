// @vitest-environment jsdom
// The enlarged picture: named by its description, closed by its button or Escape.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import en from './copy/en'
import PictureViewer from './PictureViewer'

vi.mock('./boardImages', () => ({ imageUrl: (src) => `/img/${src}` }))

afterEach(cleanup)

const open = () => {
  const onClose = vi.fn()
  render(<PictureViewer t={en} image="u/a.webp" alt="Who is this" onClose={onClose} />)
  return onClose
}

describe('PictureViewer', () => {
  it('shows the picture and focuses the close button', () => {
    open()
    expect(screen.getByRole('img', { name: 'Who is this' }).getAttribute('src')).toBe('/img/u/a.webp')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
  })

  it('closes from the button and from Escape', () => {
    const onClose = open()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
