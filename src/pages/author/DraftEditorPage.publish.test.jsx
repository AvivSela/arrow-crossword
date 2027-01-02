// @vitest-environment jsdom
// Publishing from the draft page. Written before the page was split, to pin what it does.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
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
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    server.rpc = () => {
      server.row = { ...server.row, status: 'published' }
      return refuse('only a draft can be published')()
    }
    await confirming()
    await press(e.publish)
    expect(server.loads).toBe(2)
    expect(screen.getByText(e.publishedReadOnly(false))).toBeTruthy()
    expect(player()).toBeNull()
    expect(scroll).not.toHaveBeenCalled()
  })

  it('loads the board again when a clue has left the bank, says why and shows its errors', async () => {
    server.rpc = () => {
      server.bank = []
      return refuse('a clue was not found in your clue bank')()
    }
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    await confirming()
    typeTitle('חדש')
    await press(e.publish)
    expect(server.loads).toBe(2)
    expect(scroll.mock.contexts).toEqual([screen.getByText(en.messages.publishClueGone).closest('[role="status"]')])
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    expect(server.patches.map(({ patch }) => patch.title)).toEqual(['חדש'])
    expect(screen.getByText(en.messages.publishClueGone)).toBeTruthy()
    expect(screen.getByText(/clue text is missing/)).toBeTruthy()
    expect(button(e.publish).disabled).toBe(true)
    expect(player()).toBeNull()
  })
})

describe('while publishing', () => {
  const field = (name) => screen.getByLabelText(name, { exact: true })
  const fields = () => [e.title, e.description, e.rows, e.cols].map(field)
  const modes = () => [e.cellsMode, e.cluesMode].map(button)
  const cell = (r, c) => document.querySelector(`[data-cell="${r}-${c}"]`)
  const clues = () => document.querySelectorAll('.au-clue')
  const locked = () => [...fields(), ...modes()].map((el) => el.disabled)
  const every = (disabled) => Array(6).fill(disabled)

  // Publish pressed and confirmed, with the RPC's reply held back.
  async function publishing() {
    const rpc = held()
    server.rpc = () => rpc.reply
    await press(e.publish)
    await press(e.publish)
    expect(server.rpcs).toHaveLength(1)
    return rpc
  }

  it('disables the board fields, the sizes and the modes', async () => {
    await open()
    expect(locked()).toEqual(every(false))
    await publishing()
    expect(locked()).toEqual(every(true))
  })

  it('adds no clue on a click or Enter in the grid, and saves nothing', async () => {
    await open()
    await publishing()
    fireEvent.click(cell(2, 2))
    fireEvent.keyDown(cell(3, 3), { key: 'Enter' })
    await advance(3000)
    expect(clues()).toHaveLength(1)
    expect(server.patches).toHaveLength(0)
  })

  it('disables the open clue form', async () => {
    await open()
    fireEvent.click(clues()[0])
    const form = () => document.querySelector('.au-fieldset')
    expect(form().disabled).toBe(false)
    await publishing()
    expect(form().disabled).toBe(true)
  })

  // Disabling a focused field may blur it, and a size is applied on blur.
  it('does not apply a size that was still being typed', async () => {
    await open()
    fireEvent.change(field(e.rows), { target: { value: '5' } })
    await publishing()
    fireEvent.blur(field(e.rows))
    await advance(3000)
    expect(field(e.rows).value).toBe('4')
    expect(server.patches).toHaveLength(0)
  })

  it('is already locked while the latest edits are being saved', async () => {
    const save = held()
    server.patch = () => save.reply
    await confirming()
    typeTitle('חדש')
    await advance(1500)
    await press(e.publish)
    expect(button(e.publishing).disabled).toBe(true)
    expect(server.rpcs).toHaveLength(0)
    expect(locked()).toEqual(every(true))
  })

  it('unlocks after a refusal, and a new edit saves', async () => {
    await open()
    const rpc = await publishing()
    expect(locked()).toEqual(every(true))
    await rpc.send({ data: null, error: { message: 'invalid board: length-match: p1 r0c1' } })
    expect(locked()).toEqual(every(false))
    typeTitle('חדש')
    await advance(1500)
    expect(server.patches.map(({ patch }) => patch.title)).toEqual(['חדש'])
  })
})
