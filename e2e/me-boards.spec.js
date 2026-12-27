// "My boards" (/me/boards): the signed-in author's boards with their links, actions and filter, New, Delete and Edit a copy,
// and the old /author address.

import { test, expect } from '@playwright/test'
import { authorizeUrl, fakeSignIn, gate, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { ORIGIN } from './env.js'

const board = (over) => ({
  id: 'b1',
  title: 'Draft one',
  status: 'draft',
  listed: false,
  rows: 5,
  cols: 5,
  updated_at: new Date().toISOString(),
  ...over,
})
const MIXED = [
  board({ id: 'd', title: 'My draft' }),
  board({ id: 'l', title: 'Public A', status: 'published', listed: true }),
  board({ id: 'u', title: 'Hidden B with a very long title that has to wrap on a phone', status: 'published' }),
  board({ id: 'r', title: 'Gone C', status: 'removed', listed: true }),
]

const section = (page) => page.getByRole('region', { name: 'My boards' })
const rows = (page) => page.getByRole('main').getByRole('listitem')
const row = (page, name) => rows(page).filter({ hasText: name })
const navLink = (page, name) => page.getByRole('main').getByRole('link', { name, exact: true })
const filter = (page, name) => page.getByRole('button', { name, exact: true })

async function open(page, stubs = {}) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, { likes: { GET: () => ({ body: [] }) }, list: () => ({ body: [] }), ...stubs })
  await page.goto('/me/boards')
  return seen
}
const boardReads = (seen) => seen.filter((r) => r.method === 'GET' && !r.table)

test.describe.configure({ mode: 'parallel' })

test.beforeEach(({ page }) => setLang(page, 'en'))

for (const anonymous of [false, true]) {
  test(`${anonymous ? 'an anonymous session' : 'signed out'}: the sign-in prompt, and no boards read`, async ({
    page,
  }) => {
    if (anonymous) await fakeSignIn(page, { anonymous })
    const seen = await stubSupabase(page)
    await page.goto('/me/boards')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to see your boards, clues and likes.')
    await page.waitForLoadState('networkidle')
    expect(seen).toEqual([])
  })
}

test('signed in, no boards: all own boards are asked for, newest first, and there is no filter', async ({ page }) => {
  const seen = await open(page)
  await expect(page.getByRole('main').getByText('Signed in as')).toBeVisible()
  await expect(section(page).getByText('No boards yet')).toBeVisible()
  await expect(filter(page, 'Drafts')).toHaveCount(0)
  const params = new URL(boardReads(seen)[0].url).searchParams
  expect(params.get('owner_id')).toBe(`eq.${TEST_USER.id}`)
  expect(params.get('order')).toBe('updated_at.desc')
  expect(params.get('status')).toBeNull()
  // The stub returns whole rows whatever is asked for, so check that what the rows read is requested.
  expect(params.get('select').split(',')).toEqual(
    expect.arrayContaining(['id', 'title', 'status', 'listed', 'rows', 'cols', 'updated_at'])
  )
  // Sign-out lives in the header only.
  await expect(page.getByRole('main').getByRole('button', { name: 'Sign out' })).toHaveCount(0)
})

test('each status has its badge, title link and actions, in reply order', async ({ page }) => {
  await open(page, { list: () => ({ body: MIXED }) })
  await expect(rows(page)).toHaveCount(4)
  await expect(rows(page).locator('.lp-row__title')).toHaveText(MIXED.map((b) => b.title))
  const expected = [
    ['My draft', 'draft', '/author/d', { Delete: 1, copy: 0, view: null }],
    ['Public A', 'published, listed', '/b/l', { Delete: 0, copy: 1, view: '/author/l' }],
    ['Hidden B', 'published, unlisted', '/b/u', { Delete: 0, copy: 1, view: '/author/u' }],
    ['Gone C', 'removed', '/author/r', { Delete: 0, copy: 0, view: null }],
  ]
  for (const [title, badge, href, actions] of expected) {
    const r = row(page, title)
    await expect(r.getByText(badge, { exact: true })).toBeVisible()
    await expect(r).toContainText('5×5')
    await expect(r.locator('.lp-row__title')).toHaveAttribute('href', href)
    await expect(r.getByRole('button', { name: 'Delete' })).toHaveCount(actions.Delete)
    await expect(r.getByRole('button', { name: 'Edit a copy' })).toHaveCount(actions.copy)
    await expect(r.getByRole('link')).toHaveCount(actions.view ? 2 : 1)
    if (actions.view) {
      await expect(r.getByRole('link', { name: new RegExp(`^View in editor: ${title}`) })).toHaveAttribute(
        'href',
        actions.view
      )
    }
  }
})

test('the filter: All by default; Drafts; Published, which includes taken-down boards', async ({ page }) => {
  const seen = await open(page, { list: () => ({ body: MIXED }) })
  const titles = rows(page).locator('.lp-row__title')
  const expectPressed = async (name) => {
    for (const other of ['All', 'Drafts', 'Published']) {
      await expect(filter(page, other)).toHaveAttribute('aria-pressed', String(other === name))
    }
  }
  await expectPressed('All')
  await expect(rows(page)).toHaveCount(4)
  await page.waitForLoadState('networkidle')
  const reads = boardReads(seen).length
  await filter(page, 'Drafts').click()
  await expectPressed('Drafts')
  await expect(rows(page)).toHaveCount(1)
  await expect(titles.filter({ visible: true })).toHaveText(['My draft'])
  await filter(page, 'Published').click()
  await expectPressed('Published')
  await expect(rows(page)).toHaveCount(3)
  await expect(titles.filter({ visible: true })).toHaveText(MIXED.slice(1).map((b) => b.title))
  await filter(page, 'All').click()
  await expect(rows(page)).toHaveCount(4)
  // The filter is on the screen only: nothing is read again.
  await page.waitForLoadState('networkidle')
  expect(boardReads(seen)).toHaveLength(reads)
})

for (const [name, boards, message] of [
  ['Drafts', MIXED.slice(1), 'No drafts.'],
  ['Published', MIXED.slice(0, 1), 'No published boards.'],
]) {
  test(`the ${name} filter with nothing in it says so`, async ({ page }) => {
    await open(page, { list: () => ({ body: boards }) })
    await expect(rows(page)).toHaveCount(boards.length)
    await expect(page.getByText(message)).toHaveCount(0)
    await filter(page, name).click()
    await expect(rows(page)).toHaveCount(0)
    await expect(section(page).getByText(message)).toBeVisible()
  })
}

test('a copy under way is still shown as such after its row was filtered out and back', async ({ page }) => {
  const read = gate(() => ({ status: 500, body: { message: 'stubbed failure' } }))
  await open(page, {
    list: (req) => (req.headers().accept?.includes('vnd.pgrst.object') ? read.handler(req) : { body: MIXED }),
  })
  const fork = row(page, 'Public A').getByRole('button', { name: 'Edit a copy' })
  await fork.click()
  await read.asked
  await filter(page, 'Drafts').click()
  await filter(page, 'All').click()
  await expect(fork).toBeDisabled()
  read.release()
  await expect(row(page, 'Public A').getByRole('alert')).toContainText('stubbed failure')
})

test('new board: posts blank board and opens the editor', async ({ page }) => {
  const seen = await open(page, {
    list: () => ({ body: [] }),
    insert: () => ({ status: 201, body: { id: 'new-id' } }),
  })
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Title').fill('Fresh')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/author\/new-id$/)
  const post = seen.find((r) => r.method === 'POST')
  expect(post.body).toMatchObject({ title: 'Fresh', rows: 5, cols: 5, placements: [] })
  expect(post.body.cells).toHaveLength(5)
})

test('new board: the size range is shown, and an out-of-range size is explained in the page language', async ({
  page,
}) => {
  const seen = await open(page, { list: () => ({ body: [] }) })
  await page.getByRole('button', { name: 'New board' }).click()
  await expect(page.getByText('Size from 1 to 21')).toBeVisible()
  await page.getByLabel('Title').fill('Big')
  await page.getByLabel('Rows').fill('999')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('alert')).toHaveText('Rows and columns must be a whole number from 1 to 21.')
  expect(seen.some((r) => r.method === 'POST')).toBe(false)
})

test('new board: quota error is readable', async ({ page }) => {
  await open(page, {
    list: () => ({ body: [] }),
    insert: () => ({ status: 400, body: { code: '54000', message: 'board limit reached' } }),
  })
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Title').fill('Too many')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('alert')).toContainText('limit of 50 boards')
})

const seedCopies = (page) =>
  page.evaluate(() => {
    for (const id of ['d', 'other'])
      localStorage.setItem(`author:draft:${id}`, JSON.stringify({ draft: {}, dirty: true }))
  })
const copyKeys = (page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('author:draft:'))
      .sort()
  )

test('delete draft: confirm removes the row', async ({ page }) => {
  await open(page, {
    list: () => ({ body: [board({ id: 'd', title: 'Doomed' })] }),
    remove: () => ({ body: [{ id: 'd' }] }),
  })
  await seedCopies(page)
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Doomed')).toHaveCount(0)
  await expect(page.getByText('No boards yet')).toBeVisible()
  // Only the deleted board's local copy goes.
  expect(await copyKeys(page)).toEqual(['author:draft:other'])
})

test('delete draft: refused delete (zero rows) shows an error', async ({ page }) => {
  await open(page, {
    list: () => ({ body: [board({ id: 'd', title: 'Sticky' })] }),
    remove: () => ({ body: [] }),
  })
  await seedCopies(page)
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not delete this board.')
  await expect(page.getByText('Sticky')).toBeVisible()
  // A failed delete keeps the local copy.
  expect(await copyKeys(page)).toEqual(['author:draft:d', 'author:draft:other'])
})

test('a load error is announced with the server words and offers a retry', async ({ page }) => {
  let failing = true
  await open(page, {
    list: () => (failing ? { status: 500, body: { message: 'stubbed failure' } } : { body: MIXED }),
  })
  await expect(section(page).getByRole('alert')).toContainText("Couldn't load your boards. stubbed failure")
  await expect(navLink(page, 'Liked')).toBeVisible()
  failing = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(rows(page)).toHaveCount(4)
})

// The user has moved on by the time the write resolves: the editor must not take over.
for (const [what, stubs, start] of [
  [
    'Create',
    (write) => ({ insert: write.handler }),
    async (page) => {
      await page.getByRole('button', { name: 'New board' }).click()
      await page.getByLabel('Title').fill('Late')
      await page.getByRole('button', { name: 'Create' }).click()
    },
  ],
  [
    'Edit a copy',
    (write) => ({
      list: (req) =>
        req.headers().accept?.includes('vnd.pgrst.object')
          ? { body: { ...MIXED[1], cells: [], placements: [] } }
          : { body: MIXED },
      insert: write.handler,
    }),
    (page) => row(page, 'Public A').getByRole('button', { name: 'Edit a copy' }).click(),
  ],
]) {
  test(`leaving the section while ${what} is under way: it does not open the editor`, async ({ page }) => {
    const write = gate(() => ({ status: 201, body: { id: 'late' } }))
    await open(page, stubs(write))
    await start(page)
    await write.asked
    await navLink(page, 'Liked').click()
    // The URL changes before the old section is gone: only the new one on screen means the user has left.
    await expect(page.getByText('No liked boards yet')).toBeVisible()
    const answered = page.waitForResponse((r) => r.url().includes('/rest/v1/boards') && r.request().method() === 'POST')
    write.release()
    await (await answered).finished()
    await expect(page.getByText('No liked boards yet')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(`${ORIGIN}/me`)
  })
}

test('back on the section while a copy is still under way: the list waits for it and then shows it', async ({
  page,
}) => {
  const write = gate(() => ({ status: 201, body: { id: 'copy' } }))
  let made = false
  const seen = await open(page, {
    list: (req) => {
      if (req.headers().accept?.includes('vnd.pgrst.object'))
        return { body: { ...MIXED[1], cells: [], placements: [] } }
      return { body: made ? [board({ id: 'copy', title: 'The copy' }), MIXED[1]] : [MIXED[1]] }
    },
    insert: async (req) => {
      const reply = await write.handler(req)
      made = true
      return reply
    },
  })
  await row(page, 'Public A').getByRole('button', { name: 'Edit a copy' }).click()
  await write.asked
  await navLink(page, 'Liked').click()
  const lists = () => seen.filter((r) => r.method === 'GET' && !r.table && r.url.includes('owner_id'))
  const before = lists().length
  await navLink(page, 'My boards').click()
  await expect(section(page).getByRole('status')).toHaveText('Loading…')
  expect(lists()).toHaveLength(before)
  write.release()
  await expect(row(page, 'The copy')).toBeVisible()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
})

test('a section whose code cannot be loaded says so and keeps the links', async ({ page }) => {
  const code = '**/pages/me/AuthorSection.jsx*'
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }), likes: { GET: () => ({ body: [] }) } })
  await page.route(code, (route) => route.abort())
  await page.goto('/me')
  await navLink(page, 'My boards').click()
  await expect(section(page).getByRole('alert')).toContainText("We couldn't load this page.")
  await navLink(page, 'Liked').click()
  await expect(page.getByText('No liked boards yet')).toBeVisible()
  await navLink(page, 'My boards').click()
  await page.unroute(code)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('No boards yet')).toBeVisible()
})

test('a personal area whose code cannot be loaded says so instead of going blank', async ({ page }) => {
  const code = '**/pages/me/MePage.jsx*'
  await stubSupabase(page)
  await page.route(code, (route) => route.abort())
  await page.goto('/me/boards')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("We couldn't load this page.")
  await page.unroute(code)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to see your boards, clues and likes.')
})

for (const signedIn of [false, true]) {
  test(`/author lands on /me/boards, keeping query and hash, and Back does not bounce (signed ${signedIn ? 'in' : 'out'})`, async ({
    page,
  }) => {
    if (signedIn) await fakeSignIn(page)
    await stubSupabase(page, { list: () => ({ body: [] }), likes: { GET: () => ({ body: [] }) } })
    await page.goto('/privacy')
    await page.goto('/author?x=1#h')
    await expect(page).toHaveURL(`${ORIGIN}/me/boards?x=1#h`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      signedIn ? 'My page' : 'Sign in to see your boards, clues and likes.'
    )
    await page.goBack()
    await expect(page).toHaveURL(`${ORIGIN}/privacy`)
  })
}

test('sign-in after following the old /author address returns to /me/boards', async ({ page }) => {
  await stubSupabase(page)
  await page.goto('/author')
  const url = await authorizeUrl(page, page.getByRole('main').getByRole('button', { name: 'Sign in with Google' }))
  expect(url.searchParams.get('redirect_to')).toBe(`${ORIGIN}/me/boards`)
})

test('the editor and the local editor keep their addresses', async ({ page }) => {
  await stubSupabase(page)
  for (const path of ['/author/b1', '/author/local']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to author boards.')
    await expect(page).toHaveURL(ORIGIN + path)
  }
})

test('the dev-only local editor is linked from the list', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('link', { name: 'Local editor' })).toHaveAttribute('href', '/author/local')
})

const AUTHOR_CODE = /pages\/author|copy\/author|styles\/author\.css|AuthorSection/

// Opens /me signed in and returns the URLs requested, once the page has gone quiet.
async function openLiked(page) {
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }), likes: { GET: () => ({ body: [] }) } })
  await page.goto('/me')
  await expect(page.getByText('No liked boards yet')).toBeVisible()
  await page.waitForLoadState('networkidle')
  return urls
}

test('author code, copy and styles: none on /me', async ({ page }) => {
  const urls = await openLiked(page)
  expect(urls.filter((u) => AUTHOR_CODE.test(u))).toEqual([])
})

test('author code, copy and styles: loaded once a section needs it', async ({ page }) => {
  const urls = await openLiked(page)
  await navLink(page, 'My boards').click()
  await expect(page.getByText('No boards yet')).toBeVisible()
  expect(urls.some((u) => /pages\/author\/MyBoardsPage/.test(u))).toBe(true)
  // The editor stays out until a board is opened.
  expect(urls.filter((u) => /DraftEditorPage/.test(u))).toEqual([])
})

test('the old /author address loads no editor code', async ({ page }) => {
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  await stubSupabase(page)
  await page.goto('/author')
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await page.waitForLoadState('networkidle')
  expect(urls.filter((u) => AUTHOR_CODE.test(u))).toEqual([])
})

// While the section's code is on its way, focus stays on the pressed link.
test('a section loads under the links without taking focus from them', async ({ page }) => {
  const code = gate((route) => route.continue())
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }), likes: { GET: () => ({ body: [] }) } })
  await page.route('**/pages/me/AuthorSection.jsx*', code.handler)
  await page.goto('/me')
  const boards = navLink(page, 'My boards')
  await boards.focus()
  await page.keyboard.press('Enter')
  await expect(section(page).getByRole('status')).toHaveText('Loading…')
  await expect(boards).toBeFocused()
  code.release()
  await expect(page.getByText('No boards yet')).toBeVisible()
  await expect(boards).toBeFocused()
})

const TEXT = {
  he: {
    copy: 'עריכת עותק',
    view: 'צפייה בעורך',
    all: 'הכול',
    drafts: 'טיוטות',
    published: 'פורסמו',
    none: 'אין טיוטות.',
    empty: 'עדיין אין לוחות. אפשר ליצור את הראשון.',
    failed: 'לא הצלחנו לטעון את הלוחות.',
  },
  en: {
    copy: 'Edit a copy',
    view: 'View in editor',
    all: 'All',
    drafts: 'Drafts',
    published: 'Published',
    none: 'No drafts.',
    empty: 'No boards yet. Create your first one.',
    failed: "Couldn't load your boards.",
  },
}

for (const lang of ['he', 'en']) {
  const t = TEXT[lang]
  for (const [state, list, ready] of [
    ['empty', () => ({ body: [] }), (page) => page.getByText(t.empty)],
    ['list', () => ({ body: MIXED }), (page) => page.getByText('My draft')],
    ['load error', () => ({ status: 500, body: { message: 'stubbed failure' } }), (page) => page.getByText(t.failed)],
  ]) {
    test(`320px and axe: /me/boards ${state} (${lang})`, async ({ page }) => {
      await setLang(page, lang)
      await open(page, { list })
      await expect(ready(page)).toBeVisible()
      await expectAccessible(page)
    })
  }

  test(`320px and axe: /me/boards an empty filter result (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await open(page, { list: () => ({ body: MIXED.slice(1) }) })
    await filter(page, t.drafts).click()
    await expect(page.getByText(t.none)).toBeVisible()
    await expectAccessible(page)
  })

  test(`forced colours: the filter in use is still marked (${lang})`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' })
    await setLang(page, lang)
    await open(page, { list: () => ({ body: MIXED }) })
    await filter(page, t.published).click()
    await expect(filter(page, t.published)).toHaveCSS('text-decoration-line', 'underline')
    await expect(filter(page, t.drafts)).toHaveCSS('text-decoration-line', 'none')
  })
}

for (const lang of ['he', 'en']) {
  test(`the filter and the actions on a published board are worded as planned (${lang})`, async ({ page }) => {
    const t = TEXT[lang]
    await setLang(page, lang)
    await open(page, { list: () => ({ body: [MIXED[1]] }) })
    for (const name of [t.all, t.drafts, t.published]) await expect(filter(page, name)).toBeVisible()
    await expect(page.getByRole('button', { name: t.copy, exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: `${t.view}: Public A` })).toHaveText(t.view)
  })
}

test.describe('size fields on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, hasTouch: true })

  test('typing after a tap replaces the size, also on a second tap', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'New board' }).click()
    const field = page.getByLabel('Rows', { exact: true })
    await field.tap()
    await page.keyboard.type('20') // not fill, which replaces anyway
    await expect(field).toHaveValue('20')
    await field.tap()
    await page.keyboard.type('7')
    await expect(field).toHaveValue('7')
  })
})
