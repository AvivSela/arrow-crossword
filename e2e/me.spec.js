// The personal page (/me): the sign-in prompt, the Published tab, and the public board list it relies on.

import { test, expect } from '@playwright/test'
import { CORS, fakeSession, fakeSignIn, storageKey, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { PORT } from './env.js'

const ORIGIN = `http://localhost:${PORT}`

const TEXT = {
  he: {
    title: 'האזור שלי',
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

const heading = (page, level = 1) => page.getByRole('heading', { level })

async function openSignedIn(page, list = () => ({ body: BOARDS })) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, { list })
  await page.goto('/me')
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

test('signed out: signing in from the prompt asks to return to /me', async ({ page }) => {
  await stubSupabase(page)
  await page.route('**/auth/v1/authorize*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Google</title>' })
  )
  await page.goto('/me')
  const request = page.waitForRequest('**/auth/v1/authorize*')
  await page.getByRole('main').getByRole('button', { name: 'Sign in with Google' }).click()
  expect(new URL((await request).url()).searchParams.get('redirect_to')).toBe(`${ORIGIN}/me`)
})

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
  await expect(heading(page, 2)).toHaveText(TEXT.en.published)
  const rows = main.getByRole('listitem')
  await expect(rows).toHaveCount(3)

  const params = new URL(seen.find((r) => r.method === 'GET').url).searchParams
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

  const [p1, , r1] = [rows.nth(0), rows.nth(1), rows.nth(2)]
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
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
})

test('signing out from the header on /me replaces the boards with the prompt', async ({ page }) => {
  await openSignedIn(page)
  await expect(page.getByText('Listed puzzle', { exact: true })).toBeVisible()
  await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click()
  await expectSignedOutView(page)
  for (const b of BOARDS) await expect(page.getByText(b.title)).toHaveCount(0)
})

// What supabase-js does in this tab when another one signs in as someone else: the new session is in storage and
// is broadcast on a channel named after the storage key. There is no signed-out state in between.
const signInElsewhere = (page, session) =>
  page.evaluate(
    ([key, value]) => {
      /* eslint-disable no-undef -- the callback runs in the browser */
      localStorage.setItem(key, JSON.stringify(value))
      new BroadcastChannel(key).postMessage({ event: 'SIGNED_IN', session: value })
      /* eslint-enable no-undef */
    },
    [storageKey, session]
  )

test("switching straight to another user never shows the previous user's boards", async ({ page }) => {
  await openSignedIn(page)
  const main = page.getByRole('main')
  await expect(main.getByRole('listitem')).toHaveCount(3)

  // The second user's boards are held back until released.
  let release
  const released = new Promise((resolve) => (release = resolve))
  let held
  const asked = new Promise((resolve) => (held = resolve))
  await page.route('**/rest/v1/boards*', async (route) => {
    const req = route.request()
    const owner = new URL(req.url()).searchParams.get('owner_id')
    if (req.method() !== 'GET' || owner !== 'eq.test-user-2') return route.fallback()
    held()
    await released
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify([board('q1', 'Second user puzzle', 'published', true)]),
    })
  })
  const session = fakeSession()
  await signInElsewhere(page, { ...session, user: { ...session.user, id: 'test-user-2' } })

  const expectNoneOfTheFirst = async () => {
    for (const b of BOARDS) await expect(page.getByText(b.title)).toHaveCount(0)
  }
  await asked
  await expectNoneOfTheFirst()
  await expect(main.getByRole('status')).toHaveText('Loading…')
  release()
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
    await expect.poll(() => seen.filter((r) => r.method === 'GET').length).toBeGreaterThan(0)
    for (const { url } of seen) {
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
