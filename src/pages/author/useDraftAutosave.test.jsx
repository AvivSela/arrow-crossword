// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localKey } from '../../localDrafts'
import { useDraftAutosave } from './useDraftAutosave'

vi.mock('../../supabaseClient', () => ({ supabase: {} }))

const row = { id: 'h1', status: 'draft', updated_at: 't0' }
const saved = { id: 'h1', title: 'Board', placements: [] }
const pending = { ...saved, placements: [{ clueId: null, snapshot: { clue: 'x', answer: '' } }] }

afterEach(() => {
  cleanup()
  localStorage.clear()
})

// True when leaving the page would ask first.
const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
const setup = (over = {}, draft = saved) => renderHook(() => useDraftAutosave({ ...row, ...over }, draft))

describe('useDraftAutosave', () => {
  it('starts saved, and warns on leaving only while the row lacks something', () => {
    setup()
    expect(warns()).toBe(false)
    setup({}, pending)
    expect(warns()).toBe(true)
  })

  it('never warns on a read-only board', () => {
    setup({ status: 'published' }, pending)
    expect(warns()).toBe(false)
  })

  it('shows what the controller holds, and stops taking changes of another board', () => {
    const { result, unmount } = setup()
    act(() => void result.current.autosave.change({ ...saved, title: 'New' }, () => {}))
    expect(result.current).toMatchObject({ status: 'saving', draft: { title: 'New' } })
    expect(JSON.parse(localStorage.getItem(localKey('h1')))).toMatchObject({ dirty: true, base: 't0' })
    expect(warns()).toBe(true)
    act(() => result.current.autosave.holdAt('t0')) // so that closing sends nothing
    unmount()
    expect(result.current.autosave.closed.current).toBe(true)
  })
})
