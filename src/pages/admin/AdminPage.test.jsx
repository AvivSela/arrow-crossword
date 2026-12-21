// @vitest-environment jsdom
// Catalog moderation states, rendered in jsdom with the two functions stubbed. Layout, keyboard and what
// the real request carries are in e2e/admin.spec.js.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../../auth/useAuth'
import AdminPage from './AdminPage'

const rpc = vi.hoisted(() => vi.fn())
const storage = vi.hoisted(() => ({ from: () => ({ getPublicUrl: (src) => ({ data: { publicUrl: `/${src}` } }) }) }))
vi.mock('../../supabaseClient', () => ({ supabase: { rpc, storage } }))

const SEEN_AT = '2026-12-01T10:00:00.123456+00:00'

const board = (id, title, extra) => ({
  id,
  title,
  rows: 5,
  cols: 7,
  status: 'published',
  listed: false,
  published_at: '2026-11-01T00:00:00+00:00',
  reviewed_at: null,
  updated_at: SEEN_AT,
  placements: [{ id: 'p1', snapshot: { clue: `clue of ${id}`, answer: 'שמש' } }],
  owner_short: 'abcd1234',
  ...extra,
})
const NEWER = board('new', 'Newer waiting board', { published_at: '2026-11-20T00:00:00+00:00' })
const OLDER = board('old', 'Changed listed board', { listed: true })
const LISTED = board('done', 'Reviewed listed board', {
  listed: true,
  reviewed_at: SEEN_AT,
  published_at: '2026-10-01T00:00:00+00:00',
})
const REMOVED = board('gone', 'Removed board', {
  status: 'removed',
  reviewed_at: SEEN_AT,
  published_at: '2026-09-01T00:00:00+00:00',
  owner_short: null,
})
const BOARDS = [NEWER, REMOVED, LISTED, OLDER]

const ok = (data, count = data?.length) => ({ data, count, error: null })
const fail = (message, code) => ({ data: null, count: null, error: { message, code } })

// `list` and `moderate` answer the two functions. Returns the arguments of the admin_moderate calls.
function open({ list = () => ok(BOARDS), moderate = () => ok(null) } = {}) {
  const decisions = []
  rpc.mockImplementation(async (name, args) => {
    if (name === 'admin_boards') return list()
    decisions.push(args)
    return moderate()
  })
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: { id: 'mod' }, loading: false }}>
        <AdminPage />
      </AuthContext.Provider>
    </MemoryRouter>
  )
  return { user, decisions }
}

const panel = () => screen.getByRole('tabpanel')
const rows = () => [...panel().querySelectorAll('li.ad-row')]
const titles = () => rows().map((li) => li.querySelector('.ad-title').textContent)
const row = (title) => rows().find((li) => li.textContent.includes(title))
const button = (title, name) => within(row(title)).getByRole('button', { name })
const buttons = (title) =>
  within(row(title))
    .queryAllByRole('button')
    .map((b) => b.textContent)
const expand = (user, title) => user.click(within(panel()).getByText(title, { exact: true }))
const loaded = () => screen.findByRole('tablist')

beforeEach(() => {
  localStorage.setItem('landing:lang', 'en')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  rpc.mockReset()
})

describe('AdminPage', () => {
  it('shows not found to someone who is not a moderator', async () => {
    open({ list: () => fail('not a moderator', '42501') })
    expect(await screen.findByRole('heading', { name: 'Page not found.' })).toBeTruthy()
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('says when the lists are empty', async () => {
    const { user } = open({ list: () => ok([]) })
    await loaded()
    expect(screen.getByRole('tab', { name: 'Queue (0)' })).toBeTruthy()
    expect(panel().textContent).toBe('Nothing is waiting for review.')
    await user.click(screen.getByRole('tab', { name: 'All boards' }))
    expect(panel().textContent).toBe('No published boards yet.')
  })

  it('queues the unreviewed boards oldest first, and lists all boards newest first', async () => {
    const { user } = open()
    await loaded()
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Queue (2)')
    expect(titles()).toEqual([OLDER.title, NEWER.title])
    await user.click(screen.getByRole('tab', { name: 'All boards' }))
    expect(titles()).toEqual([NEWER.title, OLDER.title, LISTED.title, REMOVED.title])
    expect(row(REMOVED.title).textContent).toContain('removed')
    expect(row(REMOVED.title).textContent).toContain('Author none')
  })

  it('shows the clues, the board link and the actions each state allows', async () => {
    const { user } = open()
    await loaded()
    expect(row(NEWER.title).querySelector('details').open).toBe(false)
    await expand(user, NEWER.title)
    expect(row(NEWER.title).querySelector('details').open).toBe(true)
    expect(row(NEWER.title).textContent).toContain('clue of new')
    expect(row(NEWER.title).textContent).toContain('שמש')
    const link = within(row(NEWER.title)).getByRole('link', { name: 'Open board page' })
    expect(link.getAttribute('href')).toBe('/b/new')
    expect(buttons(NEWER.title)).toEqual(['List', 'Keep unlisted', 'Take down'])
    await expand(user, OLDER.title)
    expect(buttons(OLDER.title)).toEqual(['Keep listed', 'Unlist', 'Take down'])

    await user.click(screen.getByRole('tab', { name: 'All boards' }))
    await expand(user, LISTED.title)
    expect(buttons(LISTED.title)).toEqual(['Unlist', 'Take down'])
    await expand(user, REMOVED.title)
    expect(row(REMOVED.title).textContent).toContain('clue of gone')
    expect(buttons(REMOVED.title)).toEqual([])
    expect(within(row(REMOVED.title)).queryByRole('link')).toBeNull()
  })

  it('takes a board down only after the confirmation', async () => {
    const { user, decisions } = open()
    await loaded()
    await expand(user, NEWER.title)
    await user.click(button(NEWER.title, 'Take down'))
    expect(row(NEWER.title).textContent).toContain('its likes are deleted for good')
    expect(document.activeElement).toBe(button(NEWER.title, 'Cancel'))
    await user.click(button(NEWER.title, 'Cancel'))
    expect(document.activeElement).toBe(button(NEWER.title, 'Take down'))
    expect(decisions).toEqual([])
    await user.click(button(NEWER.title, 'Take down'))
    await user.click(button(NEWER.title, 'Take down'))
    expect(decisions.map((d) => d.p_action)).toEqual(['remove'])
  })

  it('says a board is stale and offers to reload the list', async () => {
    let boards = BOARDS
    const { user } = open({ list: () => ok(boards), moderate: () => fail('the board changed; reload', 'P0001') })
    await loaded()
    await expand(user, NEWER.title)
    await user.click(button(NEWER.title, 'List'))
    expect((await screen.findByRole('alert')).textContent).toContain('The board changed since this list was loaded.')
    boards = [{ ...NEWER, listed: true }]
    await user.click(screen.getByRole('button', { name: 'Reload the list' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(document.activeElement).toBe(panel())
    expect(buttons(NEWER.title)).toEqual(['Keep listed', 'Unlist', 'Take down'])
  })

  it('keeps the list when the reload after a decision fails', async () => {
    let failing = false
    const { user } = open({
      list: () => (failing ? fail('stubbed failure') : ok(BOARDS)),
      moderate: () => ((failing = true), ok(null)),
    })
    await loaded()
    await expand(user, NEWER.title)
    await user.click(button(NEWER.title, 'List'))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't reload the list")
    expect(rows()).toHaveLength(2)
    const reload = screen.getByRole('button', { name: 'Reload the list' })
    await user.click(reload)
    expect(document.activeElement).toBe(reload)
    failing = false
    await user.click(reload)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(document.activeElement).toBe(panel())
  })

  it('ignores an older reload that arrives last', async () => {
    let calls = 0
    let release
    const held = new Promise((resolve) => (release = resolve))
    const { user } = open({
      // the first load, then the one after the first decision (answered last), then the one after the second
      list: () => [ok(BOARDS), held, ok([])][calls++],
    })
    await loaded()
    await expand(user, NEWER.title)
    await expand(user, OLDER.title)
    await user.click(button(NEWER.title, 'List'))
    expect(calls).toBe(2)
    await user.click(button(OLDER.title, 'Unlist'))
    await waitFor(() => expect(rows()).toHaveLength(0))
    release(ok([OLDER]))
    // lets the late reply reach the page before looking
    await act(() => new Promise((resolve) => setTimeout(resolve)))
    expect(rows()).toHaveLength(0)
  })

  it('drops a stale error once another tab has reloaded the board', async () => {
    let boards = BOARDS
    let stale = true
    const { user } = open({
      list: () => ok(boards),
      moderate: () => {
        if (stale) return ((stale = false), fail('the board changed; reload'))
        boards = [{ ...NEWER, updated_at: '2026-12-02T00:00:00+00:00' }]
        return ok(null)
      },
    })
    await loaded()
    await expand(user, NEWER.title)
    await user.click(button(NEWER.title, 'List'))
    expect(await screen.findByRole('alert')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'All boards' }))
    await expand(user, NEWER.title)
    await user.click(button(NEWER.title, 'List'))
    await user.click(screen.getByRole('tab', { name: /Queue/ }))
    expect(rows()).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('expands a broken board and lets it be taken down', async () => {
    const broken = board('bad', 'Broken board', {
      placements: [null, 7, { path: 'zzz', clueCellPos: null }, { snapshot: { clue: { nested: true } } }],
    })
    const { user, decisions } = open({ list: () => ok([broken, board('empty', 'Empty', { placements: {} })]) })
    await loaded()
    await expand(user, broken.title)
    expect(row(broken.title).querySelectorAll('.ad-clues li')).toHaveLength(4)
    await user.click(button(broken.title, 'Take down'))
    await user.click(button(broken.title, 'Take down'))
    expect(decisions.map((d) => d.p_board_id)).toEqual(['bad'])
    await expand(user, 'Empty')
    expect(row('Empty').textContent).toContain('This board has no clues.')
  })

  it('warns about a picture that is animated, of another type or unreadable', async () => {
    const chars = (text) => [...text].map((c) => c.charCodeAt(0))
    const files = {
      '/still': [0xff, 0xd8, 0xff],
      '/moving': [...chars('RIFF'), 0, 0, 0, 0, ...chars('WEBPVP8X'), 10, 0, 0, 0, 0x02],
      '/other': chars('GIF89a'),
    }
    vi.stubGlobal('fetch', async (url) =>
      files[url] ? new Response(new Uint8Array(files[url])) : new Response(null, { status: 404 })
    )
    const placements = ['still', 'moving', 'other', 'missing'].map((image) => ({ snapshot: { image, answer: 'שמש' } }))
    const { user } = open({ list: () => ok([board('pics', 'Pictures', { placements })]) })
    await loaded()
    await expand(user, 'Pictures')
    const clues = () => [...row('Pictures').querySelectorAll('.ad-clues li')].map((li) => li.textContent)
    await waitFor(() => expect(clues().join()).not.toContain('Checking'))
    expect(clues()[3]).toContain("Couldn't check this picture.")
    expect(clues()[0]).toBe('שמש')
    expect(clues()[1]).toContain('animated')
    expect(clues()[2]).toContain('not a WebP or JPEG')
    vi.unstubAllGlobals()
  })

  it('names the author: display name, else email, else the short id', async () => {
    const named = board('n', 'Named', { owner_name: 'Dana Levi', owner_email: 'dana@example.com' })
    const mailed = board('m', 'Mailed', { owner_email: 'sam@example.com' })
    const bare = board('b', 'Bare')
    open({ list: () => ok([named, mailed, bare]) })
    await loaded()
    expect(row('Named').textContent).toContain('Dana Levi (dana@example.com · abcd1234)')
    expect(row('Mailed').textContent).toContain('sam@example.com (abcd1234)')
    expect(row('Bare').textContent).toContain('Author abcd1234')
    expect(row('Bare').querySelector('.au-meta.ad-author')).toBeNull()
  })
})
