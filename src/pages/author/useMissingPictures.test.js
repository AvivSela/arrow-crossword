// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { isImageMissing } from '../../boardImages'
import { useMissingPictures } from './useMissingPictures'

vi.mock('../../boardImages', () => ({ isImageMissing: vi.fn(async (src) => src === 'gone') }))

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const clues = (...images) => images.map((image) => ({ snapshot: { image } }))

describe('useMissingPictures', () => {
  it('asks about each name once and follows the placements', async () => {
    const { result, rerender } = renderHook((p) => useMissingPictures(p), {
      initialProps: clues('gone', 'here', 'gone', undefined),
    })
    expect(result.current.checking).toBe(true)
    await waitFor(() => expect(result.current.checking).toBe(false))
    expect([...result.current.missing]).toEqual(['gone'])

    rerender(clues('here', 'new'))
    await waitFor(() => expect(result.current.checking).toBe(false))
    expect([...result.current.missing]).toEqual([])
    expect(isImageMissing.mock.calls.map(([src]) => src)).toEqual(['gone', 'here', 'new'])
  })
})
