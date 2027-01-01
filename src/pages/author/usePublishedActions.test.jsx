// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../supabaseClient'
import { forkBoard } from './boardActions'
import { usePublishedActions } from './usePublishedActions'

const navigate = vi.fn()
vi.mock('./useNavigateWhileMounted', () => ({ useNavigateWhileMounted: () => navigate }))
vi.mock('../../supabaseClient', () => ({ supabase: { rpc: vi.fn() } }))
vi.mock('./boardActions', () => ({ forkBoard: vi.fn() }))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

function setup() {
  const onReload = vi.fn()
  const setMessage = vi.fn()
  const { result } = renderHook(() => usePublishedActions({ id: 'b1', onReload, setMessage }))
  return { result, onReload, setMessage }
}

describe('usePublishedActions', () => {
  it('forks and opens the copy, staying busy', async () => {
    forkBoard.mockResolvedValue({ id: 'b2' })
    const { result } = setup()
    await act(() => result.current.fork())
    expect(forkBoard).toHaveBeenCalledWith('b1')
    expect(navigate).toHaveBeenCalledWith('/author/b2')
    expect(result.current.forking).toBe(true)
  })

  it('shows why a fork failed and allows another', async () => {
    forkBoard.mockResolvedValue({ error: { key: 'boardLimit' } })
    const { result, setMessage } = setup()
    await act(() => result.current.fork())
    expect(setMessage).toHaveBeenLastCalledWith({ key: 'boardLimit' })
    expect(result.current.forking).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('refreshes a clue, then reloads the board', async () => {
    supabase.rpc.mockResolvedValue({ error: null })
    const { result, onReload } = setup()
    await act(() => result.current.refreshClue('p1'))
    expect(supabase.rpc).toHaveBeenCalledWith('refresh_snapshot', { p_board_id: 'b1', p_placement_id: 'p1' })
    expect(onReload).toHaveBeenCalled()
    expect(result.current.refreshing).toBe('p1')
  })

  it('shows why a refresh failed', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'nope' } })
    const { result, onReload, setMessage } = setup()
    await act(() => result.current.refreshClue('p1'))
    expect(setMessage).toHaveBeenLastCalledWith({ raw: 'nope' })
    expect(result.current.refreshing).toBe('')
    expect(onReload).not.toHaveBeenCalled()
  })
})
