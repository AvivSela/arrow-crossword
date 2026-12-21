// @vitest-environment jsdom
// The Pictures tab of /admin with the three functions and the Storage delete stubbed. What the database allows
// is in supabase/tests/rls-check.sql.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import en from '../../copy/admin.en'
import PicturesTab from './PicturesTab'

const rpc = vi.hoisted(() => vi.fn())
const remove = vi.hoisted(() => vi.fn())
const storage = vi.hoisted(() => ({
  from: () => ({ getPublicUrl: (src) => ({ data: { publicUrl: `/${src}` } }), remove }),
}))
vi.mock('../../supabaseClient', () => ({ supabase: { rpc, storage } }))

const U = '11111111-1111-1111-1111-111111111111'
const name = (n) => `${U}/00000000-0000-0000-0000-00000000000${n}.webp`
const picture = (n, extra) => ({
  name: name(n),
  size: 2048,
  created_at: `2026-12-0${n}T10:00:00.123456+00:00`,
  owner_short: '11111111',
  boards: [],
  clues: 0,
  ...extra,
})
const USED = picture(1, { boards: [{ id: 'b1', title: 'Used board', status: 'published' }], clues: 2 })
const FREE = picture(2)
const STATS = [
  { owner_short: '11111111', owner_name: 'Dana Levi', owner_email: 'dana@example.com', pictures: 2, bytes: 4096 },
]

const ok = (data) => ({ data, error: null })
const fail = (message) => ({ data: null, error: { message } })

// `list` answers admin_pictures with the arguments it was called with.
function open({
  list = () => ok([USED, FREE]),
  stats = () => ok(STATS),
  down = () => ok([{ boards: 1, clues: 2 }]),
} = {}) {
  const calls = []
  rpc.mockImplementation(async (fn, args) => {
    calls.push([fn, args])
    if (fn === 'admin_picture_stats') return stats()
    if (fn === 'admin_pictures') return list(args)
    return down()
  })
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <PicturesTab a={en} />
    </MemoryRouter>
  )
  return { user, calls }
}

const rows = () => [...document.querySelectorAll('li.ad-row')]

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff]).buffer }))
  )
  remove.mockImplementation(async (names) => ({ data: names.map((n) => ({ name: n })), error: null }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  rpc.mockReset()
  remove.mockReset()
})

describe('PicturesTab', () => {
  it('shows the storage use overall and per author, and the files with what uses them', async () => {
    open()
    expect(await screen.findByText('2 pictures, 4 KB')).toBeTruthy()
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(within(rows()[0]).getByRole('link', { name: 'Used board' }).getAttribute('href')).toBe('/b/b1')
    expect(rows()[0].textContent).toContain('2 clues in the clue bank carry it')
    expect(rows()[1].textContent).toContain('No board and no clue uses this picture.')
  })

  it('asks the database for unused files only when filtered', async () => {
    const { user, calls } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(screen.getByRole('checkbox'))
    await waitFor(() =>
      expect(calls.at(-1)).toEqual(['admin_pictures', expect.objectContaining({ p_unused: true, p_owner_short: null })])
    )
  })

  it('loads the next page after the last row', async () => {
    const page = Array.from({ length: 50 }, (_, i) =>
      picture(1, { name: `${U}/00000000-0000-0000-0000-0000000001${String(i).padStart(2, '0')}.webp` })
    )
    const { user, calls } = open({ list: (args) => ok(args.p_after_name ? [FREE] : page) })
    await waitFor(() => expect(rows()).toHaveLength(50))
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(rows()).toHaveLength(51))
    expect(calls.at(-1)[1]).toMatchObject({ p_after_name: page[49].name, p_after_created: page[49].created_at })
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })

  it('takes a used picture down after a confirmation, then deletes the file', async () => {
    const { user, calls } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[0]).getByRole('button', { name: 'Take down' }))
    expect(rows()[0].textContent).toContain('1 published board that use it')
    expect(calls.some(([fn]) => fn === 'admin_take_down_picture')).toBe(false)
    await user.click(within(rows()[0]).getAllByRole('button', { name: 'Take down' })[0])
    await waitFor(() => expect(remove).toHaveBeenCalledWith([USED.name]))
    expect(calls.find(([fn]) => fn === 'admin_take_down_picture')[1]).toEqual({ p_name: USED.name })
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('deletes an unused file without taking anything down, and can be cancelled', async () => {
    const { user, calls } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Cancel' }))
    expect(remove).not.toHaveBeenCalled()
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getAllByRole('button', { name: 'Delete' })[0])
    await waitFor(() => expect(remove).toHaveBeenCalledWith([FREE.name]))
    expect(calls.some(([fn]) => fn === 'admin_take_down_picture')).toBe(false)
  })

  it('names the moderator in the log after a file is deleted, and keeps the delete if that fails', async () => {
    const { user, calls } = open({
      down: () => fail('log down'),
    })
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getAllByRole('button', { name: 'Delete' })[0])
    await waitFor(() => expect(remove).toHaveBeenCalledWith([FREE.name]))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(calls.find(([fn]) => fn === 'admin_log_picture_removals')[1]).toEqual({ p_names: [FREE.name] })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not name a moderator for a file that was not deleted', async () => {
    remove.mockResolvedValue({ data: [], error: null })
    const { user, calls } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getAllByRole('button', { name: 'Delete' })[0])
    await screen.findByRole('alert')
    expect(calls.some(([fn]) => fn === 'admin_log_picture_removals')).toBe(false)
  })

  it('says that a draft holds a picture, with a count only, and warns before deleting it', async () => {
    const held = picture(5, { drafts: 2 })
    const { user } = open({ list: () => ok([held]) })
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(rows()[0].textContent).toContain('2 draft boards hold this picture')
    expect(rows()[0].textContent).not.toContain('No board and no clue uses this picture.')
    await user.click(within(rows()[0]).getByRole('button', { name: 'Delete' }))
    expect(rows()[0].textContent).toContain('2 drafts still use it')
  })

  it('reports a failed take-down and keeps the row', async () => {
    const { user } = open({ down: () => fail('not a moderator') })
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[0]).getByRole('button', { name: 'Take down' }))
    await user.click(within(rows()[0]).getAllByRole('button', { name: 'Take down' })[0])
    expect((await screen.findByRole('alert')).textContent).toContain('not a moderator')
    expect(remove).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(2)
  })

  it('reports a file that Storage did not delete', async () => {
    remove.mockResolvedValue({ data: [], error: null })
    const { user } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getAllByRole('button', { name: 'Delete' })[0])
    expect((await screen.findByRole('alert')).textContent).toContain('some files were not deleted')
  })

  it("deletes an author's unused pictures after showing how many", async () => {
    const { user, calls } = open({ list: (args) => ok(args.p_owner_short ? [FREE] : [USED, FREE]) })
    await user.click(await screen.findByRole('button', { name: 'Delete unused pictures of Dana Levi (11111111)' }))
    expect(await screen.findByText('Delete 1 unused picture of Dana Levi (11111111) (2 KB) for good?')).toBeTruthy()
    expect(calls.at(-1)[1]).toMatchObject({ p_unused: true, p_owner_short: '11111111' })
    expect(remove).not.toHaveBeenCalled()
    const confirm = screen.getByRole('alert')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith([FREE.name]))
  })

  it("deletes the clues that carry an author's unused file, and reads the list again before deleting", async () => {
    const carried = picture(3, { clues: 1 })
    const { user, calls } = open({ list: (args) => ok(args.p_owner_short ? [carried] : [USED]) })
    await user.click(await screen.findByRole('button', { name: 'Delete unused pictures of Dana Levi (11111111)' }))
    await screen.findByText('Delete 1 unused picture of Dana Levi (11111111) (2 KB) for good?')
    const reads = calls.filter(([fn, args]) => fn === 'admin_pictures' && args.p_owner_short).length
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith([carried.name]))
    expect(calls.filter(([fn, args]) => fn === 'admin_pictures' && args.p_owner_short).length).toBe(reads + 1)
    expect(calls.find(([fn]) => fn === 'admin_take_down_picture')[1]).toEqual({ p_name: carried.name })
  })

  it('deletes only the files the moderator confirmed, not ones that became unused since', async () => {
    const late = picture(4)
    let reads = 0
    const { user } = open({
      list: (args) => (args.p_owner_short ? ok(++reads === 1 ? [FREE] : [FREE, late]) : ok([USED, FREE])),
    })
    await user.click(await screen.findByRole('button', { name: 'Delete unused pictures of Dana Levi (11111111)' }))
    await screen.findByText('Delete 1 unused picture of Dana Levi (11111111) (2 KB) for good?')
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith([FREE.name]))
  })

  it('does not start a second author while one is being read, and shows the one that was read', async () => {
    const second = { ...STATS[0], owner_short: '22222222', owner_name: 'Noa Bar', owner_email: 'noa@example.com' }
    let release
    const gate = new Promise((r) => (release = r))
    const { user } = open({
      stats: () => ok([STATS[0], second]),
      list: (args) => (args.p_owner_short ? gate.then(() => ok([FREE])) : ok([USED, FREE])),
    })
    const first = await screen.findByRole('button', { name: 'Delete unused pictures of Dana Levi (11111111)' })
    await user.click(first)
    const other = screen.getByRole('button', { name: 'Delete unused pictures of Noa Bar (22222222)' })
    expect(other.disabled).toBe(true)
    release()
    expect(await screen.findByText('Delete 1 unused picture of Dana Levi (11111111) (2 KB) for good?')).toBeTruthy()
  })

  it('keeps the place in the list after a removal', async () => {
    const { user, calls } = open()
    await waitFor(() => expect(rows()).toHaveLength(2))
    const before = calls.filter(([fn]) => fn === 'admin_pictures').length
    await user.click(within(rows()[1]).getByRole('button', { name: 'Delete' }))
    await user.click(within(rows()[1]).getAllByRole('button', { name: 'Delete' })[0])
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(calls.filter(([fn]) => fn === 'admin_pictures').length).toBe(before)
  })

  it('says when an author has nothing to delete', async () => {
    const { user } = open({ list: (args) => ok(args.p_owner_short ? [] : [USED]) })
    await user.click(await screen.findByRole('button', { name: 'Delete unused pictures of Dana Levi (11111111)' }))
    expect(await screen.findByText('Dana Levi (11111111) has no unused pictures.')).toBeTruthy()
  })

  it('says when a list cannot be loaded', async () => {
    open({ list: () => fail('boom'), stats: () => fail('boom') })
    expect((await screen.findAllByText("Couldn't load the pictures.")).length).toBe(2)
  })
})
