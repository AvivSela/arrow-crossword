// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useEditorSelection } from './useEditorSelection'

vi.mock('./useMediaQuery', () => ({ useMediaQuery: () => false }))

const draftOf = () => ({ placements: [{ clueCellPos: { r: 0, c: 0 }, path: [], snapshot: {} }] })

describe('useEditorSelection', () => {
  it('keeps the selection across its own edits and drops it when the draft is replaced', () => {
    const onChange = vi.fn()
    const { result, rerender } = renderHook((draft) => useEditorSelection(draft, onChange), {
      initialProps: draftOf(),
    })
    act(() => result.current.setSel(0))
    expect(result.current.formOpen).toBe(true)

    const own = draftOf()
    act(() => void result.current.emit(own))
    rerender(own)
    expect(result.current.sel).toBe(0)

    rerender(draftOf())
    expect(result.current.sel).toBeNull()
    expect(result.current.formOpen).toBe(false)
  })
})
