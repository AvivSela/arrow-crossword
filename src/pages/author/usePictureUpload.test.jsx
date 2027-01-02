// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { fromRow } from '../../boardDrafts'
import { usePictureUpload } from './usePictureUpload'

const OLD = '00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000001.webp'
const NEW = '00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000002.webp'

// A saved draft with one picture clue, stored as the row stores it: the clueId and the picture's place.
const row = {
  id: 'b1',
  title: 't',
  rows: 3,
  cols: 3,
  cells: Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({ role: 'open' }))),
  placements: [
    {
      clueCellPos: { r: 1, c: 0 },
      path: [
        { r: 2, c: 0 },
        { r: 2, c: 1 },
      ],
      pictureAt: { r: 0, c: 0 },
      clueId: 'c1',
    },
  ],
}

// Chooses another file for the draft's only clue, as the editor's picture button does.
async function replacePicture(bank, duringUpload = (draft) => draft) {
  const latest = { current: fromRow(row, bank) }
  const emit = vi.fn((next) => {
    latest.current = next
  })
  const { result } = renderHook(() =>
    usePictureUpload({
      boardId: 'b1',
      latest,
      emit,
      onUploadImage: async () => {
        latest.current = duringUpload(latest.current)
        return { data: NEW }
      },
      onPlaced: () => undefined,
    })
  )
  result.current.input.current = { click: () => undefined }
  act(() => result.current.choose(0))
  await act(async () => result.current.receive(new Blob()))
  return { message: result.current.message, placement: latest.current.placements[0] }
}

describe('usePictureUpload: choosing another picture for a clue', () => {
  it('replaces the picture of a clue that is in the bank', async () => {
    const bank = new Map([['c1', { clue: '', answer: 'גד', image: OLD }]])
    const { message, placement } = await replacePicture(bank)
    expect(message).toBeNull()
    expect(placement.snapshot.image).toBe(NEW)
  })

  // A take-down deletes the bank row, so the draft loads with pictureAt and no file name.
  it('replaces the picture of a clue whose bank row was removed', async () => {
    const { message, placement } = await replacePicture(new Map())
    expect(message).toBeNull()
    expect(placement.snapshot.image).toBe(NEW)
  })

  it('follows a removed clue that was moved during the upload', async () => {
    const moved = { pictureAt: { r: 0, c: 1 }, clueCellPos: { r: 1, c: 2 } }
    const { message, placement } = await replacePicture(new Map(), (draft) => ({
      ...draft,
      placements: [{ ...draft.placements[0], ...moved }],
    }))
    expect(message).toBeNull()
    expect(placement).toMatchObject({ ...moved, snapshot: { image: NEW } })
  })
})
