import { test, expect } from '@playwright/test'
import { authorizeUrl, fakeSignIn, stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { ORIGIN } from './env.js'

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

test('signed out: /me/clues shows the sign-in prompt, reads no clues and signs in back to it', async ({ page }) => {
  const seen = await stubSupabase(page)
  await page.goto('/me/clues')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to see your boards, clues and likes.')
  await page.waitForLoadState('networkidle')
  expect(seen).toEqual([])
  const url = await authorizeUrl(page, page.getByRole('main').getByRole('button', { name: 'Sign in with Google' }))
  expect(url.searchParams.get('redirect_to')).toBe(`${ORIGIN}/me/clues`)
})

for (const signedIn of [false, true]) {
  test(`/author/clues lands on /me/clues, keeping query and hash, and Back does not bounce (signed ${signedIn ? 'in' : 'out'})`, async ({
    page,
  }) => {
    if (signedIn) await fakeSignIn(page)
    await stubSupabase(page, { clues: { GET: () => ({ body: [] }) } })
    await page.goto('/privacy')
    await page.goto('/author/clues?x=1#h')
    await expect(page).toHaveURL(`${ORIGIN}/me/clues?x=1#h`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      signedIn ? 'My page' : 'Sign in to see your boards, clues and likes.'
    )
    await page.goBack()
    await expect(page).toHaveURL(`${ORIGIN}/privacy`)
  })
}

test('lists active clues newest first; empty state', async ({ page }) => {
  await fakeSignIn(page)
  let rows = [clue(), clue({ id: 'c2', clue: 'עיר בירה', answer: 'ירושלים', length: 7 })]
  const seen = await stubSupabase(page, { clues: { GET: () => ({ body: rows }) } })
  await page.goto('/me/clues')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByText('7 letters')).toBeVisible()
  const url = new URL(bankRequests(seen, 'GET')[0].url)
  expect(url.searchParams.get('archived_at')).toBe('is.null')
  expect(url.searchParams.get('order')).toBe('created_at.desc,id.asc')

  rows = []
  await page.reload()
  await expect(page.getByText('No clues yet')).toBeVisible()
})

test('the section links lead to the clue bank, which the board list no longer links to itself', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: [] }),
    likes: { GET: () => ({ body: [] }) },
    clues: { GET: () => ({ body: [] }) },
  })
  await page.goto('/me/boards')
  await expect(page.getByText('No boards yet')).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'My clues' })).toHaveCount(1)
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'My clues' }).click()
  await expect(page).toHaveURL(`${ORIGIN}/me/clues`)
  await expect(page.getByRole('region', { name: 'My clues' }).getByText('No clues yet')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My page')
  await expect(page.getByRole('main').getByRole('link', { name: '← My boards' })).toHaveCount(0)
})

for (const [lang, failed, retry] of [
  ['he', 'לא הצלחנו לטעון את ההגדרות.', 'ניסיון נוסף'],
  ['en', "Couldn't load your clues.", 'Retry'],
]) {
  test(`a load error is announced and offers a retry on the same section (${lang})`, async ({ page }) => {
    let failing = true
    await setLang(page, lang)
    await fakeSignIn(page)
    await stubSupabase(page, {
      likes: { GET: () => ({ body: [] }) },
      clues: { GET: () => (failing ? { status: 500, body: { message: 'stubbed failure' } } : { body: [clue()] }) },
    })
    await page.goto('/me/clues')
    await expect(page.getByRole('alert')).toContainText(`${failed} stubbed failure`)
    await expectAccessible(page)
    failing = false
    await page.getByRole('button', { name: retry }).click()
    await expect(page).toHaveURL(`${ORIGIN}/me/clues`)
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
  })
}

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
  await page.goto('/me/clues')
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
  // The counter already says it: announced once, with no second message.
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('[aria-live=polite]', { hasText: 'limited to 200' })).toHaveCount(1)
  await expect(page.getByText('limited to 200')).toHaveCount(2) // the visible counter and its announcement
  // Only list reads (the effect runs twice in dev StrictMode): no lookup or write for invalid input.
  const bank = seen.filter((r) => r.table === 'clue_bank')
  expect(bank.every((r) => r.method === 'GET' && new URL(r.url).searchParams.has('archived_at'))).toBe(true)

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
  // It says so, and marks the row it already has.
  await expect(page.getByRole('status')).toHaveText(/already in your list/)
  await expect(page.getByRole('listitem')).toHaveClass(/au-row--found/)
})

test('edit: patches only the clue text; the answer has no input', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    clues: {
      GET: () => ({ body: [clue()] }),
      PATCH: (req) => ({ body: clue({ clue: JSON.parse(req.postData()).clue }) }),
    },
  })
  await page.goto('/me/clues')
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

test('edit: Enter saves, Escape restores the old text, an invalid edit stays open with the reason', async ({
  page,
}) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    clues: {
      GET: () => ({ body: [clue()] }),
      PATCH: (req) => ({ body: clue({ clue: JSON.parse(req.postData()).clue }) }),
    },
  })
  await page.goto('/me/clues')
  const box = page.getByRole('textbox', { name: 'Edit clue' })

  await page.getByRole('button', { name: 'Edit' }).click()
  await box.fill('פרי עגול')
  await box.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(page.getByText('פרי אדום')).toBeVisible()
  expect(bankRequests(seen, 'PATCH')).toHaveLength(0)

  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(box).toHaveValue('פרי אדום')
  await box.fill('   ')
  await box.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(box).toBeVisible()
  expect(bankRequests(seen, 'PATCH')).toHaveLength(0)

  await box.fill('פרי עגול')
  await box.press('Enter')
  await expect(page.getByText('פרי עגול')).toBeVisible()
  expect(bankRequests(seen, 'PATCH')).toHaveLength(1)
})

test('archive: cancel keeps the row, confirm removes it', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    clues: { GET: () => ({ body: [clue()] }), PATCH: () => ({ body: [{ id: 'c1' }] }) },
  })
  await page.goto('/me/clues')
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

for (const [lang, toggle, restore, done, none] of [
  ['he', 'הגדרות בארכיון', 'שחזור', 'ההגדרה שוחזרה וחזרה לרשימה.', 'אין הגדרות בארכיון.'],
  ['en', 'Archived clues', 'Restore', 'The clue was restored to your list.', 'No archived clues.'],
]) {
  test(`archived clues are listed on demand and restored (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await fakeSignIn(page)
    const gone = [
      clue({ archived_at: '2026-02-01T00:00:00Z' }),
      clue({ id: 'c2', clue: 'עיר בירה', answer: 'ירושלים', length: 7, archived_at: '2026-02-01T00:00:00Z' }),
    ]
    let allowed = false
    const seen = await stubSupabase(page, {
      clues: {
        GET: (req) => ({ body: new URL(req.url()).searchParams.get('archived_at') === 'is.null' ? [] : gone }),
        PATCH: (req) => {
          const id = new URL(req.url()).searchParams.get('id').replace('eq.', '')
          return { body: allowed ? [{ ...gone.find((c) => c.id === id), archived_at: null }] : [] }
        },
      },
    })
    await page.goto('/me/clues')
    const button = page.getByRole('button', { name: toggle })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('listitem')).toHaveCount(0)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('listitem')).toHaveCount(2)
    await expectAccessible(page)

    // A refused restore is explained and keeps the row.
    const first = page.getByRole('button', { name: restore, exact: true }).first()
    await first.click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(first).toBeFocused()

    allowed = true
    await first.click()
    await expect(page.getByText(done)).toBeVisible()
    // Moved to the active list, above the toggle; focus is on the next row's button.
    await expect(page.getByRole('listitem')).toHaveCount(2)
    await expect(page.getByRole('button', { name: restore, exact: true })).toHaveCount(1)
    await expect(page.getByRole('button', { name: restore, exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(button).toBeFocused()
    await expect(page.getByText(none)).toBeVisible()
    expect(bankRequests(seen, 'PATCH').map((r) => r.body)).toEqual(Array(3).fill({ archived_at: null }))
  })
}

test('a clue archived while the archived list is open appears in it', async ({ page }) => {
  await fakeSignIn(page)
  let archived = false
  await stubSupabase(page, {
    clues: {
      GET: (req) => {
        const active = new URL(req.url()).searchParams.get('archived_at') === 'is.null'
        return { body: active !== archived ? [clue()] : [] }
      },
      PATCH: () => {
        archived = true
        return { body: [{ id: 'c1' }] }
      },
    },
  })
  await page.goto('/me/clues')
  await page.getByRole('button', { name: 'Archived clues' }).click()
  await expect(page.getByText('No archived clues.')).toBeVisible()
  const row = page.getByRole('listitem')
  await row.getByRole('button', { name: 'Archive' }).click()
  await row.getByRole('button', { name: 'Archive' }).click()
  await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible()
  await expect(page.getByText('No archived clues.')).toHaveCount(0)
})

test('search narrows by clue or answer', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    clues: { GET: () => ({ body: [clue(), clue({ id: 'c2', clue: 'עיר בירה', answer: 'ירושלים', length: 7 })] }) },
  })
  await page.goto('/me/clues')
  await page.getByLabel('Search').fill('ירושל')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByText('עיר בירה')).toBeVisible()
  await page.getByLabel('Search').fill('אדום')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Search').fill('zzz')
  await expect(page.getByText('No clues match.')).toBeVisible()
})

const atLimit = () => ({ status: 400, body: { code: '54000', message: 'clue limit reached (10000)' } })

for (const [lang, message] of [
  ['he', 'הגעתם למגבלה של 10,000 הגדרות במאגר. אי אפשר להוסיף הגדרות חדשות.'],
  ['en', "You have reached the limit of 10,000 clues in your bank. New clues can't be added."],
]) {
  test(`add at the clue limit shows a translated message (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await fakeSignIn(page)
    await stubSupabase(page, { clues: { GET: () => ({ body: [] }), POST: atLimit } })
    await page.goto('/me/clues')
    const form = page.locator('form.au-form')
    await form.locator('input').nth(0).fill('פרי אדום')
    await form.locator('input').nth(1).fill('תפוח')
    await form.locator('button[type="submit"]').click()
    await expect(page.getByRole('alert')).toHaveText(message)
    await expect(form.locator('input').nth(1)).toHaveValue('תפוח')
  })
}

test('the clue field shows its 200-character limit and keeps pasted text whole', async ({ page }) => {
  await setLang(page, 'en')
  await fakeSignIn(page)
  await stubSupabase(page, { clues: { GET: () => ({ body: [] }) } })
  await page.goto('/me/clues')
  const clueBox = page.getByLabel('Clue', { exact: true })
  await expect(page.locator('#clue-count')).toHaveText('0 / 200')
  await clueBox.fill('א'.repeat(230))
  await expect(clueBox).toHaveValue('א'.repeat(230))
  await expect(page.locator('#clue-count')).toHaveText('The clue is limited to 200 characters.')
})
