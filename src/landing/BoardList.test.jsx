// @vitest-environment jsdom
// The empty catalogue offers a next step.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import en from '../copy/en'
import he from '../copy/he'
import BoardList from './BoardList'

vi.mock('../useListedBoards', () => ({ useListedBoards: () => ({ boards: [], failed: false }) }))
vi.mock('../useLikes', () => ({ useLikes: () => ({ loadFailed: false }) }))

afterEach(cleanup)

describe('BoardList empty state', () => {
  it.each([en, he])('links to creating a puzzle', (t) => {
    render(
      <MemoryRouter>
        <BoardList t={t} />
      </MemoryRouter>
    )
    expect(screen.getByText(t.picker.empty)).toBeTruthy()
    expect(screen.getByRole('link', { name: t.picker.emptyAction }).getAttribute('href')).toBe('/me/boards')
  })
})
