// @vitest-environment jsdom
// How the draft page saves: debounce, retries, conflicts and the browser copies. Written before the page was split, to
// pin what it does; e2e/author-editor.spec.js covers the rest.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fromRow } from '../../boardDrafts'
import { conflictKey, localKey } from '../../localDrafts'
import {
  advance,
  en,
  held,
  makeRow,
  open,
  press,
  resetServer,
  server,
  stamp,
  STAMP,
  stubBrowser,
  teardown,
  titleInput,
  typeTitle,
} from './DraftEditorPage.harness'

vi.mock('../../supabaseClient', async () => ({
  supabase: (await import('./DraftEditorPage.fakeSupabase')).fakeSupabase,
}))

const e = en.editor
const titles = () => server.patches.map((p) => p.patch.title)
const transient = () => ({ data: null, error: { message: 'down' }, status: 503 })
const zeroRows = () => ({ data: [], error: null, status: 200 })
const online = () => {
  window.dispatchEvent(new Event('online'))
  return advance()
}
const copy = (key) => JSON.parse(localStorage.getItem(key))
const keepCopy = (key, row, over, base = row.updated_at) =>
  localStorage.setItem(key, JSON.stringify({ draft: { ...fromRow(row, new Map()), ...over }, dirty: true, base }))
// The bank text is not needed in a stored copy, so rows with no clues keep the copies comparable.
const bare = (over) => makeRow({ placements: [], ...over })

async function intoConflict() {
  server.patch = zeroRows
  server.reread = () => ({ data: { ...server.row, title: 'אחר', updated_at: stamp(9) }, error: null })
  await open()
  typeTitle('שלי')
  await advance(1500)
  expect(screen.getByRole('alert').textContent).toContain(e.conflict)
}

beforeEach(() => {
  stubBrowser()
  resetServer(makeRow())
})
afterEach(teardown)

describe('autosave', () => {
  it('waits out the debounce, restarted by each edit, and guards the save by updated_at', async () => {
    await open()
    typeTitle('א')
    await advance(1000)
    typeTitle('אב')
    await advance(1499)
    expect(server.patches).toHaveLength(0)
    await advance(1)
    expect(titles()).toEqual(['אב'])
    expect(server.patches[0].filters).toEqual({ id: server.row.id, updated_at: STAMP })
    expect(screen.getByText(e.status.saved)).toBeTruthy()
    expect(copy(localKey(server.row.id))).toMatchObject({ dirty: false, base: stamp(1) })
  })

  it('saves again after an edit made while a save was in flight', async () => {
    const first = held()
    const accept = server.patch
    server.patch = () => first.reply
    await open()
    typeTitle('א')
    await advance(1500)
    typeTitle('אב')
    await advance(5000)
    expect(titles()).toEqual(['א'])
    server.patch = accept
    await first.send({ data: [{ updated_at: stamp(7) }], error: null, status: 200 })
    expect(screen.queryByText(e.status.saved)).toBeNull()
    await advance(1500)
    expect(titles()).toEqual(['א', 'אב'])
    expect(server.patches[1].filters.updated_at).toBe(stamp(7))
    expect(screen.getByText(e.status.saved)).toBeTruthy()
  })

  it('does not send a blank title', async () => {
    await open()
    typeTitle('   ')
    await advance(5000)
    expect(server.patches).toHaveLength(0)
    expect(document.body.textContent).toContain(e.status.error)
    expect(document.body.textContent).toContain(en.messages.titleRequired)
    typeTitle('ב')
    await advance(1500)
    expect(titles()).toEqual(['ב'])
  })

  it('retries with a doubling wait, capped at 30 seconds', async () => {
    server.patch = transient
    await open()
    typeTitle('א')
    await advance(1500)
    let sent = 1
    for (const wait of [2000, 4000, 8000, 16000, 30000, 30000]) {
      await advance(wait - 1)
      expect(server.patches).toHaveLength(sent)
      await advance(1)
      expect(server.patches).toHaveLength(++sent)
    }
  })

  it('retries at once when the browser comes back online', async () => {
    const accept = server.patch
    server.patch = transient
    await open()
    typeTitle('א')
    await advance(1500)
    server.patch = accept
    await online()
    expect(server.patches).toHaveLength(2)
    expect(screen.getByText(e.status.saved)).toBeTruthy()
    await online()
    await advance(60000)
    expect(server.patches).toHaveLength(2)
  })
})

describe('conflict', () => {
  it('stops saving and keeps the edits in the conflict copy', async () => {
    await intoConflict()
    typeTitle('שלי עוד')
    await advance(60000)
    await online()
    expect(server.patches).toHaveLength(1)
    expect(copy(conflictKey(server.row.id))).toMatchObject({ dirty: true, draft: { title: 'שלי עוד' } })
  })

  it('overwrites on the row as it is now, and drops the conflict copy', async () => {
    await intoConflict()
    server.patch = () => ({ data: [{ updated_at: stamp(8) }], error: null, status: 200 })
    await press(e.overwrite)
    expect(titles()).toEqual(['שלי', 'שלי'])
    expect(server.patches[1].filters.updated_at).toBe(stamp(9))
    expect(screen.getByText(e.status.saved)).toBeTruthy()
    expect(copy(conflictKey(server.row.id))).toBeNull()
  })

  it('reports a board deleted after the warning, on Overwrite', async () => {
    await intoConflict()
    server.reread = () => ({ data: null, error: null })
    await press(e.overwrite)
    expect(screen.getByRole('alert').textContent).toContain(e.deleted)
    expect(server.patches).toHaveLength(1)
  })

  it('removes both browser copies on an accepted Reload, and loads the board again', async () => {
    await intoConflict()
    const { id } = server.row
    expect(copy(localKey(id))).not.toBeNull()
    expect(copy(conflictKey(id))).not.toBeNull()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await press(e.reload)
    expect(copy(localKey(id))).toBeNull()
    expect(copy(conflictKey(id))).toBeNull()
    expect(server.loads).toBe(2)
    expect(titleInput().value).toBe('לוח')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('browser copy', () => {
  it('is offered, holds the editor read-only, and Discard removes the conflict copy', async () => {
    resetServer(bare())
    const { id } = server.row
    keepCopy(conflictKey(id), server.row, { title: 'ישן' })
    await open()
    expect(screen.getByText(e.restorable)).toBeTruthy()
    expect(titleInput().disabled).toBe(true)
    await press(e.discard)
    expect(copy(conflictKey(id))).toBeNull()
    expect(titleInput().disabled).toBe(false)
    expect(titleInput().value).toBe('לוח')
    await advance(60000)
    expect(server.patches).toHaveLength(0)
  })

  it('is restored and saved when it was made on the row as it is', async () => {
    resetServer(bare())
    keepCopy(localKey(server.row.id), server.row, { title: 'מקומי' })
    await open()
    await press(e.restore)
    await advance(1500)
    expect(titles()).toEqual(['מקומי'])
  })

  it('is restored as a conflict when it was made on an older save', async () => {
    resetServer(bare({ updated_at: stamp(5) }))
    keepCopy(localKey(server.row.id), server.row, { title: 'מקומי' }, STAMP)
    await open()
    await press(e.restore)
    await advance(60000)
    expect(screen.getByRole('alert').textContent).toContain(e.conflict)
    expect(titleInput().value).toBe('מקומי')
    expect(server.patches).toHaveLength(0)
  })

  it('is applied without asking when an import just wrote it', async () => {
    resetServer(bare())
    keepCopy(localKey(server.row.id), server.row, { title: 'מיובא' })
    await open({ imported: { pictures: [2], textKept: true } })
    expect(screen.queryByText(e.restorable)).toBeNull()
    expect(titleInput().value).toBe('מיובא')
    expect(document.body.textContent).toContain(e.importedPictures([2]))
    await advance(60000)
    expect(server.patches).toHaveLength(0)
  })
})
