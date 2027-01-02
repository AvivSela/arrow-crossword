// @vitest-environment jsdom
// A draft whose picture clue a moderator's take-down removed from the bank (#505).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import {
  advance,
  button,
  en,
  makeRow,
  open,
  resetServer,
  server,
  stubBrowser,
  teardown,
} from './DraftEditorPage.harness'

// The grid asks Storage for the picture's address even when a clue has no file name.
vi.mock('../../supabaseClient', async () => ({
  supabase: {
    ...(await import('./DraftEditorPage.fakeSupabase')).fakeSupabase,
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
  },
}))

const e = en.editor
const wording = (kept) => en.issues.rules['clue-removed']({ kept })
const answerField = () => screen.getByLabelText(en.clues.answer, { selector: 'input' })
const picture = {
  clueCellPos: { r: 1, c: 1 },
  pictureAt: { r: 1, c: 0 },
  path: [
    { r: 1, c: 2 },
    { r: 1, c: 3 },
  ],
  clueId: 'gone',
}

// The editor, with the removed clue picked in the error list.
async function openClue() {
  await open()
  fireEvent.click(screen.getByRole('button', { name: /removed/ }))
  await advance()
}

beforeEach(() => {
  stubBrowser()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  resetServer(makeRow({ placements: [picture] }))
})
afterEach(teardown)

describe('a removed picture clue', () => {
  it('keeps the answer and says why, as the only error', async () => {
    server.removed = () => ({ data: [{ id: 'gone', answer: 'אב' }], error: null })
    await openClue()
    expect(server.removedReads).toEqual([['gone']])
    expect(screen.getByText(e.errorCount(1))).toBeTruthy()
    expect(answerField().value).toBe('אב')
    expect(screen.getByText(wording(true), { selector: '.au-error' })).toBeTruthy()
    expect(screen.getByText(en.form.notSaved)).toBeTruthy()
    expect(screen.queryByLabelText(e.pictureAlt)).toBeNull()
    expect(button(e.publish).disabled).toBe(true)
  })

  it.each([
    ['no row is kept', () => ({ data: [], error: null })],
    ['the read fails', () => ({ data: null, error: { message: 'no such table' } })],
    ['the request throws', () => Promise.reject(new Error('offline'))],
  ])('says so without an answer when %s', async (_, reply) => {
    server.removed = reply
    await openClue()
    expect(screen.getByText(e.errorCount(1))).toBeTruthy()
    expect(answerField().value).toBe('')
    expect(screen.getByText(wording(false), { selector: '.au-error' })).toBeTruthy()
  })

  it('logs the error a read returns', async () => {
    const error = { message: 'permission denied' }
    server.removed = () => ({ data: null, error })
    await open()
    expect(console.error).toHaveBeenCalledWith('reading the removed clues failed', error)
  })

  it('leaves a text clue with a missing link to the ordinary errors', async () => {
    const { pictureAt: _, ...text } = picture
    resetServer(makeRow({ placements: [text] }))
    await open()
    expect(server.removedReads).toEqual([])
    expect(screen.queryByText(/was removed/)).toBeNull()
    expect(screen.getByText(/clue text is missing/)).toBeTruthy()
  })

  it('asks for nothing when the bank has every clue', async () => {
    resetServer(makeRow())
    await open()
    expect(server.removedReads).toEqual([])
  })
})
