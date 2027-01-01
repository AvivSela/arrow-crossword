// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { archiveClue, findOrCreateClue, listArchivedClues, listClues, restoreClue } from '../../clueBank'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import MyCluesPage from './MyCluesPage'

vi.mock('../../clueBank', () => ({
  archiveClue: vi.fn(),
  findOrCreateClue: vi.fn(),
  listArchivedClues: vi.fn(),
  listClues: vi.fn(),
  restoreClue: vi.fn(),
  updateClueText: vi.fn(),
}))
vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

const en = AUTHOR_COPY.en
const row = { id: 'c1', clue: 'פרי אדום', answer: 'תפוח', length: 4, archived_at: null }
const archived = { ...row, archived_at: '2026-02-01T00:00:00Z' }

// A request that stays open until the test resolves it.
const held = (mock) => {
  let resolve
  mock.mockReturnValue(new Promise((r) => (resolve = r)))
  return (value) => act(async () => resolve(value))
}

let errors
beforeEach(() => {
  errors = vi.spyOn(console, 'error')
  Element.prototype.scrollIntoView = vi.fn() // jsdom has none; the re-added row is scrolled to
  listArchivedClues.mockResolvedValue({ data: [], error: null })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

const open = async (active) => {
  listClues.mockResolvedValue({ data: active, error: null })
  await act(async () => {
    render(
      <AuthorCopyContext value={en}>
        <MyCluesPage />
      </AuthorCopyContext>
    )
  })
}
const press = (name, scope = screen) => act(async () => fireEvent.click(scope.getByRole('button', { name })))
const submitPair = () => {
  fireEvent.change(screen.getByLabelText(en.clues.clue), { target: { value: row.clue } })
  fireEvent.change(screen.getByLabelText(en.clues.answer), { target: { value: row.answer } })
  return press(en.clues.add)
}
const rows = () => screen.queryAllByRole('listitem')

describe('adding a clue while another request runs', () => {
  it('lists the clue once when a restore resolves during the add', async () => {
    listArchivedClues.mockResolvedValueOnce({ data: [archived], error: null })
    restoreClue.mockResolvedValue({ data: [row], error: null })
    const resolveAdd = held(findOrCreateClue)
    await open([])
    await press(en.clues.archived)

    await submitPair()
    await press(en.clues.restore)
    await resolveAdd({ data: row })

    expect(rows()).toHaveLength(1)
    expect(screen.getByText(en.clues.exists)).toBeTruthy()
    expect(errors).not.toHaveBeenCalled()
  })

  it('lists the clue once when the add resolves before the restore', async () => {
    listArchivedClues.mockResolvedValueOnce({ data: [archived], error: null })
    const resolveRestore = held(restoreClue)
    const resolveAdd = held(findOrCreateClue)
    await open([])
    await press(en.clues.archived)

    await press(en.clues.restore)
    await submitPair()
    await resolveAdd({ data: row })
    await resolveRestore({ data: [row], error: null })

    expect(rows()).toHaveLength(1)
    expect(errors).not.toHaveBeenCalled()
  })

  for (const [outcome, result] of [
    ['succeeds', { data: [{ id: row.id }], error: null }],
    ['fails', { data: null, error: { message: 'stubbed failure' } }],
  ]) {
    it(`blocks Add until an archive that ${outcome} is over`, async () => {
      const resolveArchive = held(archiveClue)
      await open([row])
      const add = () => screen.getByRole('button', { name: en.clues.add })

      await press(en.clues.archive)
      await press(en.clues.archive)
      expect(add().disabled).toBe(true)
      await resolveArchive(result)

      expect(add().disabled).toBe(false)
    })
  }

  it('keeps Add blocked until every running archive is over', async () => {
    const resolvers = []
    archiveClue.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)))
    await open([row, { ...row, id: 'c2' }])
    const add = () => screen.getByRole('button', { name: en.clues.add })
    const finish = (i) => act(async () => resolvers[i]({ data: [{ id: 'gone' }], error: null }))

    for (const item of rows()) {
      await press(en.clues.archive, within(item))
      await press(en.clues.archive, within(item))
    }
    await finish(0)
    expect(add().disabled).toBe(true)
    await finish(1)

    expect(add().disabled).toBe(false)
  })

  for (const [outcome, result] of [
    ['succeeds', { data: row }],
    ['fails', { error: { message: 'stubbed failure' } }],
  ]) {
    it(`blocks the confirm Archive button until an add that ${outcome} is over`, async () => {
      const resolveAdd = held(findOrCreateClue)
      await open([row])
      await press(en.clues.archive)
      const item = within(rows()[0])
      const button = (name) => item.getByRole('button', { name })

      await submitPair()
      expect(button(en.clues.archive).disabled).toBe(true)
      expect(button(en.cancel).disabled).toBe(false)
      await resolveAdd(result)

      expect(button(en.clues.archive).disabled).toBe(false)
    })
  }
})
