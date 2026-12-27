import { test, expect } from '@playwright/test'
import { CORS, fakeSignIn, gate, stubSupabase, TEST_USER } from './helpers/auth.js'
import { setLang } from './helpers/a11y.js'

const open = { role: 'open' }
const path = [
  { r: 0, c: 1 },
  { r: 0, c: 2 },
  { r: 0, c: 3 },
]
const boardRow = (placements, over) => ({
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'לוח',
  status: 'draft',
  listed: false,
  rows: 1,
  cols: 4,
  cells: [[open, open, open, open]],
  placements,
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})
const bankRow = (over) => ({
  id: 'c1',
  clue: 'מילת ברכה',
  answer: 'שלום',
  length: 4,
  archived_at: null,
  created_at: '2026-01-02T00:00:00Z',
  ...over,
})
const sunClue = bankRow({ id: 'c9', clue: 'כוכב יום', answer: 'שמש', length: 3 })
const isLookup = (req) => new URL(req.url()).searchParams.has('answer')
const requests = (seen, table, method) => seen.filter((r) => r.table === table && r.method === method)
const lastBoardPatch = (seen) => seen.filter((r) => r.method === 'PATCH' && !r.table).at(-1)

// The editor loads one board (single-object GET) and PATCHes it on autosave.
const draftStubs = (placements, { bank = [], created = [sunClue] } = {}) => {
  let version = 0
  return {
    list: () => ({ body: boardRow(placements) }),
    patch: () => ({ body: [{ updated_at: `2026-01-01T00:00:0${++version}Z` }] }),
    clues: {
      GET: (req) => ({
        body: isLookup(req) ? bank.filter((c) => decodeURIComponent(req.url()).includes(c.answer)) : bank,
      }),
      POST: () => ({ status: 201, body: created }),
    },
  }
}

const pending = [{ clueCellPos: { r: 0, c: 0 }, path }]

async function typePair(page, clue, answer) {
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await page.getByPlaceholder('clue', { exact: true }).fill(clue)
  await page.getByPlaceholder('answer', { exact: true }).fill(answer)
  await page.getByPlaceholder('answer', { exact: true }).blur()
}

test.beforeEach(({ page }) => setLang(page, 'en'))

test('commit creates a bank row, links the placement and autosaves clueId', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, draftStubs(pending))
  await page.goto('/author/b1')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await typePair(page, 'כוכב יום', 'שמש')
  await expect(page.getByText('from bank')).toBeVisible()
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(1)
  expect(requests(seen, 'clue_bank', 'POST')[0].body).toEqual([{ clue: 'כוכב יום', answer: 'שמש' }])
  await expect
    .poll(() => lastBoardPatch(seen)?.body.placements[0])
    .toEqual({ clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' })
})

test('commit reuses an existing bank row: lookup finds it, nothing is inserted', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, draftStubs(pending, { bank: [sunClue] }))
  await page.goto('/author/b1')
  await typePair(page, 'כוכב יום', 'שמש')
  await expect(page.getByText('from bank')).toBeVisible()
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(0)
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c9')
})

test('editing a linked clue unlinks it; the old entry is not patched', async ({ page }) => {
  await fakeSignIn(page)
  const linked = [{ clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' }]
  const reworded = bankRow({ id: 'c10', clue: 'כוכב החמה', answer: 'שמש', length: 3 })
  const seen = await stubSupabase(page, draftStubs(linked, { bank: [sunClue], created: [reworded] }))
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1: כוכב יום/ }).click()
  await expect(page.getByText('from bank')).toBeVisible()
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכב החמה')
  await expect(page.getByText('will be saved when you leave the clue')).toBeVisible()
  await page.getByPlaceholder('clue', { exact: true }).blur()
  await expect(page.getByText('from bank')).toBeVisible()
  expect(requests(seen, 'clue_bank', 'PATCH')).toHaveLength(0)
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c10')
})

test('picker offers only unarchived entries of the path length and links the choice', async ({ page }) => {
  await fakeSignIn(page)
  const bank = [
    sunClue,
    bankRow({ id: 'c8', clue: 'אותו אורך אבל בארכיון', answer: 'ירח', length: 3, archived_at: '2026-01-03T00:00:00Z' }),
    bankRow(), // 4 letters
  ]
  await stubSupabase(page, draftStubs(pending, { bank }))
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await expect(page.getByRole('option', { name: /כוכב יום\s*שמש/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /ירח/ })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /מילת ברכה/ })).toHaveCount(0)
  await page.getByRole('option', { name: /כוכב יום\s*שמש/ }).click()
  await expect(page.getByText('from bank')).toBeVisible()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
  await expect(page.getByPlaceholder('answer', { exact: true })).toHaveValue('שמש')
})

test('an uncommitted placement blocks publish; committing enables it', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, draftStubs(pending))
  await page.goto('/author/b1')
  const publish = page.getByRole('button', { name: 'Publish' })
  await expect(page.getByText(/not saved to your clue bank/)).toBeVisible()
  await expect(publish).toBeDisabled()
  await typePair(page, 'כוכב יום', 'שמש')
  await expect(page.getByText(/not saved to your clue bank/)).toHaveCount(0)
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect(publish).toBeEnabled()
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 393, height: 659 },
]) {
  test.describe(`the clue being edited at ${viewport.width}px`, () => {
    test.use({ viewport })
    const bankError = (page) => page.getByText(/not saved to your clue bank/)
    const publish = (page) => page.getByRole('button', { name: 'Publish' })
    const onLeave = (page) => page.getByText('The clue is saved when you leave it')
    // On a phone, selecting an empty slot opens the picker's sheet over the fields.
    const openEmpty = async (page) => {
      await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
      if (viewport.width <= 640) await page.getByRole('button', { name: 'Close' }).click()
    }
    const typeClue = async (page) => {
      await openEmpty(page)
      await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
      await page.getByPlaceholder('answer', { exact: true }).fill('שמש')
    }

    test('is no error while typed, and Publish waits for it', async ({ page }) => {
      await fakeSignIn(page)
      await stubSupabase(page, draftStubs(pending))
      await page.goto('/author/b1')
      await expect(bankError(page)).toBeVisible()
      await typeClue(page)
      await expect(page.getByText('will be saved when you leave the clue')).toBeVisible()
      await expect(bankError(page)).toHaveCount(0)
      await expect(onLeave(page)).toBeVisible()
      await expect(publish(page)).toBeDisabled()
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(publish(page)).toBeEnabled()
      await expect(onLeave(page)).toHaveCount(0)
    })

    test('is listed again after its save failed', async ({ page }) => {
      await fakeSignIn(page)
      const stubs = draftStubs(pending)
      const POST = () => ({ status: 500, body: { message: 'boom' } })
      await stubSupabase(page, { ...stubs, clues: { ...stubs.clues, POST } })
      await page.goto('/author/b1')
      await typeClue(page)
      await page.getByPlaceholder('answer', { exact: true }).blur()
      await expect(page.getByText('not saved to bank')).toBeVisible()
      await expect(bankError(page)).toBeVisible()
      await expect(publish(page)).toBeDisabled()
    })

    test('that was saved leaves Publish enabled, until it is edited under the confirmation', async ({ page }) => {
      await fakeSignIn(page)
      const linked = [{ clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' }]
      await stubSupabase(page, draftStubs(linked, { bank: [sunClue] }))
      await page.goto('/author/b1')
      await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
      await expect(publish(page)).toBeEnabled()
      await publish(page).click()
      await expect(publish(page)).toBeEnabled()
      await page.getByPlaceholder('clue', { exact: true }).fill('כוכב החמה')
      await expect(publish(page)).toBeDisabled()
      await expect(onLeave(page)).toBeVisible()
    })
  })
}

test('uncommitted text is not sent to the server but is restored from the local copy after a reload', async ({
  page,
}) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, draftStubs(pending))
  await page.goto('/author/b1')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
  await page.reload() // before the 1.5s autosave, so the local copy is still marked dirty
  await expect(page.getByText('Restore them')).toBeVisible()
  await page.getByRole('button', { name: 'Restore them' }).click()
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0]).toEqual({ clueCellPos: { r: 0, c: 0 }, path })
})

test('a clueId missing from the bank loads blank with the usual errors, no crash', async ({ page }) => {
  await fakeSignIn(page)
  const gone = { clueCellPos: { r: 0, c: 0 }, path, clueId: 'gone' }
  const seen = await stubSupabase(page, draftStubs([gone]))
  await page.goto('/author/b1')
  await expect(page.getByText(/clue text is missing/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled()
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await expect(page.getByText('from bank')).toHaveCount(0)
  // An unrelated edit saves the whole array: the link must survive it.
  await page.getByLabel('title', { exact: true }).fill('חדש')
  await expect.poll(() => lastBoardPatch(seen)?.body.placements).toEqual([gone])
})

test('a bank larger than the API row cap is read in full', async ({ page }) => {
  await fakeSignIn(page)
  const bank = [bankRow(), sunClue]
  await stubSupabase(page, draftStubs([{ clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' }]))
  // The server returns one row per request, whatever range is asked for.
  await page.route('**/rest/v1/clue_bank*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const from = Number(new URL(route.request().url()).searchParams.get('offset') ?? 0)
    return route.fulfill({
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(bank.slice(from, from + 1)),
    })
  })
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
})

test('a repeated clueId is a muted warning and Publish stays available', async ({ page }) => {
  await fakeSignIn(page)
  // Two clues in one cell, both reading the same 3-cell path with the same answer, so only the warning remains.
  const twice = [
    { clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' },
    { clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' },
  ]
  await stubSupabase(page, draftStubs(twice, { bank: [sunClue] }))
  await page.goto('/author/b1')
  await expect(page.getByText(/same clue is used more than once/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Publish' })).toBeEnabled()
})

test("fork writes the source clues into the forker's bank and inserts clueIds", async ({ page }) => {
  await fakeSignIn(page)
  const source = boardRow(
    [{ id: 'p1', clueCellPos: { r: 0, c: 0 }, path, snapshot: { clue: 'כוכב יום', answer: 'שמש', length: 3 } }],
    { status: 'published', listed: true }
  )
  const seen = await stubSupabase(page, {
    list: (req) => (req.headers().accept?.includes('vnd.pgrst.object') ? { body: source } : { body: [source] }),
    insert: () => ({ status: 201, body: { id: 'forked' } }),
    clues: { GET: () => ({ body: [] }), POST: () => ({ status: 201, body: [sunClue] }) },
  })
  await page.goto('/me/boards')
  await page.getByRole('button', { name: 'Edit a copy' }).click()
  await expect(page).toHaveURL(/\/author\/forked$/)
  expect(requests(seen, 'clue_bank', 'POST')[0].body).toEqual([{ clue: 'כוכב יום', answer: 'שמש' }])
  const insert = seen.find((r) => r.method === 'POST' && !r.table)
  expect(insert.body.placements).toEqual([{ clueCellPos: { r: 0, c: 0 }, path, clueId: 'c9' }])
  expect(Object.keys(insert.body).sort()).toEqual(['cells', 'cols', 'description', 'placements', 'rows', 'title'])
})

test('an answer with a space is saved with it; the board shows only the letters', async ({ page }) => {
  await fakeSignIn(page)
  const spaced = bankRow({ id: 'c11', clue: 'צמד מילים', answer: 'אב ג', length: 3 })
  const seen = await stubSupabase(page, draftStubs(pending, { created: [spaced] }))
  await page.goto('/author/b1')
  await typePair(page, 'צמד מילים', ' אב   ג ')
  await expect(page.getByText('from bank')).toBeVisible()
  expect(requests(seen, 'clue_bank', 'POST')[0].body).toEqual([{ clue: 'צמד מילים', answer: 'אב ג' }])
  await expect(page.getByPlaceholder('answer', { exact: true })).toHaveValue('אב ג')
  await expect(page.getByText('3 letters / 3 path cells')).toBeVisible()
  await expect(page.getByRole('gridcell').nth(3)).toContainText('ג')
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c11')
})

test('without a path every length is offered, and an empty search or bank offers a way on', async ({ page }) => {
  await fakeSignIn(page)
  const noPath = [{ clueCellPos: { r: 0, c: 0 }, path: [] }]
  await stubSupabase(page, draftStubs(noPath, { bank: [sunClue, bankRow()] }))
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await expect(page.getByText('2 clues')).toBeVisible()
  await page.getByRole('combobox', { name: 'Search my clues' }).fill('zzz')
  await expect(page.getByText('No clues match.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.getByText('2 clues')).toBeVisible()
})

test('an empty bank offers writing a new clue, which focuses the clue field', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, draftStubs(pending))
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await page.getByRole('button', { name: 'Write a new clue' }).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toBeFocused()
})

// A half-typed clue next to a half-typed answer is a valid pair, so a stray blur or Enter would save it.
async function typeQuery(page) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, draftStubs(pending, { bank: [sunClue] }))
  await page.goto('/author/b1')
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await page.getByPlaceholder('answer', { exact: true }).fill('שמ')
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכ')
  return seen
}

async function expectPicked(page, seen) {
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
  await expect(page.getByPlaceholder('answer', { exact: true })).toHaveValue('שמש')
  await expect(page.getByPlaceholder('clue', { exact: true })).toBeFocused()
  await expect(page.getByText('from bank')).toBeVisible()
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c9')
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(0)
}

test('pick by typing with the keyboard links the entry without saving the typed text', async ({ page }) => {
  const seen = await typeQuery(page)
  const input = page.getByPlaceholder('clue', { exact: true })
  const option = page.getByRole('option', { name: /כוכב יום/ })
  await expect(option).toHaveAttribute('aria-selected', 'false')
  await input.press('ArrowDown')
  await expect(option).toHaveAttribute('aria-selected', 'true')
  await expect(input).toHaveAttribute('aria-activedescendant', await option.getAttribute('id'))
  await input.press('Enter')
  await expectPicked(page, seen)
})

test('pick by click keeps focus in the input and saves nothing typed', async ({ page }) => {
  const seen = await typeQuery(page)
  await page.getByRole('option', { name: /כוכב יום/ }).click()
  await expectPicked(page, seen)
})

test('Escape closes the list without erasing the text; typing reopens it', async ({ page }) => {
  await typeQuery(page)
  const input = page.getByPlaceholder('clue', { exact: true })
  await input.press('Escape')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(input).toHaveValue('כוכ')
  await input.fill('כוכב')
  await expect(page.getByRole('option')).toHaveCount(1)
})

// A 3-cell answer along row 0 whose middle cell is also on a second answer, "אב", coming up from row 1.
const crossing = [
  { clueCellPos: { r: 0, c: 0 }, path },
  {
    clueCellPos: { r: 1, c: 1 },
    path: [
      { r: 1, c: 2 },
      { r: 0, c: 2 },
    ],
    clueId: 'x1',
  },
]
const crossingBank = [
  bankRow({ id: 'x1', clue: 'חוצה', answer: 'אב', length: 2 }),
  bankRow({ id: 'f1', clue: 'מתאימה', answer: 'גבד', length: 3 }),
  bankRow({ id: 'f2', clue: 'מתנגשת', answer: 'שמש', length: 3 }),
]

// `mine` answers the owner's board list, which ranks by recent use; the other boards GET loads this board.
async function openCrossing(page, { bank = crossingBank, mine = { body: [] } } = {}) {
  await fakeSignIn(page)
  const row = boardRow(crossing, { rows: 2, cells: [Array(4).fill(open), Array(4).fill(open)] })
  const list = (req) =>
    new URL(req.url()).searchParams.get('owner_id') === `eq.${TEST_USER.id}` ? mine : { body: row }
  const stubs = draftStubs(crossing, { bank })
  // A save returns the row it inserted.
  stubs.clues.POST = (req) => ({ status: 201, body: req.postDataJSON().map((pair) => bankRow({ id: 'new', ...pair })) })
  const seen = await stubSupabase(page, { ...stubs, list })
  await page.goto('/author/b1')
  await page
    .getByRole('button', { name: /^Clue 1 of 1/ })
    .first()
    .click()
  return seen
}

test('answers that clash with a crossing letter are hidden until asked for', async ({ page }) => {
  await openCrossing(page)
  const clashing = page.getByRole('option', { name: /מתנגשת/ })
  await expect(page.getByRole('option', { name: /מתאימה/ })).toBeVisible()
  await expect(clashing).toHaveCount(0)
  await expect(page.getByText("1 clue doesn't fit the crossings")).toBeVisible()
  await page.getByRole('button', { name: 'Show them' }).click()
  await expect(clashing).toContainText("doesn't fit")
  await expect(page.getByRole('option').last()).toContainText('מתנגשת')
  // The second letter of each answer sits on the crossing.
  await expect(page.getByRole('option', { name: /מתאימה/ }).locator('mark')).toHaveText('ב')
  await expect(clashing.locator('mark.au-cross--clash')).toHaveText('מ')
})

// Two fitting answers; the older one is the one another board uses.
const rankedBank = [
  bankRow({ id: 'n1', clue: 'חדשה', answer: 'גבד', length: 3, created_at: '2026-03-01T00:00:00Z' }),
  bankRow({ id: 'o1', clue: 'ישנה', answer: 'הבו', length: 3, created_at: '2026-01-01T00:00:00Z' }),
]

test('a clue used on another board is listed before a newer one', async ({ page }) => {
  const other = { id: 'b2', updated_at: '2026-02-01T00:00:00Z', placements: [{ clueId: 'o1' }] }
  await openCrossing(page, { bank: rankedBank, mine: { body: [other] } })
  await expect(page.getByRole('option').first()).toContainText('ישנה')
})

test('without the board list the picker still works, newest first', async ({ page }) => {
  await openCrossing(page, { bank: rankedBank, mine: { status: 500, body: { message: 'boom' } } })
  await expect(page.getByRole('option')).toHaveCount(2)
  await expect(page.getByRole('option').first()).toContainText('חדשה')
})

test('an entry used elsewhere on the board is badged', async ({ page }) => {
  await openCrossing(page)
  await expect(page.getByRole('option', { name: /מתאימה/ })).not.toContainText('used')
  await page.getByRole('button', { name: 'Clear path' }).click() // no path: every length is offered
  await expect(page.getByRole('option', { name: /חוצה/ })).toContainText('used')
})

test('showing the clashing answers does not save half-typed text to the bank', async ({ page }) => {
  await openCrossing(page)
  const answer = page.getByPlaceholder('answer', { exact: true })
  await page.getByPlaceholder('clue', { exact: true }).fill('חצי')
  await answer.fill('שמ')
  await page.getByRole('button', { name: 'Show them' }).click()
  await expect(page.getByRole('option', { name: /מתנגשת/ })).toBeVisible()
  await expect(answer).toBeFocused()
  await expect(page.getByText(/will be saved once the clue is complete/)).toBeVisible()
})

test('a search that matches only clashing answers can be cleared', async ({ page }) => {
  await openCrossing(page)
  await page.getByRole('combobox', { name: 'Search my clues' }).fill('שמש')
  await expect(page.getByText('No result fits the crossing letters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.getByRole('option', { name: /מתאימה/ })).toBeVisible()
})

test('moving around the fields and picker saves only once focus leaves them', async ({ page }) => {
  // A clashing entry that the typed answer finds, so that there is something to show.
  const bank = [...crossingBank, bankRow({ id: 'f3', clue: 'גבד הפוך', answer: 'דגש', length: 3 })]
  const seen = await openCrossing(page, { bank })
  const clue = page.getByPlaceholder('clue', { exact: true })
  const answer = page.getByPlaceholder('answer', { exact: true })
  const search = page.getByRole('combobox', { name: 'Search my clues' })
  await clue.fill('חצי')
  await answer.fill('גבד')
  await clue.focus()
  await answer.focus()
  await page.getByRole('button', { name: 'Show them' }).focus()
  await search.fill('אין כזה')
  await page.getByRole('button', { name: 'Clear search' }).press('Enter')
  await expect(search).toBeFocused()
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(0)
  await page.getByRole('button', { name: 'Done', exact: true }).focus()
  await expect.poll(() => requests(seen, 'clue_bank', 'POST').length).toBe(1)
})

test('pressing text in the picker, or the layout switching, does not lose or save too early', async ({ page }) => {
  const seen = await openCrossing(page)
  const search = page.getByRole('combobox', { name: 'Search my clues' })
  await page.getByPlaceholder('clue', { exact: true }).fill('חצי')
  await page.getByPlaceholder('answer', { exact: true }).fill('גבד')
  await search.click()
  await page.getByText('Pick from my clues').click()
  await expect(search).toBeFocused()
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(0)
  await page.setViewportSize({ width: 375, height: 740 }) // the list moves into the sheet, taking focus with it
  await expect.poll(() => requests(seen, 'clue_bank', 'POST').length).toBe(1)
})

const slotClue = (page) => page.locator('[data-cell="0-0"]').getByRole('button')

test('an empty slot shows how many clues fit, following its crossings', async ({ page }) => {
  await openCrossing(page)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(slotClue(page)).toContainText('1 option')
  await page.getByRole('button', { name: /^Clue 1 of 1: חוצה/ }).click()
  await page.getByPlaceholder('answer', { exact: true }).fill('א') // the crossing cell is now blank
  await expect(slotClue(page)).toContainText('2 options')
  await slotClue(page).click()
  await expect(page.getByRole('option')).toHaveCount(2)
})

const toast = (page) => page.getByRole('status').filter({ hasText: 'Clue replaced.' })
const pickSun = (page) => page.getByRole('option', { name: /כוכב יום/ }).click()

test('Undo after a pick restores the typed text and unlinks, saving nothing to the bank', async ({ page }) => {
  const seen = await typeQuery(page)
  await pickSun(page)
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c9')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכ')
  await expect(page.getByPlaceholder('answer', { exact: true })).toHaveValue('שמ')
  await expect(page.getByPlaceholder('clue', { exact: true })).toBeFocused()
  await expect(page.getByText(/will be saved once the clue is complete/)).toBeVisible()
  await expect(toast(page)).toHaveCount(0)
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0]).toEqual({ clueCellPos: { r: 0, c: 0 }, path })
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(0)
})

test('the undo toast goes on typing or Dismiss, and an empty slot gets none', async ({ page }) => {
  await typeQuery(page)
  await pickSun(page)
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכ')
  await expect(toast(page)).toHaveCount(0)
  await pickSun(page)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(toast(page)).toHaveCount(0)
  await expect(page.locator('[data-cell="0-0"]')).toBeFocused()
  await page.getByPlaceholder('clue', { exact: true }).fill('')
  await page.getByPlaceholder('answer', { exact: true }).fill('')
  await pickSun(page)
  await expect(page.getByText('from bank')).toBeVisible()
  await expect(toast(page)).toHaveCount(0)
})

const COUNT_LEGEND = 'A number in a clue cell is how many saved clues fit its path.'
const boardOfWidth = (cols) => boardRow(pending, { cols, cells: [Array(cols).fill(open)] })

// `roomy`: a width in columns whose cells have room for the words.
for (const [name, viewport, roomy] of [
  ['phone', { width: 393, height: 659 }, 5],
  ['desktop', { width: 1280, height: 720 }, 10],
]) {
  test(`small cells show the number alone and a line says what it counts, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await fakeSignIn(page)
    await stubSupabase(page, { ...draftStubs(pending), list: () => ({ body: boardOfWidth(12) }) })
    await page.goto('/author/b1')
    await expect(slotClue(page).locator('[aria-hidden="true"]').first()).toHaveText('0')
    await expect(slotClue(page)).toHaveAccessibleName(/0 options/)
    await expect(page.getByText(COUNT_LEGEND)).toBeVisible()
  })

  test(`cells with room for the words get no count legend, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await fakeSignIn(page)
    await stubSupabase(page, { ...draftStubs(pending), list: () => ({ body: boardOfWidth(roomy) }) })
    await page.goto('/author/b1')
    await expect(slotClue(page)).toContainText('0 options')
    await expect(page.getByText(COUNT_LEGEND)).toHaveCount(0)
  })
}

const atLimit = () => ({ status: 400, body: { code: '54000', message: 'clue limit reached (10000)' } })
const LIMIT_MESSAGE = "You have reached the limit of 10,000 clues in your bank. New clues can't be added."

test('a commit at the clue limit shows a translated message', async ({ page }) => {
  await fakeSignIn(page)
  const stubs = draftStubs(pending)
  await stubSupabase(page, { ...stubs, clues: { ...stubs.clues, POST: atLimit } })
  await page.goto('/author/b1')
  await typePair(page, 'כוכב יום', 'שמש')
  await expect(page.getByRole('alert')).toHaveText(LIMIT_MESSAGE)
})

test('a copy at the clue limit reports it, not the board limit', async ({ page }) => {
  await fakeSignIn(page)
  const source = boardRow(
    [{ id: 'p1', clueCellPos: { r: 0, c: 0 }, path, snapshot: { clue: 'כוכב יום', answer: 'שמש', length: 3 } }],
    { status: 'published', listed: true }
  )
  const seen = await stubSupabase(page, {
    list: (req) => (req.headers().accept?.includes('vnd.pgrst.object') ? { body: source } : { body: [source] }),
    clues: { GET: () => ({ body: [] }), POST: atLimit },
  })
  await page.goto('/me/boards')
  await page.getByRole('button', { name: 'Edit a copy' }).click()
  await expect(page.getByRole('alert')).toHaveText(LIMIT_MESSAGE)
  expect(seen.filter((r) => r.method === 'POST' && !r.table)).toHaveLength(0)
})

test('a bank save error shows under its own clue, not the next one selected', async ({ page }) => {
  await fakeSignIn(page)
  const two = [
    { clueCellPos: { r: 0, c: 0 }, path },
    { clueCellPos: { r: 1, c: 0 }, path: path.map((p) => ({ ...p, r: 1 })) },
  ]
  const stubs = draftStubs(two)
  await stubSupabase(page, {
    ...stubs,
    list: () => ({
      body: boardRow(two, {
        rows: 2,
        cells: [
          [open, open, open, open],
          [open, open, open, open],
        ],
      }),
    }),
    clues: { ...stubs.clues, POST: atLimit },
  })
  await page.goto('/author/b1')
  // "Clue n of m" counts the clues in one cell, so each of these reads "Clue 1 of 1": pick by position.
  const clueCells = page.getByRole('button', { name: /^Clue 1 of 1/ })
  await clueCells.nth(0).click()
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
  await page.getByPlaceholder('answer', { exact: true }).fill('שמש')
  await clueCells.nth(1).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await clueCells.nth(0).click()
  await expect(page.getByRole('alert')).toHaveText(LIMIT_MESSAGE)
  // Only now is the error known to have arrived.
  await clueCells.nth(1).click()
  await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

for (const [outcome, reply, shown] of [
  ['link', () => ({ status: 201, body: [sunClue] }), (page) => page.getByText('from bank')],
  ['error', atLimit, (page) => page.getByRole('alert').filter({ hasText: LIMIT_MESSAGE })],
]) {
  test(`deleting an earlier clue during a bank save keeps its ${outcome} with the clue`, async ({ page }) => {
    await fakeSignIn(page)
    const two = [
      { clueCellPos: { r: 0, c: 0 }, path },
      { clueCellPos: { r: 1, c: 0 }, path: path.map((p) => ({ ...p, r: 1 })) },
    ]
    const post = gate(reply)
    const stubs = draftStubs(two)
    await stubSupabase(page, {
      ...stubs,
      list: () => ({
        body: boardRow(two, {
          rows: 2,
          cells: [
            [open, open, open, open],
            [open, open, open, open],
          ],
        }),
      }),
      clues: { ...stubs.clues, POST: post.handler },
    })
    await page.goto('/author/b1')
    const clueCells = page.getByRole('button', { name: /^Clue 1 of 1/ })
    await clueCells.nth(1).click()
    await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
    await page.getByPlaceholder('answer', { exact: true }).fill('שמש')
    await clueCells.nth(0).click()
    await post.asked
    await page.getByRole('button', { name: 'Delete clue' }).click()
    await clueCells.nth(0).click()
    await expect(page.getByText('Saving to bank…')).toBeVisible()
    post.release()
    await expect(shown(page)).toBeVisible()
  })
}

// On a phone, selecting an empty slot opens the picker's sheet over the fields.
async function openSlotFields(page) {
  await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
}

test('a restored clue that was never saved is committed without focusing a field', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 })
  await fakeSignIn(page)
  const seen = await stubSupabase(page, draftStubs(pending))
  await page.goto('/author/b1')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await openSlotFields(page)
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
  await page.getByPlaceholder('answer', { exact: true }).fill('שמש')
  await page.reload() // focus never left the fields
  await page.getByRole('button', { name: 'Restore them' }).click()
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c9')
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(1)
})

test('"Done" retries a save that failed, with no field focused', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 })
  await fakeSignIn(page)
  let down = true
  const stubs = draftStubs(pending)
  const POST = (req) => (down ? atLimit() : stubs.clues.POST(req))
  const seen = await stubSupabase(page, { ...stubs, clues: { ...stubs.clues, POST } })
  await page.goto('/author/b1')
  await openSlotFields(page)
  await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
  await page.getByPlaceholder('answer', { exact: true }).fill('שמש')
  await page.getByPlaceholder('answer', { exact: true }).blur()
  await expect(page.getByRole('alert')).toHaveText(LIMIT_MESSAGE)
  down = false
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('c9')
  expect(requests(seen, 'clue_bank', 'POST')).toHaveLength(2)
})

test('clues that fail together after a restore each keep their own reason', async ({ page }) => {
  await fakeSignIn(page)
  const rows = [0, 1].map((r) => ({ clueCellPos: { r, c: 0 }, path: path.map((p) => ({ ...p, r })) }))
  const stubs = draftStubs(rows)
  const board = boardRow(rows, { rows: 2, cells: [Array(4).fill(open), Array(4).fill(open)] })
  const copy = {
    ...board,
    placements: rows.map((p, i) => ({ ...p, snapshot: { clue: `רמז ${i}`, answer: 'שמש' } })),
  }
  await page.addInitScript(
    (value) => localStorage.setItem('author:draft:b1', value),
    JSON.stringify({ draft: copy, dirty: true, base: board.updated_at })
  )
  const seen = await stubSupabase(page, {
    ...stubs,
    list: () => ({ body: board }),
    clues: { ...stubs.clues, POST: atLimit },
  })
  await page.goto('/author/b1')
  await page.getByRole('button', { name: 'Restore them' }).click()
  await expect.poll(() => requests(seen, 'clue_bank', 'POST').length).toBe(2)
  const clueCells = page.getByRole('button', { name: /^Clue 1 of 1/ })
  for (const i of [0, 1]) {
    await clueCells.nth(i).click()
    await expect(page.getByRole('alert')).toHaveText(LIMIT_MESSAGE)
  }
})

// The box around the offer's Undo button (ui: UndoToast.jsx) and `control` do not share any of the screen.
async function expectClearOfToast(page, control) {
  const undo = toast(page).getByRole('button', { name: 'Undo' })
  for (const button of [undo, toast(page).getByRole('button', { name: 'Dismiss' })])
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await expect
    .poll(async () => {
      const [box, over] = [await control.boundingBox(), await undo.locator('..').boundingBox()]
      return box.y + box.height <= over.y
    })
    .toBe(true)
}

const toScreenBottom = (control) =>
  control.evaluate((el) =>
    globalThis.scrollBy({ top: el.getBoundingClientRect().bottom - globalThis.innerHeight, behavior: 'instant' })
  )

for (const viewport of [
  { width: 412, height: 839 },
  { width: 360, height: 740 },
]) {
  test(`the undo offer does not cover the focused control at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await fakeSignIn(page)
    await stubSupabase(page, draftStubs(pending, { bank: [sunClue] }))
    await page.goto('/author/b1')
    await slotClue(page).click() // an empty slot opens the sheet
    await page.keyboard.press('Escape')
    await page.getByPlaceholder('answer', { exact: true }).fill('שמ')
    await page.getByPlaceholder('clue', { exact: true }).fill('כוכ')

    const opener = page.getByRole('button', { name: 'Pick from my clues' })
    await toScreenBottom(opener)
    await opener.click()
    await pickSun(page)
    await expect(opener).toBeFocused()
    await expectClearOfToast(page, opener)

    // And a control focused while the offer is up.
    const done = page.getByRole('button', { name: 'Done', exact: true })
    await toScreenBottom(done)
    await done.focus()
    await expectClearOfToast(page, done)
  })
}

// A bank whose saves insert rows n1, n2 and on.
async function openBank(page, placements, { bank = [], post, over } = {}) {
  await fakeSignIn(page)
  const stubs = draftStubs(placements, { bank })
  let made = 0
  const insert = (req) => ({
    status: 201,
    body: req.postDataJSON().map((pair) => bankRow({ id: `n${++made}`, ...pair })),
  })
  stubs.clues.POST = post ? post(insert) : insert
  stubs.clues.PATCH = () => ({ body: [] })
  const seen = await stubSupabase(page, {
    ...stubs,
    ...(over && { list: () => ({ body: boardRow(placements, over) }) }),
  })
  await page.goto('/author/b1')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  return seen
}

const posted = (seen) => requests(seen, 'clue_bank', 'POST').map((r) => r.body[0].clue)
// [id, archived] of every archive and restore.
const archives = (seen) =>
  requests(seen, 'clue_bank', 'PATCH').map((r) => [
    new URL(r.url).searchParams.get('id').replace('eq.', ''),
    r.body.archived_at != null,
  ])

for (const [width, height] of [
  [1440, 900],
  [393, 659],
]) {
  test.describe(`only a clue that fits reaches the bank (${width}x${height})`, () => {
    test.use({ viewport: { width, height } })
    const phone = width <= 640
    const clue = (page) => page.getByPlaceholder('clue', { exact: true })
    const answer = (page) => page.getByPlaceholder('answer', { exact: true })
    // On a phone, selecting an empty slot opens the picker's sheet over the fields.
    const openClue = (page, slot = true) =>
      phone && slot ? openSlotFields(page) : page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
    const type = async (page, text, word) => {
      await clue(page).fill(text)
      await answer(page).fill(word)
      await answer(page).blur()
    }

    test('a misfit posts nothing', async ({ page }) => {
      const seen = await openBank(page, pending)
      await openClue(page)
      await type(page, 'כוכב יום', 'שמ')
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(page.getByText(/saved once its answer fits/)).toBeVisible()
      expect(posted(seen)).toEqual([])
    })

    test('an answer typed before its path is saved once, when the clue is left', async ({ page }) => {
      const two = [
        { clueCellPos: { r: 0, c: 0 }, path: [] },
        { clueCellPos: { r: 1, c: 0 }, path: [] },
      ]
      const seen = await openBank(page, two, { over: { rows: 2, cells: [Array(4).fill(open), Array(4).fill(open)] } })
      const clueCells = page.getByRole('button', { name: /^Clue 1 of 1/ })
      await clueCells.nth(0).click()
      await type(page, 'כוכב יום', 'שמש')
      for (const c of [1, 2, 3]) await page.locator(`[data-cell="0-${c}"]`).click()
      await expect(page.getByText('3 letters / 3 path cells')).toBeVisible()
      expect(posted(seen)).toEqual([])
      await clueCells.nth(1).click()
      await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('n1')
      expect(posted(seen)).toEqual(['כוכב יום'])
    })

    test('a correction after leaving archives the first entry', async ({ page }) => {
      const seen = await openBank(page, pending)
      await openClue(page)
      await type(page, 'כוכב יום', 'שמש')
      await expect(page.getByText('from bank')).toBeVisible()
      await clue(page).fill('כוכב החמה')
      await clue(page).blur()
      await expect.poll(() => archives(seen)).toEqual([['n1', true]])
      await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('n2')
    })

    test('an entry from before the session is not archived', async ({ page }) => {
      const seen = await openBank(page, pending, { bank: [sunClue] })
      await openClue(page)
      await type(page, 'כוכב יום', 'שמש')
      await expect(page.getByText('from bank')).toBeVisible()
      await clue(page).fill('כוכב החמה')
      await clue(page).blur()
      await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('n1')
      expect(archives(seen)).toEqual([])
    })

    test('deleting a clue does not save it on the way out', async ({ page }) => {
      const seen = await openBank(page, pending)
      await openClue(page)
      await clue(page).fill('כוכב יום')
      await answer(page).fill('שמש')
      await page.getByRole('button', { name: 'Delete clue' }).click()
      await expect.poll(() => lastBoardPatch(seen)?.body.placements).toEqual([])
      expect(posted(seen)).toEqual([])
    })

    test('Undo of a pick over an edited clue restores the entry the edit was to replace', async ({ page }) => {
      const seen = await openBank(page, pending, { bank: [bankRow({ id: 'c9', clue: 'מאור', answer: 'ירח' })] })
      await openClue(page)
      await type(page, 'כוכב יום', 'שמש')
      await expect(page.getByText('from bank')).toBeVisible()
      await answer(page).fill('שמ')
      if (phone) await page.getByRole('button', { name: 'Pick from my clues' }).click()
      else await page.getByRole('combobox', { name: 'Search my clues' }).fill('')
      await page.getByRole('option', { name: /מאור/ }).click()
      await toast(page).getByRole('button', { name: 'Undo' }).click()
      await expect
        .poll(() => archives(seen))
        .toEqual([
          ['n1', true],
          ['n1', false],
        ])
    })

    test('a correction made while the first save is on its way archives it', async ({ page }) => {
      let first
      const post = (insert) => {
        first = gate(insert)
        return first.handler
      }
      const seen = await openBank(page, pending, { post })
      await openClue(page)
      await type(page, 'כוכב יום', 'שמש')
      await first.asked
      await clue(page).fill('כוכב החמה')
      first.release()
      await expect.poll(() => archives(seen)).toEqual([['n1', true]])
      await clue(page).blur()
      await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('n2')
      expect(archives(seen)).toEqual([['n1', true]])
    })

    test('Undo of a pick restores the entry the pick archived', async ({ page }) => {
      const seen = await openBank(page, pending, { bank: [bankRow({ id: 'c9', clue: 'מאור', answer: 'ירח' })] })
      await openClue(page)
      await type(page, 'כוכב יום', 'שמש')
      await expect(page.getByText('from bank')).toBeVisible()
      // On a desktop the list still searches for the typed text.
      if (phone) await page.getByRole('button', { name: 'Pick from my clues' }).click()
      else await page.getByRole('combobox', { name: 'Search my clues' }).fill('')
      await page.getByRole('option', { name: /מאור/ }).click()
      await expect.poll(() => archives(seen)).toEqual([['n1', true]])
      await toast(page).getByRole('button', { name: 'Undo' }).click()
      await expect
        .poll(() => archives(seen))
        .toEqual([
          ['n1', true],
          ['n1', false],
        ])
      await expect.poll(() => lastBoardPatch(seen)?.body.placements[0].clueId).toBe('n1')
    })
  })
}
