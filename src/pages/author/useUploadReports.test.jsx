// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useUploadReports } from './useUploadReports'

describe('useUploadReports', () => {
  it('reports the upload, and drops a failure only on leaving a selected clue', () => {
    const setMessage = vi.fn()
    const onUploading = vi.fn()
    const { rerender } = renderHook(
      ({ uploading, sel }) => useUploadReports({ uploading, setMessage }, sel, onUploading),
      { initialProps: { uploading: false, sel: null } }
    )
    rerender({ uploading: true, sel: 0 })
    expect(onUploading).toHaveBeenLastCalledWith(true)
    expect(setMessage).not.toHaveBeenCalled()
    rerender({ uploading: true, sel: 1 })
    expect(setMessage).toHaveBeenCalledExactlyOnceWith(null)
  })
})
