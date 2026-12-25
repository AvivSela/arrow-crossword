// readImportFile: the size check, reading, the preview's title and its two counts.

import { describe, expect, it, vi } from 'vitest'
import { toIpuz } from '../../ipuz'
import { readImportFile } from './readImportFile'

vi.mock('../../supabaseClient', () => ({
  supabase: {
    storage: {
      from: (bucket) => ({
        getPublicUrl: (path) => ({
          data: { publicUrl: `https://proj.supabase.test/storage/v1/object/public/${bucket}/${path}` },
        }),
      }),
    },
  },
}))

const MB = 1024 * 1024
const cells = Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => ({ role: 'open' })))
const placement = (r, snapshot) => ({
  clueCellPos: { r, c: 0 },
  path: [
    { r, c: 1 },
    { r, c: 2 },
  ],
  snapshot,
})
const ipuz = (placements = [placement(0, { clue: 'כוכב יום', answer: 'שם' })], title = 'לוח') =>
  toIpuz({ title, rows: 5, cols: 4, cells, placements }, { imageUrl: () => 'https://elsewhere.test/a.png' })
const file = (data, name = 'puzzle.ipuz') => new File([JSON.stringify(data)], name)
// A file of a given size, whose text() is watched.
const sized = (size) => ({ size, name: 'a.ipuz', text: vi.fn(async () => JSON.stringify(ipuz())) })

describe('readImportFile', () => {
  it('refuses a file over 1 MB without reading it, and reads one of exactly 1 MB', async () => {
    const big = sized(MB + 1)
    expect(await readImportFile(big)).toEqual({ error: { key: 'ipuzTooBig' } })
    expect(big.text).not.toHaveBeenCalled()
    const full = sized(MB)
    expect((await readImportFile(full)).error).toBeUndefined()
    expect(full.text).toHaveBeenCalled()
  })

  it('says that a file could not be read', async () => {
    const unreadable = { size: 1, name: 'a.ipuz', text: () => Promise.reject(new Error('gone')) }
    expect(await readImportFile(unreadable)).toEqual({ error: { key: 'fileUnreadable' } })
  })

  it("passes on the parser's refusal", async () => {
    expect(await readImportFile(new File(['not json'], 'a.ipuz'))).toEqual({ error: { key: 'ipuzNotJson' } })
  })

  it('takes the title from the file, else from the name without its last extension', async () => {
    expect((await readImportFile(file(ipuz()))).title).toBe('לוח')
    const untitled = ipuz(undefined, '')
    expect((await readImportFile(file(untitled, 'חג.v2.ipuz'))).title).toBe('חג.v2')
    expect((await readImportFile(file(untitled, 'holiday'))).title).toBe('holiday')
    expect((await readImportFile(file(untitled, '.ipuz'))).title).toBe('')
  })

  it('counts the clues for the bank once each, and the incomplete ones apart from the left-out pictures', async () => {
    const pair = { clue: 'כוכב יום', answer: 'שם' }
    const data = ipuz([
      placement(0, pair),
      placement(1, pair),
      placement(2, { clue: '', answer: 'שם' }),
      // Its picture is elsewhere, so it is left out; with no text left the clue is also not valid.
      placement(3, { clue: '', answer: 'אב', image: 'a.png' }),
      placement(4, { clue: 'ים', answer: 'אב' }),
    ])
    const result = await readImportFile(file(data))
    expect(result.leftOut.pictures).toEqual([4])
    expect(result.bankCount).toBe(2)
    expect(result.pendingCount).toBe(1)
  })
})
