import { test, expect } from '@playwright/test'
import { fakeSignIn, stubSupabase } from './helpers/auth.js'
import { setLang } from './helpers/a11y.js'

const clue = (over) => ({
  id: 'c1',
  clue: 'פרי אדום',
  answer: 'תפוח',
  length: 4,
  archived_at: null,
  created_at: '2026-01-02T00:00:00Z',
  ...over,
})
const bankRequests = (seen, method) => seen.filter((r) => r.table === 'clue_bank' && r.method === method)

test.beforeEach(({ page }) => setLang(page, 'en'))

test('signed out: /author/clues shows the sign-in prompt and reads no clues', async ({ page }) => {
  const seen = await stubSupabase(page)
  await page.goto('/author/clues')
  await expect(page.getByText('Sign in to author boards.')).toBeVisible()
  expect(seen).toHaveLength(0)
})

test('lists active clues newest first; empty state', async ({ page }) => {
  await fakeSignIn(page)
  let rows = [clue(), clue({ id: 'c2', clue: 'עיר בירה', answer: 'ירושלים', length: 7 })]
  const seen = await stubSupabase(page, { clues: { GET: () => ({ body: rows }) } })
  await page.goto('/author/clues')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByText('7 letters')).toBeVisible()
  const url = new URL(seen[0].url)
  expect(url.searchParams.get('archived_at')).toBe('is.null')
  expect(url.searchParams.get('order')).toBe('created_at.desc')

  rows = []
  await page.reload()
  await expect(page.getByText('No clues yet')).toBeVisible()
})

test('My boards links to My clues', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: [] }), clues: { GET: () => ({ body: [] }) } })
  await page.goto('/me/boards')
  await page.getByRole('link', { name: 'My clues' }).click()
  await expect(page.getByRole('heading', { name: 'My clues' })).toBeVisible()
})

test('add: checks first, then creates; the same pair again shows one row and inserts nothing', async ({ page }) => {
  await fakeSignIn(page)
  const created = clue({ id: 'new' })
  let server = []
  const seen = await stubSupabase(page, {
    clues: {
      GET: () => ({ body: server }),
      POST: () => {
        server = [created]
        return { status: 201, body: [created] }
      },
    },
  })
  await page.goto('/author/clues')
  await expect(page.getByText('No clues yet')).toBeVisible()
  const clueBox = page.getByLabel('Clue', { exact: true })
  const answerBox = page.getByLabel('Answer')
  const add = page.getByRole('button', { name: 'Add' })

  // Invalid input names the problem and sends nothing.
  await clueBox.fill('פרי אדום')
  await answerBox.fill('apple')
  await add.click()
  await expect(page.getByRole('alert')).toContainText('only Hebrew letters')
  await answerBox.fill('')
  await add.click()
  await expect(page.getByRole('alert')).toContainText('Enter an answer')
  await clueBox.fill('')
  await answerBox.fill('תפוח')
  await add.click()
  await expect(page.getByRole('alert')).toContainText('Enter a clue')
  await clueBox.fill('x'.repeat(201))
  await add.click()
  await expect(page.getByRole('alert')).toContainText('limited to 200')
  // Only list reads (the effect runs twice in dev StrictMode): no lookup or write for invalid input.
  expect(seen.every((r) => r.method === 'GET' && new URL(r.url).searchParams.has('archived_at'))).toBe(true)

  // Valid input: the trimmed pair is inserted and listed.
  await clueBox.fill('  פרי אדום ')
  await add.click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  expect(bankRequests(seen, 'POST')).toHaveLength(1)
  expect(bankRequests(seen, 'POST')[0].body).toEqual([{ clue: 'פרי אדום', answer: 'תפוח' }])

  // Same pair again: the lookup finds it, so there is no second insert and still one row.
  await clueBox.fill('פרי אדום')
  await answerBox.fill('תפוח')
  await add.click()
  await expect(clueBox).toHaveValue('')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(bankRequests(seen, 'POST')).toHaveLength(1)
})

test('edit: patches only the clue text; the answer has no input', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    clues: {
      GET: () => ({ body: [clue()] }),
      PATCH: (req) => ({ body: clue({ clue: JSON.parse(req.postData()).clue }) }),
    },
  })
  await page.goto('/author/clues')
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('textbox', { name: 'Edit clue' })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(3) // add form (2) and the clue being edited; never the answer
  await page.getByRole('textbox', { name: 'Edit clue' }).fill('פרי עגול')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('פרי עגול')).toBeVisible()
  const patch = bankRequests(seen, 'PATCH')
  expect(patch).toHaveLength(1)
  expect(patch[0].body).toEqual({ clue: 'פרי עגול' })
  expect(new URL(patch[0].url).searchParams.get('id')).toBe('eq.c1')
})

test('archive: cancel keeps the row, confirm removes it', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    clues: { GET: () => ({ body: [clue()] }), PATCH: () => ({ body: [{ id: 'c1' }] }) },
  })
  await page.goto('/author/clues')
  const row = page.getByRole('listitem')
  await row.getByRole('button', { name: 'Archive' }).click()
  await expect(page.getByText('Archive this clue?')).toBeVisible()
  await row.getByRole('button', { name: 'Cancel' }).click()
  await expect(row).toHaveCount(1)
  expect(bankRequests(seen, 'PATCH')).toHaveLength(0)

  await row.getByRole('button', { name: 'Archive' }).click()
  await row.getByRole('button', { name: 'Archive' }).click()
  await expect(row).toHaveCount(0)
  const patch = bankRequests(seen, 'PATCH')
  expect(patch).toHaveLength(1)
  expect(Object.keys(patch[0].body)).toEqual(['archived_at'])
  expect(typeof patch[0].body.archived_at).toBe('string')
})

test('search narrows by clue or answer', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    clues: { GET: () => ({ body: [clue(), clue({ id: 'c2', clue: 'עיר בירה', answer: 'ירושלים', length: 7 })] }) },
  })
  await page.goto('/author/clues')
  await page.getByLabel('Search').fill('ירושל')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByText('עיר בירה')).toBeVisible()
  await page.getByLabel('Search').fill('אדום')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Search').fill('zzz')
  await expect(page.getByText('No clues match.')).toBeVisible()
})
