// The personal area (/me): its sections and their URLs, the sign-in prompt, a change of user, and the public board list
// it relies on. The sections themselves are in likes.spec.js and me-boards.spec.js.

import { test, expect } from '@playwright/test'
import {
  authorizeUrl,
  fakeSession,
  fakeSignIn,
  TEST_PROFILE,
  TEST_USER,
  gate,
  signInElsewhere,
  stubSupabase,
} from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { ORIGIN } from './env.js'

const TEXT = {
  he: {
    prompt: 'כדי לראות את הלוחות וההגדרות שלכם ואת התשבצים שאהבתם צריך להתחבר.',
  },
  en: {
    title: 'My page',
    prompt: 'Sign in to see your boards, clues and likes.',
    boards: 'My boards',
    clues: 'My clues',
  },
}

const board = (id, title, status, listed) => ({
  id,
  title,
  status,
  listed,
  rows: 5,
  cols: 7,
  updated_at: new Date().toISOString(),
})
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

for (const path of ['/me', '/me/boards', '/me/clues']) {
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
  ['/me/boards', TEXT.en.boards],
  ['/me/clues', TEXT.en.clues],
]

for (const [path, name] of SECTIONS) {
  test(`${path} opens its section, marks its link and stays there on reload`, async ({ page }) => {
    await fakeSignIn(page)
    await stubSupabase(page, {
      list: () => ({ body: BOARDS }),
      likes: { GET: () => ({ body: [] }) },
      clues: { GET: () => ({ body: [] }) },
    })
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
  await link(page, TEXT.en.boards).click()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(current(page)).toHaveText(TEXT.en.boards)
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await page.goBack()
  await expect(page).toHaveURL(`${ORIGIN}/me`)
  await expect(current(page)).toHaveText('Liked')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0)
  await page.goForward()
  await expect(page).toHaveURL(`${ORIGIN}/me/boards`)
  await expect(current(page)).toHaveText(TEXT.en.boards)
  // Pressing the current section's link adds no history step.
  await link(page, TEXT.en.boards).click()
  await page.goBack()
  await expect(page).toHaveURL(`${ORIGIN}/me`)
})

test('moving between the two author sections shows the one asked for', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: BOARDS }),
    likes: { GET: () => ({ body: [] }) },
    clues: { GET: () => ({ body: [] }) },
  })
  await page.goto('/me/boards')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await link(page, TEXT.en.clues).click()
  await expect(page.getByRole('region', { name: TEXT.en.clues }).getByText('No clues yet')).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('region', { name: TEXT.en.boards }).getByRole('listitem')).toHaveCount(3)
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

for (const lang of ['he', 'en']) {
  test(`320px and axe: /me signed out (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await stubSupabase(page)
    await page.goto('/me')
    await expect(heading(page)).toHaveText(TEXT[lang].prompt)
    await expectAccessible(page)
  })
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

// Three links do not fit one line of a phone: each must still be a closed box.
test('the section links that wrap on a 320px phone keep all their borders', async ({ page }) => {
  await setLang(page, 'he')
  await page.setViewportSize({ width: 320, height: 700 })
  await fakeSignIn(page)
  await stubSupabase(page, { likes: { GET: () => ({ body: [] }) } })
  await page.goto('/me')
  const links = page.getByRole('main').getByRole('navigation').getByRole('link')
  await expect(links).toHaveCount(3)
  for (const l of await links.all()) await expect(l).toHaveCSS('border-bottom-width', '2px')
})

test('signed in: /me tells the user who is signed in, with their name and email', async ({ page }) => {
  await openSignedIn(page)
  await expect(page.getByRole('main').getByText('Signed in as')).toContainText(
    `${TEST_PROFILE.full_name} (${TEST_USER.email})`
  )
})
