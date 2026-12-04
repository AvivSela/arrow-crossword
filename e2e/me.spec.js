// The personal area (/me): its sections and their URLs, the sign-in prompt, the published boards (the Liked section is in
// likes.spec.js), and the public board list it relies on.

import { test, expect } from '@playwright/test'
import {
  authorizeUrl,
  fakeSession,
  fakeSignIn,
  gate,
  signInElsewhere,
  stubSupabase,
  TEST_USER,
} from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { PORT } from './env.js'

const ORIGIN = `http://localhost:${PORT}`

const TEXT = {
  he: {
    prompt: 'כדי לראות את האזור האישי צריך להתחבר.',
    published: 'לוחות שפרסמתי',
    empty: 'עוד לא פרסמתם לוחות. אפשר לבנות תשבץ באזור המחברים ולפרסם אותו, וכל מי שיקבל את הקישור יוכל לפתור.',
  },
  en: {
    title: 'My page',
    prompt: 'Sign in to see your page.',
    published: 'Published',
    empty:
      "You haven't published a board yet. Build a puzzle in the author area and publish it; anyone with the link can solve it.",
  },
}

const board = (id, title, status, listed) => ({ id, title, status, listed, rows: 5, cols: 7 })
const BOARDS = [
  board('p1', 'Listed puzzle', 'published', true),
  board('p2', 'Unlisted puzzle with a very long title that has to wrap on a phone', 'published', false),
  board('r1', 'Removed puzzle', 'removed', true),
]

const heading = (page) => page.getByRole('heading', { level: 1 })
const link = (page, name) => page.getByRole('main').getByRole('link', { name, exact: true })
const current = (page) => page.getByRole('main').locator('nav [aria-current="page"]')

async function openSignedIn(page, list = () => ({ body: BOARDS })) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, { list, likes: { GET: () => ({ body: [] }) } })
  await page.goto('/me/boards')
  return seen
}

async function expectSignedOutView(page) {
  const main = page.getByRole('main')
  await expect(heading(page)).toHaveText(TEXT.en.prompt)
  await expect(main.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Back to puzzles' })).toHaveAttribute('href', '/play')
}

// Every test sets up its own page.
test.describe.configure({ mode: 'parallel' })

test.beforeEach(({ page }) => setLang(page, 'en'))

test('signed out: a sign-in prompt, a way back to the puzzles and no boards request', async ({ page }) => {
  const seen = await stubSupabase(page)
  await page.goto('/me')
  await expectSignedOutView(page)
  await page.waitForLoadState('networkidle')
  expect(seen).toEqual([])
})

for (const path of ['/me', '/me/boards']) {
  test(`signed out on ${path}: signing in from the prompt asks to return there`, async ({ page }) => {
    const seen = await stubSupabase(page)
    await page.goto(path)
    await expectSignedOutView(page)
    expect(seen).toEqual([])
    const url = await authorizeUrl(page, page.getByRole('main').getByRole('button', { name: 'Sign in with Google' }))
    expect(url.searchParams.get('redirect_to')).toBe(ORIGIN + path)
  })
}

const SECTIONS = [
  ['/me', 'Liked'],
  ['/me/boards', TEXT.en.published],
]

for (const [path, name] of SECTIONS) {
  test(`${path} opens its section, marks its link and stays there on reload`, async ({ page }) => {
    await fakeSignIn(page)
    await stubSupabase(page, { list: () => ({ body: BOARDS }), likes: { GET: () => ({ body: [] }) } })
    await page.goto(path)
    const expectOpen = async () => {
      await expect(page.getByRole('region', { name, exact: true })).toBeVisible()
      await expect(current(page)).toHaveText(name)
      await expect(current(page)).toHaveCount(1)
      await expect(heading(page)).toHaveText(TEXT.en.title)
    }
    await expectOpen()
    await page.reload()
    await expectOpen()
    await expect(page).toHaveURL(ORIGIN + path)
  })
}

test('the section links change the URL, and Back and Forward move between sections', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: BOARDS }), likes: { GET: () => ({ body: [] }) } })
  await page.goto('/me')
  await link(page, TEXT.en.published).click()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(current(page)).toHaveText(TEXT.en.published)
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await page.goBack()
  await expect(page).toHaveURL(`${ORIGIN}/me`)
  await expect(current(page)).toHaveText('Liked')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0)
  await page.goForward()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(current(page)).toHaveText(TEXT.en.published)
  // Pressing the current section's link adds no history step.
  await link(page, TEXT.en.published).click()
  await page.goBack()
  await expect(page).toHaveURL(`${ORIGIN}/me`)
})

for (const signedIn of [false, true]) {
  test(`an unknown /me path is not found (signed ${signedIn ? 'in' : 'out'})`, async ({ page }) => {
    if (signedIn) await fakeSignIn(page)
    const seen = await stubSupabase(page)
    await page.goto('/me/nope')
    await expect(heading(page)).toHaveText('Page not found.')
    await page.waitForLoadState('networkidle')
    expect(seen).toEqual([])
  })
}

test('an anonymous session gets the signed-out view', async ({ page }) => {
  await fakeSignIn(page, { anonymous: true })
  const seen = await stubSupabase(page)
  await page.goto('/me')
  await expectSignedOutView(page)
  await page.waitForLoadState('networkidle')
  expect(seen).toEqual([])
})

test('signed in: own published and removed boards, each with its mark and links', async ({ page }) => {
  const seen = await openSignedIn(page)
  const main = page.getByRole('main')
  await expect(heading(page)).toHaveText(TEXT.en.title)
  await expect(current(page)).toHaveText(TEXT.en.published)
  const rows = main.getByRole('listitem')
  await expect(rows).toHaveCount(3)

  const params = new URL(seen.find((r) => r.method === 'GET' && !r.table).url).searchParams
  expect(params.get('owner_id')).toBe(`eq.${TEST_USER.id}`)
  expect(params.get('status')).toBe('in.(published,removed)')
  expect(params.get('order')).toBe('published_at.desc')
  // The stub returns whole rows whatever is asked for, so check that what the rows read is requested.
  expect(params.get('select').split(',')).toEqual(
    expect.arrayContaining(['id', 'title', 'status', 'listed', 'rows', 'cols'])
  )

  const marks = ['Listed', 'Unlisted', 'Taken down']
  for (const [i, mark] of marks.entries()) {
    const row = rows.nth(i)
    await expect(row).toContainText(BOARDS[i].title)
    await expect(row).toContainText('5×7')
    for (const other of marks) {
      await expect(row.getByText(other, { exact: true })).toHaveCount(other === mark ? 1 : 0)
    }
  }

  const p1 = rows.first()
  const r1 = rows.last()
  await expect(p1.getByRole('link', { name: 'Listed puzzle', exact: true })).toHaveAttribute('href', '/b/p1')
  await expect(p1.getByRole('link', { name: 'Open in editor: Listed puzzle' })).toHaveAttribute('href', '/author/p1')
  await expect(r1.getByRole('link')).toHaveCount(0)
})

test('signed in with nothing published: explains publishing and links to the author area', async ({ page }) => {
  await openSignedIn(page, () => ({ body: [] }))
  const main = page.getByRole('main')
  await expect(main.getByText(TEXT.en.empty)).toBeVisible()
  await expect(main.getByRole('link', { name: 'Go to the author area' })).toHaveAttribute('href', '/author')
  await expect(main.getByRole('listitem')).toHaveCount(0)
})

test('a load error is announced and offers a retry', async ({ page }) => {
  let failing = true
  await openSignedIn(page, () => (failing ? { status: 500, body: { message: 'stubbed failure' } } : { body: BOARDS }))
  await expect(page.getByRole('alert')).toContainText("We couldn't load your boards.")
  failing = false
  await page.getByRole('button', { name: 'Try again' }).click()
  // Retrying reloads the page, which stays on the section.
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
})

test('signing out from the header on /me replaces the boards with the prompt', async ({ page }) => {
  await openSignedIn(page)
  await expect(page.getByText('Listed puzzle', { exact: true })).toBeVisible()
  await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click()
  await expectSignedOutView(page)
  for (const b of BOARDS) await expect(page.getByText(b.title)).toHaveCount(0)
})

test("switching straight to another user never shows the previous user's boards", async ({ page }) => {
  // The second user's boards are held back until released.
  const second = gate(() => ({ body: [board('q1', 'Second user puzzle', 'published', true)] }))
  await openSignedIn(page, (req) =>
    new URL(req.url()).searchParams.get('owner_id') === 'eq.test-user-2' ? second.handler(req) : { body: BOARDS }
  )
  const main = page.getByRole('main')
  await expect(main.getByRole('listitem')).toHaveCount(3)

  await signInElsewhere(page, fakeSession({ id: 'test-user-2' }))

  const expectNoneOfTheFirst = async () => {
    for (const b of BOARDS) await expect(page.getByText(b.title)).toHaveCount(0)
  }
  await second.asked
  await expectNoneOfTheFirst()
  await expect(main.getByRole('status')).toHaveText('Loading…')
  second.release()
  await expect(main.getByRole('link', { name: 'Second user puzzle', exact: true })).toBeVisible()
  await expect(main.getByRole('listitem')).toHaveCount(1)
  await expectNoneOfTheFirst()
})

for (const path of ['/play', '/']) {
  test(`list request on ${path} filters by status and listed`, async ({ page }) => {
    // Signed in, RLS also returns the owner's unpublished rows, so listed alone is not enough.
    await fakeSignIn(page)
    const seen = await stubSupabase(page, { list: () => ({ body: [] }) })
    await page.goto(path)
    // The hearts' own requests are recorded too; this is about the boards ones.
    const boardRequests = () => seen.filter((r) => !r.table)
    await expect.poll(() => boardRequests().length).toBeGreaterThan(0)
    for (const { url } of boardRequests()) {
      const params = new URL(url).searchParams
      expect(params.get('status')).toBe('eq.published')
      expect(params.get('listed')).toBe('eq.true')
    }
  })
}

const STATES = {
  'signed out': async (page, lang) => {
    await stubSupabase(page)
    await page.goto('/me')
    await expect(heading(page)).toHaveText(TEXT[lang].prompt)
  },
  list: async (page) => {
    await openSignedIn(page)
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  },
  empty: async (page, lang) => {
    await openSignedIn(page, () => ({ body: [] }))
    await expect(page.getByText(TEXT[lang].empty)).toBeVisible()
  },
}

for (const lang of ['he', 'en']) {
  for (const [state, open] of Object.entries(STATES)) {
    test(`320px and axe: /me ${state} (${lang})`, async ({ page }) => {
      await setLang(page, lang)
      await open(page, lang)
      await expectAccessible(page)
    })
  }
}

test('the /me code loads only on /me', async ({ page }) => {
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/play')
  await page.waitForLoadState('networkidle')
  expect(urls.filter((u) => /pages\/me/.test(u))).toEqual([])
  // The same pattern does match once the page is visited, so the check above can fail.
  await page.getByRole('banner').getByRole('link', { name: 'My page' }).click()
  await expect.poll(() => urls.filter((u) => /pages\/me/.test(u)).length).toBeGreaterThan(0)
})
