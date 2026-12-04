import { test, expect } from '@playwright/test'
import { fakeSession, fakeSignIn, storageKey, stubSupabase, TEST_USER } from './helpers/auth.js'
import { setLang } from './helpers/a11y.js'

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

test.beforeEach(({ page }) => setLang(page, 'en'))

test('signed out: shows the sign-in prompt and reads no boards', async ({ page }) => {
  const seen = await stubSupabase(page)
  await page.goto('/author')
  await expect(page.getByText('Sign in to author boards.')).toBeVisible()
  await expect(page.getByRole('main').getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  expect(seen).toHaveLength(0)
})

test('anonymous session counts as signed out', async ({ page }) => {
  await fakeSignIn(page, { anonymous: true })
  await stubSupabase(page)
  await page.goto('/author')
  await expect(page.getByText('Sign in to author boards.')).toBeVisible()
})

test('signed in, no boards: filters by owner, newest first', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/author')
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(page.getByText(`Signed in as ${TEST_USER.email}`)).toBeVisible()
  await expect(page.getByText('No boards yet')).toBeVisible()
  const url = new URL(seen[0].url)
  expect(url.searchParams.get('owner_id')).toBe(`eq.${TEST_USER.id}`)
  expect(url.searchParams.get('order')).toBe('updated_at.desc')
})

test('signed in: badges, Delete only on drafts, Fork only on published', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({
      body: [
        board({ id: 'd', title: 'My draft' }),
        board({ id: 'l', title: 'Public A', status: 'published', listed: true }),
        board({ id: 'u', title: 'Hidden B', status: 'published', listed: false }),
      ],
    }),
  })
  await page.goto('/author')
  const row = (name) => page.getByRole('listitem').filter({ hasText: name })
  await expect(row('My draft').getByText('draft', { exact: true })).toBeVisible()
  await expect(row('Public A').getByText('published, listed')).toBeVisible()
  await expect(row('Hidden B').getByText('published, unlisted')).toBeVisible()
  await expect(row('My draft').getByRole('button', { name: 'Delete' })).toBeVisible()
  await expect(row('My draft').getByRole('button', { name: 'Fork' })).toHaveCount(0)
  await expect(row('Public A').getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await expect(row('Public A').getByRole('button', { name: 'Fork' })).toBeVisible()
})

test('new board: posts blank board and opens the editor', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: () => ({ body: [] }),
    insert: () => ({ status: 201, body: { id: 'new-id' } }),
  })
  await page.goto('/author')
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Title').fill('Fresh')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/author\/new-id$/)
  const post = seen.find((r) => r.method === 'POST')
  expect(post.body).toMatchObject({ title: 'Fresh', rows: 5, cols: 5, placements: [] })
  expect(post.body.cells).toHaveLength(5)
})

test('new board: quota error is readable', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: [] }),
    insert: () => ({ status: 400, body: { code: '54000', message: 'board limit reached' } }),
  })
  await page.goto('/author')
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Title').fill('Too many')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('alert')).toContainText('limit of 50 boards')
})

test('delete draft: confirm removes the row', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: [board({ id: 'd', title: 'Doomed' })] }),
    remove: () => ({ body: [{ id: 'd' }] }),
  })
  await page.goto('/author')
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Doomed')).toHaveCount(0)
  await expect(page.getByText('No boards yet')).toBeVisible()
})

test('delete draft: refused delete (zero rows) shows an error', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: [board({ id: 'd', title: 'Sticky' })] }),
    remove: () => ({ body: [] }),
  })
  await page.goto('/author')
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not delete this board.')
  await expect(page.getByText('Sticky')).toBeVisible()
})

test('sign out returns to the sign-in prompt', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/author')
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Sign in to author boards.')).toBeVisible()
})

test('a sign-out that fails on the boards page keeps the session and says so', async ({ page }) => {
  test.slow() // supabase-js retries the refresh for about half a minute before giving up
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/author')
  const signOut = page.getByRole('main').getByRole('button', { name: 'Sign out' })
  await expect(signOut).toBeVisible()
  // The token has expired since the page loaded, and the network is gone.
  await page.route('**/auth/v1/token*', (route) => route.abort())
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify(fakeSession({ expired: true }))]
  )
  await signOut.click()
  await expect(page.getByRole('main').getByRole('alert')).toHaveText("We couldn't sign you out. Try again.", {
    timeout: 60_000,
  })
  await expect(signOut).toBeVisible()
})
