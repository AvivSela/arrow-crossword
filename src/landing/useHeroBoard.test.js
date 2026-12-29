// @vitest-environment jsdom
// Which board the home page's buttons open.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useHeroBoard } from './useHeroBoard'
import { useListedBoards } from '../useListedBoards'

vi.mock('../siteConfig', () => ({ FEATURED_BOARD_ID: 'b2' }))
vi.mock('../useListedBoards', () => ({ useListedBoards: vi.fn() }))

afterEach(cleanup)

const picked = (boards) => {
  useListedBoards.mockReturnValue({ boards, failed: false })
  return renderHook(() => useHeroBoard()).result.current.board
}

describe('useHeroBoard', () => {
  it('takes the featured board when it is listed', () => {
    expect(picked([{ id: 'b1' }, { id: 'b2' }])).toEqual({ id: 'b2' })
  })

  it('takes the first listed board when the featured one is not', () => {
    expect(picked([{ id: 'b1' }, { id: 'b3' }])).toEqual({ id: 'b1' })
  })

  it('has no board while the list loads or when it is empty', () => {
    expect(picked(null)).toBeNull()
    expect(picked([])).toBeNull()
  })
})
