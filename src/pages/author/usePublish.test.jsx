// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../supabaseClient'
import { usePublish } from './usePublish'

const navigate = vi.fn()
vi.mock('./useNavigateWhileMounted', () => ({ useNavigateWhileMounted: () => navigate }))
vi.mock('../../supabaseClient', () => ({ supabase: { rpc: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
  supabase.rpc.mockResolvedValue({ error: null })
})
afterEach(cleanup)

async function run({ flushed = true } = {}) {
  const flush = vi.fn().mockResolvedValue(flushed)
  const onReload = vi.fn()
  const setMessage = vi.fn()
  const { result } = renderHook(() => usePublish({ id: 'b1', flush, onReload, setMessage }))
  act(() => result.current.setConfirming(true))
  await act(() => result.current.publish())
  return { result, onReload, setMessage }
}

describe('usePublish', () => {
  it('publishes the saved draft and opens the player, staying busy', async () => {
    const { result } = await run()
    expect(supabase.rpc).toHaveBeenCalledWith('publish_board', { p_board_id: 'b1' })
    expect(navigate).toHaveBeenCalledWith('/b/b1', { state: { published: true } })
    expect(result.current.publishing).toBe(true)
  })

  it('does not publish what could not be saved', async () => {
    const { result, setMessage } = await run({ flushed: false })
    expect(supabase.rpc).not.toHaveBeenCalled()
    expect(setMessage).toHaveBeenLastCalledWith({ key: 'flushFailed' })
    expect(result.current).toMatchObject({ confirming: false, publishing: false })
  })

  it('shows a refusal and closes the confirmation', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'nope' } })
    const { result, setMessage, onReload } = await run()
    expect(setMessage).toHaveBeenLastCalledWith({ raw: 'nope' })
    expect(onReload).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ confirming: false, publishing: false })
  })

  it('reloads a board that is no longer a draft', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'only a draft can be published' } })
    const { onReload, setMessage } = await run()
    expect(onReload).toHaveBeenCalled()
    expect(setMessage).toHaveBeenCalledTimes(1) // only the clearing one
  })

  it('reloads with a notice when a clue has left the bank', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'a clue was not found in your clue bank' } })
    const { result, onReload, setMessage } = await run()
    expect(onReload).toHaveBeenCalledWith({ key: 'publishClueGone' })
    expect(setMessage).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ confirming: false, publishing: false })
  })
})
