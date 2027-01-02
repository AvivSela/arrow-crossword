import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { CORS, fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { SID, stubSessionServer } from './helpers/solver.js'

// 3 x 4, with one picture definition over (0,0)-(1,1): its answer leaves it sideways from (0,1). The bottom row
// is a text clue.
const open = { role: 'open' }
const board = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows: 3,
  cols: 4,
  cells: Array.from({ length: 3 }, () => Array(4).fill(open)),
  placements: [
    {
      id: 'p1',
      clueCellPos: { r: 0, c: 1 },
      pictureAt: { r: 0, c: 0 },
      path: [
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'מי בתמונה', answer: 'אב', length: 2, image: 'u/pic.webp' },
    },
    {
      id: 'p2',
      clueCellPos: { r: 2, c: 0 },
      path: [
        { r: 2, c: 1 },
        { r: 2, c: 2 },
      ],
      snapshot: { clue: 'כוכב יום', answer: 'אב', length: 2 },
    },
  ],
}

// A 1x1 PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

test.describe('solving', () => {
  test.beforeEach(async ({ page }) => {
    // It keeps what is typed; a fixed session would clear the letters when it is read again.
    await stubSessionServer(page)
    // Registered after the stubs, so these take priority.
    await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: board }))
    await page.route('**/storage/v1/object/public/board-images/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL })
    )
    await page.goto(`/b/b1/s#${SID}`)
  })

  test('a picture covers four cells and all of it selects its answer', async ({ page }) => {
    const picture = page.getByRole('img', { name: 'מי בתמונה' })
    await expect(picture).toBeVisible()
    const [box, cell] = await Promise.all([
      page.locator('.sv-picture').boundingBox(),
      page.locator('.sv-cell--answer').first().boundingBox(),
    ])
    expect(Math.abs(box.width - (2 * cell.width + 1))).toBeLessThanOrEqual(1)
    expect(Math.abs(box.height - (2 * cell.height + 1))).toBeLessThanOrEqual(1)
    // Logical column 0 is on the right.
    expect(box.x).toBeGreaterThan(cell.x)

    // The far corner from the arrow.
    await page.locator('.sv-picture').click({ position: { x: box.width * 0.75, y: box.height * 0.75 } })
    await expect(page.locator('.sv-cluebar-text')).toContainText('מי בתמונה')
    await expect(page.locator('.sv-cluebar-picture')).toHaveAttribute('src', /board-images\/u\/pic\.webp/)
    await expect(page.getByRole('button', { name: 'מי בתמונה' })).toHaveAttribute('aria-current', 'true')
    await page.keyboard.type('אב')
    await expect(page.locator('.sv-letter')).toHaveCount(2)
  })

  test('the clue bar picture can be enlarged, on a narrow phone too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.locator('.sv-picture').click()
    const enlarge = page.getByRole('button', { name: 'הגדלת התמונה' })
    // The picture, itself the button, leaves the description readable.
    await expect(page.locator('.sv-cluebar-desc')).toHaveText('מי בתמונה')
    const [button, text] = await Promise.all([enlarge.boundingBox(), page.locator('.sv-cluebar-desc').boundingBox()])
    expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(44)
    expect(text.width).toBeGreaterThan(60)

    const dialog = page.getByRole('dialog', { name: 'מי בתמונה' })
    await enlarge.click()
    await expect(dialog.getByRole('img', { name: 'מי בתמונה' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'סגירה' })).toBeFocused()
    await expect(dialog.locator('.sv-viewer__desc')).toHaveText('מי בתמונה')
    const { violations } = await new AxeBuilder({ page }).include('dialog').analyze()
    expect(violations).toEqual([])
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // From the keyboard, focus goes back to the button.
    await enlarge.focus()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('button', { name: 'סגירה' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(enlarge).toBeFocused()
  })

  test('a picture clue, even with a long description, keeps the clue bar and the grid in place', async ({ page }) => {
    const long = 'מי הזמרת שמופיעה בתמונה הזאת על הבמה הגדולה בפסטיבל ערד בשנת אלף תשע מאות'
    const [picture, text] = board.placements
    const described = { ...picture, snapshot: { ...picture.snapshot, clue: long } }
    await page.route('**/rest/v1/boards*', (route) =>
      route.fulfill({ json: { ...board, placements: [described, text] } })
    )
    // Tall enough for the whole grid, so the overview map stays out of the bar.
    await page.setViewportSize({ width: 320, height: 1000 })
    await page.reload()

    const layout = async () => [
      (await page.locator('.sv-cluebar').boundingBox()).height,
      // In the page, not the window: selecting a clue may scroll.
      await page.locator('.sv-scroll').evaluate((el) => el.offsetTop),
    ]
    for (const width of [320, 500]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.getByRole('button', { name: 'כוכב יום' }).click()
      await expect(page.locator('.sv-cluebar-text')).toContainText('כוכב יום')
      const withText = await layout()
      await page.locator('.sv-picture').click()
      await expect(page.locator('.sv-cluebar-desc')).toHaveText(long)
      expect(await layout()).toEqual(withText)
    }

    // Cut in the bar, whole in the large view.
    await page.getByRole('button', { name: 'הגדלת התמונה' }).click()
    await expect(page.getByRole('dialog').locator('.sv-viewer__desc')).toHaveText(long)

    // A phone held sideways: the picture's top stays on screen with the description and Close under it.
    await page.setViewportSize({ width: 640, height: 360 })
    await expect(page.locator('.sv-viewer__img')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('dialog').getByRole('button', { name: 'סגירה' })).toBeInViewport({ ratio: 1 })
  })

  test('a picture clue states the word lengths outside its two-line description', async ({ page }) => {
    const [picture, text] = board.placements
    const words = { ...picture, snapshot: { ...picture.snapshot, answer: 'א ב', clue: 'תיאור ארוך '.repeat(20) } }
    await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: { ...board, placements: [words, text] } }))
    await page.setViewportSize({ width: 360, height: 640 })
    await page.reload()
    await page.locator('.sv-picture').click()
    const note = page.locator('.sv-cluebar-text > .sv-enum')
    await expect(note).toHaveText('(1, 1)')
    await expect(note).toBeInViewport({ ratio: 1 })
  })

  test('typing goes on after the enlarged picture is closed', async ({ page }) => {
    await page.locator('.sv-picture').click()
    const input = page.locator('.sv-input')
    const dialog = page.getByRole('dialog', { name: 'מי בתמונה' })
    const closings = [
      () => dialog.getByRole('button', { name: 'סגירה' }).click(),
      () => page.keyboard.press('Escape'),
      // What the browser fires for the Android back gesture.
      () => dialog.dispatchEvent('cancel'),
    ]
    for (const [i, close] of closings.entries()) {
      await page.getByRole('button', { name: 'הגדלת התמונה' }).click()
      await close()
      await expect(dialog).toHaveCount(0)
      await expect(input).toBeFocused()
      if (i < 2) {
        await page.keyboard.type('א')
        await expect(page.locator('.sv-letter')).toHaveCount(i + 1)
      }
    }
  })

  test('axe: a board with a picture has no violations', async ({ page }) => {
    await expect(page.getByRole('img', { name: 'מי בתמונה' })).toBeVisible()
    // With the picture clue in the bar.
    await page.locator('.sv-picture').click()
    await expect(page.getByRole('button', { name: 'הגדלת התמונה' })).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  })
})

const draftRow = (placements) => ({
  ...board,
  owner_id: TEST_USER.id,
  status: 'draft',
  listed: false,
  placements,
  updated_at: '2026-01-01T00:00:00Z',
})

const entry = { id: 'pic1', clue: '', answer: 'א', length: 1, image: 'u/pic.webp', archived_at: null }

// The editor on a draft of this 3 x 4 board, with `bank` as the author's clue bank.
async function openEditor(page, draft, bank = [], removed) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: (req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? draft : [draft] }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: {
      GET: (req) => ({ body: req.url().includes('answer=in.') ? [] : bank }),
      // As the database does, the new row holds what was sent.
      POST: (req) => ({ status: 201, body: [req.postDataJSON()].flat().map((row) => ({ ...entry, ...row })) }),
    },
  })
  await page.route('**/storage/v1/object/public/board-images/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PIXEL })
  )
  if (removed) await page.route('**/rest/v1/removed_clues*', (route) => route.fulfill({ headers: CORS, ...removed }))
  await page.goto('/author/b1')
  return {
    seen,
    saved: () => seen.filter((r) => r.method === 'PATCH' && !r.table).at(-1)?.body.placements,
    cell: (r, c) => page.locator(`[data-cell="${r}-${c}"]`),
  }
}

const kind = (page, name) => page.getByRole('group', { name: 'סוג ההגדרה' }).getByRole('button', { name })

test('the editor draws a picture clue and keeps paths off it', async ({ page }) => {
  const draft = draftRow([{ clueCellPos: { r: 0, c: 1 }, pictureAt: { r: 0, c: 0 }, path: [], image: 'u/pic.webp' }])
  const { cell } = await openEditor(page, draft)
  for (const [r, c] of [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ]) {
    await expect(cell(r, c)).toHaveCSS('background-image', /board-images\/u\/pic\.webp/)
  }
  await expect(page.getByRole('button', { name: 'תמונות' })).toHaveCount(0)

  // Draw out of the picture, then try to turn back into it.
  await cell(1, 0).click()
  await expect(kind(page, 'תמונה')).toHaveAttribute('aria-pressed', 'true')
  await cell(0, 2).click()
  await cell(1, 2).click()
  await expect(cell(1, 2).locator('.au-order')).toHaveText('2')
  await cell(1, 1).click()
  await expect(cell(1, 1).locator('.au-order')).toHaveCount(0)
  await expect(page.locator('[data-cell] .au-clue')).toHaveCount(0)
})

test('a picture without a file is reported and blocks Publish until it is replaced', async ({ page }) => {
  const draft = draftRow([
    { clueCellPos: { r: 0, c: 1 }, pictureAt: { r: 0, c: 0 }, path: [], clue: 'מי', image: 'u/gone.webp' },
  ])
  const { cell } = await openEditor(page, draft)
  await page.route('**/storage/v1/object/public/board-images/u/gone.webp', (route) =>
    route.fulfill({ status: 400, headers: CORS, json: { statusCode: '404' } })
  )
  await page.reload()

  const issue = page.getByRole('button', { name: /קובץ התמונה חסר/ })
  await expect(issue).toBeVisible()
  await expect(cell(0, 0)).toContainText('הקובץ חסר')
  await expect(page.locator('.au-missing')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'פרסום', exact: true })).toBeDisabled()

  // The error selects the clue, whose form says the same in place of the picture.
  await issue.click()
  await expect(page.locator('.au-picture')).toHaveCount(0)
  await expect(page.locator('.au-error')).toContainText('קובץ התמונה חסר')

  // Back to text: nothing is missing any more.
  await kind(page, 'טקסט').click()
  await expect(issue).toHaveCount(0)
  await expect(page.locator('.au-missing')).toHaveCount(0)
})

// What a picture take-down leaves in a draft: a link to a bank entry that is gone.
const takenDown = () =>
  draftRow([
    {
      clueCellPos: { r: 0, c: 1 },
      pictureAt: { r: 0, c: 0 },
      path: [
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      clueId: 'gone',
    },
  ])

test('a removed picture clue keeps its answer, and another picture publishes', async ({ page }) => {
  const { seen, saved } = await openEditor(page, takenDown(), [], { json: [{ id: 'gone', answer: 'אב' }] })
  await page.route('**/storage/v1/object/board-images/**', (route) =>
    route.fulfill({ json: { Key: 'k' }, headers: CORS })
  )
  const published = []
  await page.route('**/rest/v1/rpc/publish_board', (route) => {
    if (route.request().method() === 'POST') published.push(route.request().postDataJSON())
    return route.fulfill({ status: 204, headers: CORS })
  })
  const publish = page.getByRole('button', { name: 'פרסום', exact: true })
  const issue = page.getByRole('button', { name: /מנחה הסיר את התמונה/ })
  await expect(issue).toBeVisible()
  await expect(page.locator('.au-issues--error li')).toHaveCount(1)
  await expect(publish).toBeDisabled()

  await issue.click()
  await expect(page.locator('.au-error')).toContainText('התשובה נשמרה')
  await expect(page.getByLabel('תשובה', { exact: true })).toHaveValue('אב')

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'החלפת התמונה' }).click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(page.locator('.au-picture')).toBeVisible()
  await expect(issue).toHaveCount(0)
  await expect.poll(() => saved()?.[0].clueId).toBe('pic1')
  expect(seen.find((r) => r.method === 'POST' && r.table === 'clue_bank').body).toMatchObject([{ answer: 'אב' }])

  await publish.click()
  await publish.click()
  await expect.poll(() => published).toEqual([{ p_board_id: 'b1' }])
})

test('a clue removed while the board was open reloads it, with a notice and the error', async ({ page }) => {
  const bank = [{ ...entry, answer: 'אב', length: 2 }]
  const draft = takenDown()
  draft.placements[0].clueId = 'pic1'
  await openEditor(page, draft, bank, { json: [{ id: 'pic1', answer: 'אב' }] })
  await page.route('**/rest/v1/rpc/publish_board', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: CORS })
    // The take-down happened after the editor read the bank.
    bank.length = 0
    return route.fulfill({ status: 400, headers: CORS, json: { message: 'a clue was not found in your clue bank' } })
  })
  const publish = page.getByRole('button', { name: 'פרסום', exact: true })
  const issue = page.getByRole('button', { name: /מנחה הסיר את התמונה/ })
  await expect(publish).toBeEnabled()
  await expect(issue).toHaveCount(0)

  await publish.click()
  await publish.click()
  await expect(page.getByRole('status').filter({ hasText: 'כבר לא נמצאת במאגר' })).toBeInViewport({ ratio: 1 })
  await expect(issue).toBeVisible()
  await expect(publish).toBeDisabled()
})

test('a removed clue whose answer cannot be read asks for it again', async ({ page }) => {
  // As before migration 0038: there is no such table.
  await openEditor(page, takenDown(), [], { status: 404, json: { message: 'relation does not exist' } })
  const issue = page.getByRole('button', { name: /ההגדרה הוסרה ממאגר ההגדרות/ })
  await expect(issue).toBeVisible()
  await expect(page.locator('.au-issues--error li')).toHaveCount(1)
  await issue.click()
  await expect(page.getByLabel('תשובה', { exact: true })).toHaveValue('')
  await expect(page.locator('.au-error')).toContainText('צריך להקליד שוב את התשובה')
})

test('a definition can be a picture: uploaded, saved to the bank, moved and turned back to text', async ({ page }) => {
  const { seen, saved, cell } = await openEditor(page, draftRow([]))
  const uploads = []
  let held = Promise.resolve()
  await page.route('**/storage/v1/object/board-images/**', async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: CORS })
    uploads.push(route.request().url())
    await held
    return route.fulfill({ json: { Key: 'k' }, headers: CORS })
  })
  const choose = async (button) => {
    const chooser = page.waitForEvent('filechooser')
    await button.click()
    await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })
  }
  const image = expect.stringMatching(new RegExp(`^${TEST_USER.id}/[0-9a-f-]{36}\\.webp$`))

  // A new clue starts as text; choosing a picture turns it into a 2 x 2 one.
  await cell(0, 0).click()
  await expect(kind(page, 'טקסט')).toHaveAttribute('aria-pressed', 'true')
  await choose(kind(page, 'תמונה'))
  await expect(page.locator('.au-cell--picture-active')).toHaveCount(4)
  expect(uploads[0]).toContain(`/board-images/${TEST_USER.id}/`)
  await expect(page.getByLabel('הגדרה', { exact: true })).toHaveCount(0)
  // No description yet: the form asks for one.
  await expect(page.getByText('כדאי לתאר את התמונה')).toBeVisible()
  // Invisible characters are no description; visible text is.
  const description = page.getByLabel('תיאור התמונה (לא חובה)')
  await description.fill('\u200B\u200F')
  await expect(page.getByText('כדאי לתאר את התמונה')).toBeVisible()
  await description.fill('נוף')
  await expect(page.getByText('כדאי לתאר את התמונה')).toHaveCount(0)
  await description.fill('')
  await expect.poll(saved).toEqual([{ clueCellPos: { r: 0, c: 0 }, pictureAt: { r: 0, c: 0 }, path: [], image }])

  // Its path may start beside any of its cells; only the answer is typed.
  await cell(2, 1).click()
  await page.getByLabel('תשובה', { exact: true }).fill('א')
  await page.getByLabel('תשובה', { exact: true }).press('Enter')
  await expect.poll(() => saved()?.[0].clueId).toBe('pic1')
  // With a path and an answer the list warns too (it does not block).
  await expect(page.locator('.au-issues').filter({ hasText: 'לתמונה אין תיאור' })).toBeVisible()
  expect(seen.find((r) => r.method === 'POST' && r.table === 'clue_bank').body).toMatchObject([
    { clue: '', answer: 'א', image },
  ])

  // Publish waits for a replacement on its way.
  let release
  held = new Promise((resolve) => (release = resolve))
  await choose(page.getByRole('button', { name: 'החלפת התמונה' }))
  await expect(page.getByRole('status').filter({ hasText: 'התמונה עולה' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'פרסום' })).toBeDisabled()
  // Moving the picture meanwhile does not lose the new file.
  await page.getByRole('button', { name: 'שמאלה' }).click()
  release()
  await expect.poll(() => uploads.length).toBe(2)
  const newFile = () => uploads[1].split('/board-images/')[1]
  await expect(page.locator('.au-picture')).toHaveAttribute('src', new RegExp(newFile()))

  // Move it by button, then drag it back by another of its cells. The path moves along.
  // (It is already one column to the left, moved during the upload.)
  await expect.poll(() => saved()?.[0]).toMatchObject({ pictureAt: { r: 0, c: 1 }, path: [{ r: 2, c: 2 }] })
  await cell(1, 2).dragTo(cell(1, 1))
  await expect
    .poll(() => saved()?.[0])
    .toMatchObject({ pictureAt: { r: 0, c: 0 }, clueCellPos: { r: 1, c: 1 }, path: [{ r: 2, c: 1 }] })

  await kind(page, 'טקסט').click()
  await expect(page.locator('.au-cell--picture')).toHaveCount(0)
  await expect(page.getByLabel('הגדרה', { exact: true })).toHaveValue('')
  await expect.poll(saved).toEqual([{ clueCellPos: { r: 1, c: 1 }, path: [{ r: 2, c: 1 }] }])
})

test('a picture in the clue bank can be used again from the picker', async ({ page }) => {
  const { saved, cell } = await openEditor(page, draftRow([]), [entry])
  await cell(0, 0).click()
  await page.getByLabel('תשובה', { exact: true }).click()
  await page
    .getByRole('option')
    .filter({ has: page.locator('.au-thumb') })
    .click()
  await expect(page.locator('.au-cell--picture-active')).toHaveCount(4)
  await expect
    .poll(saved)
    .toEqual([{ clueCellPos: { r: 0, c: 0 }, pictureAt: { r: 0, c: 0 }, path: [], clueId: 'pic1' }])
})

test('a failed upload says why: no connection, an expired session or the picture limit', async ({ page }) => {
  const { cell } = await openEditor(page, draftRow([]))
  const refusal = (message) => (route) =>
    route.fulfill({ status: 400, json: { statusCode: '403', error: 'Unauthorized', message }, headers: CORS })
  let reply
  await page.route('**/storage/v1/object/board-images/**', (route) =>
    route.request().method() === 'POST' ? reply(route) : route.fulfill({ status: 204, headers: CORS })
  )
  await cell(0, 0).click()
  const fail = async (how) => {
    reply = how
    const chooser = page.waitForEvent('filechooser')
    await kind(page, 'תמונה').click()
    await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })
  }
  const status = page.locator('#au-upload-status')
  const signIn = page.getByRole('button', { name: 'התחברות עם Google' })

  await fail((route) => route.abort())
  await expect(status).toContainText('החיבור נכשל')
  await expect(status).not.toContainText('200')
  await expect(signIn).toHaveCount(0)

  await fail(refusal('jwt expired'))
  await expect(status).toContainText('להתחבר מחדש')
  await expect(signIn).toBeVisible()

  await fail(refusal('new row violates row-level security policy'))
  await expect(status).toContainText('200')
  await expect(signIn).toHaveCount(0)
})

test('a picture still uploading when the author leaves is put on the board', async ({ page }) => {
  // Each load reads what was saved last.
  let saved = () => undefined
  const draft = Object.defineProperty(draftRow([]), 'placements', { get: () => saved() ?? [], enumerable: true })
  const editor = await openEditor(page, draft)
  saved = editor.saved
  const { cell } = editor
  let reply
  let release
  await page.route('**/storage/v1/object/board-images/**', async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: CORS })
    await new Promise((resolve) => (release = resolve))
    return reply(route)
  })
  const ok = (route) => route.fulfill({ json: { Key: 'k' }, headers: CORS })
  const choose = async (button, how) => {
    reply = how
    release = undefined
    const chooser = page.waitForEvent('filechooser')
    await button.click()
    await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })
    await expect.poll(() => typeof release).toBe('function')
  }
  const back = page.getByRole('link', { name: /הלוחות שלי/ }).first()
  const uploading = page.getByRole('status').filter({ hasText: 'התמונה עולה' })

  // Left by the link; the upload ends while away, and the picture is saved without the editor.
  await cell(0, 0).click()
  await choose(kind(page, 'תמונה'), ok)
  await back.click()
  await expect(page).toHaveURL(/\/me\/boards$/)
  release()
  await expect.poll(() => saved()?.[0]?.image).toBeTruthy()
  const first = saved()[0].image

  // Left by history navigation and returned to before the upload ends: the editor waits for it.
  await page.goBack()
  await cell(0, 0).click()
  await choose(page.getByRole('button', { name: 'החלפת התמונה' }), ok)
  await page.goForward()
  await expect(page).toHaveURL(/\/me\/boards$/)
  await page.goBack()
  await expect(uploading).toBeVisible()
  release()
  await expect.poll(() => saved()?.[0]?.image).not.toBe(first)
  await expect(page.locator('.au-picture')).toHaveCount(0)
  await expect(page.locator('.au-cell--picture')).toHaveCount(4)

  // A failure after leaving is shown on the way back.
  await cell(0, 0).click()
  await choose(page.getByRole('button', { name: 'החלפת התמונה' }), (route) => route.abort())
  await back.click()
  await expect(page).toHaveURL(/\/me\/boards$/)
  release()
  await page.goBack()
  await expect(page.locator('#au-upload-status')).toContainText('החיבור נכשל')

  // A hung upload need not keep the board shut; meanwhile signing out asks first.
  const last = saved()[0].image
  await cell(0, 0).click()
  await choose(page.getByRole('button', { name: 'החלפת התמונה' }), ok)
  await back.click()
  await page.getByRole('button', { name: 'התנתקות', exact: true }).click()
  await page.getByRole('button', { name: 'ביטול' }).click()
  await page.goBack()
  await page.getByRole('button', { name: /פתיחה בלי לחכות/ }).click()
  await expect(cell(0, 0)).toBeVisible()
  release()
  await expect(page.locator('.au-picture')).toHaveCount(0)
  expect(saved()[0].image).toBe(last)
})

test.describe('the upload status on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  // Each upload waits for `release`.
  async function openWithHeldUploads(page, placements) {
    // No smooth scrolling: the one back to the cell after "Done" would still run when the upload is released.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const editor = await openEditor(page, draftRow(placements))
    const uploads = { release: undefined }
    await page.route('**/storage/v1/object/board-images/**', async (route) => {
      if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: CORS })
      await new Promise((resolve) => (uploads.release = resolve))
      return route.abort()
    })
    // Chooses a file with the button at the bottom edge of the screen, so nothing under it is in view.
    const choose = async (button) => {
      uploads.release = undefined
      await button.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
      const chooser = page.waitForEvent('filechooser')
      await button.click()
      await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })
      await expect.poll(() => typeof uploads.release).toBe('function')
    }
    return { ...editor, uploads, choose }
  }
  const status = (page) => page.locator('#au-upload-status')

  // There is room for a picture only without the other clue. `other` is another clue's cell, or a new one.
  const [picture, text] = board.placements
  // Without a path, so that a picture fits around its cell.
  const unplaced = { ...text, path: [] }
  for (const [name, placements, at, other, button] of [
    ['the Picture toggle', [unplaced], [2, 0], [0, 0], (page) => kind(page, 'תמונה')],
    ['Replace picture', [picture, text], [0, 0], [2, 0], (page) => page.getByRole('button', { name: 'החלפת התמונה' })],
  ]) {
    test(`is in view from ${name}, and a failure leaves with its clue`, async ({ page }) => {
      const { cell, uploads, choose } = await openWithHeldUploads(page, placements)
      await cell(...at).click()
      await choose(button(page))
      await expect(status(page)).toContainText('התמונה עולה')
      await expect(status(page)).toBeInViewport({ ratio: 1 })
      uploads.release()
      await expect(status(page)).toContainText('החיבור נכשל')
      await expect(status(page)).toBeInViewport({ ratio: 1 })

      await cell(...other).click()
      await expect(status(page)).toBeEmpty()
    })
  }

  test('a failure still shows when the form was closed during the upload', async ({ page }) => {
    const { cell, uploads, choose } = await openWithHeldUploads(page, [unplaced])
    await cell(2, 0).click()
    await choose(kind(page, 'תמונה'))
    await page.getByRole('button', { name: 'סיום', exact: true }).click()
    await expect(page.locator('.au-fieldset')).toHaveCount(0)
    uploads.release()
    await expect(status(page)).toContainText('החיבור נכשל')
    await expect(status(page)).toBeInViewport({ ratio: 1 })
  })
})
