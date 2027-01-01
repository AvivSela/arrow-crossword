// @vitest-environment jsdom
// Publishing from the draft page. Written before the page was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import {
  advance,
  button,
  en,
  held,
  makeRow,
  open,
  press,
  resetServer,
  server,
  stamp,
  stubBrowser,
  teardown,
  typeTitle,
} from './DraftEditorPage.harness'

vi.mock('../../supabaseClient', async () => ({
  supabase: (await import('./DraftEditorPage.fakeSupabase')).fakeSupabase,
}))

const e = en.editor
const refuse = (message) => () => ({ data: null, error: { message } })
const player = () => screen.queryByTestId('player')

// The editor, with the confirmation open.
async function confirming() {
  await open()
  await press(e.publish)
  expect(screen.getByText(e.publishWarning)).toBeTruthy()
}

beforeEach(() => {
  stubBrowser()
  resetServer(makeRow())
})
afterEach(teardown)

describe('publish', () => {
  it('saves what is unsaved, then publishes and opens the player', async () => {
    await confirming()
    typeTitle('חדש')
    await press(e.publish)
    expect(server.rpcs).toEqual([{ name: 'publish_board', args: { p_board_id: server.row.id }, patchesBefore: 1 }])
    expect(server.patches[0].patch.title).toBe('חדש')
    expect(JSON.parse(player().textContent)).toEqual({ published: true })
  })

  it('waits for a save in flight before publishing', async () => {
    const save = held()
    server.patch = () => save.reply
    await confirming()
    typeTitle('חדש')
    await advance(1500)
    await press(e.publish)
    await advance(1000)
    expect(server.rpcs).toHaveLength(0)
    expect(button(e.publishing).disabled).toBe(true)
    await save.send({ data: [{ updated_at: stamp(1) }], error: null, status: 200 })
    await advance(50)
    expect(server.rpcs).toHaveLength(1)
    expect(server.patches).toHaveLength(1)
    expect(player()).toBeTruthy()
  })

  it('does not publish when the latest edits cannot be saved', async () => {
    server.patch = () => ({ data: null, error: { message: 'down' }, status: 503 })
    await confirming()
    typeTitle('חדש')
    await press(e.publish)
    expect(server.rpcs).toHaveLength(0)
    expect(screen.getByText(en.messages.flushFailed)).toBeTruthy()
    expect(screen.queryByText(e.publishWarning)).toBeNull()
  })

  it('words a refusal by clue number and stays on the editor', async () => {
    server.rpc = refuse('invalid board: length-match: p1 r0c1')
    await confirming()
    await press(e.publish)
    expect(screen.getByText(en.messages.publishInvalid([1]))).toBeTruthy()
    expect(screen.queryByText(e.publishWarning)).toBeNull()
    expect(button(e.publish).disabled).toBe(false)
    expect(player()).toBeNull()
  })

  it('loads the board again when it is no longer a draft', async () => {
    server.rpc = () => {
      server.row = { ...server.row, status: 'published' }
      return refuse('only a draft can be published')()
    }
    await confirming()
    await press(e.publish)
    expect(server.loads).toBe(2)
    expect(screen.getByText(e.publishedReadOnly(false))).toBeTruthy()
    expect(player()).toBeNull()
  })
})
