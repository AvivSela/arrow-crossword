// Likes: the heart on board cards and the board page, and the Liked tab on /me.

import { test, expect } from '@playwright/test'
import { authorizeUrl, fakeSession, fakeSignIn, signInElsewhere, stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { PORT } from './env.js'

const ORIGIN = `http://localhost:${PORT}`

const TEXT = {
  he: {
    label: (title) => `לב ללוח: ${title}`,
    prompt: 'כדי לשמור לוחות שאהבתם צריך להתחבר.',
    signIn: 'התחברות עם Google',
    tabs: 'אזורים',
    liked: 'אהבתי',
    published: 'לוחות שפרסמתי',
    empty: 'עוד לא סימנתם לוחות. לחצו על הלב ליד לוח כדי לשמור אותו כאן.',
    browse: 'לרשימת הלוחות',
    next: 'ArrowLeft',
    previous: 'ArrowRight',
  },
  en: {
    label: (title) => `Like ${title}`,
    prompt: 'Sign in to keep the boards you like.',
    close: 'Not now',
    failed: "We couldn't save that. Try again.",
    limit: "You've reached the limit of 500 liked boards.",
    loadFailed: "We couldn't load your likes.",
    signIn: 'Sign in with Google',
    tabs: 'Sections',
    liked: 'Liked',
    published: 'Published',
    empty: 'No liked boards yet. Press the heart next to a board to keep it here.',
    browse: 'Browse puzzles',
    next: 'ArrowRight',
    previous: 'ArrowLeft',
  },
}

const board = (id, title) => ({ id, title, rows: 5, cols: 7 })
const BOARDS = [
  board('b1', 'Alpha puzzle'),
  board('b2', 'Beta puzzle'),
  board('b3', 'Gamma puzzle with a very long title that has to wrap on a phone'),
]

// The list, or the one board a board page asks for.
const boardsList = (req) => {
  const id = new URL(req.url()).searchParams.get('id')
  return { body: id ? BOARDS.filter((b) => id === `eq.${b.id}`) : BOARDS }
}

const asksForBoards = (req) => new URL(req.url()).searchParams.get('select').includes('boards')
// The two reads of board_likes: the ids for the hearts, and the boards for the Liked tab.
const likesOf =
  (ids, boards = BOARDS.filter((b) => ids.includes(b.id))) =>
  (req) => ({
    body: asksForBoards(req)
      ? boards.map((b) => ({ created_at: '2026-12-01T00:00:00Z', boards: b }))
      : ids.map((board_id) => ({ board_id })),
  })
const saved = () => ({ status: 201, body: [] })
const refused = (status, code) => () => ({ status, body: { code, message: 'stubbed failure' } })

// A reply that is held back until released.
function gate(reply) {
  let release
  const released = new Promise((resolve) => (release = resolve))
  const handler = async (req) => {
    await released
    return reply(req)
  }
  return { handler, release }
}

async function open(page, path, { signedIn = true, likes = { GET: likesOf([]) }, list = boardsList } = {}) {
  if (signedIn) await fakeSignIn(page)
  const seen = await stubSupabase(page, { list, likes })
  await page.goto(path)
  return seen
}

const likeRequests = (seen) => seen.filter((r) => r.table === 'board_likes')
const writes = (seen) => likeRequests(seen).filter((r) => r.method !== 'GET')
const heart = (page, title = 'Alpha puzzle', lang = 'en') =>
  page.getByRole('button', { name: TEXT[lang].label(title), exact: true })
const pressed = (locator, value) => expect(locator).toHaveAttribute('aria-pressed', String(value))
const prompt = (page, lang = 'en') => page.getByRole('main').getByRole('status').filter({ hasText: TEXT[lang].prompt })
const cards = (page) => page.getByRole('tabpanel').getByRole('listitem')
const tab = (page, name) => page.getByRole('tab', { name, exact: true })
const replyTo = (page, method) =>
  page.waitForResponse((r) => r.url().includes('/rest/v1/board_likes') && r.request().method() === method)

// Every test sets up its own page.
test.describe.configure({ mode: 'parallel' })

test.beforeEach(({ page }) => setLang(page, 'en'))

test('like on /play: the heart is pressed and only the board id is sent, without leaving the page', async ({
  page,
}) => {
  const seen = await open(page, '/play', { likes: { GET: likesOf([]), POST: saved } })
  await pressed(heart(page), false)
  await heart(page).click()
  await pressed(heart(page), true)
  await pressed(heart(page, 'Beta puzzle'), false)
  await expect.poll(() => writes(seen).length).toBe(1)
  expect(writes(seen)[0]).toMatchObject({ method: 'POST', body: { board_id: 'b1' } })
  await expect(page).toHaveURL(`${ORIGIN}/play`)
  // One load for the whole list, not one per card (twice at most: StrictMode runs effects twice in dev).
  expect(likeRequests(seen).filter((r) => r.method === 'GET').length).toBeLessThanOrEqual(2)
})

test('the heart is a sibling of the card link, at least 44px, and changes shape when pressed', async ({ page }) => {
  await open(page, '/play', { likes: { GET: likesOf(['b1']) } })
  await pressed(heart(page), true)
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await expect(page.locator('main a button')).toHaveCount(0)
  const box = await heart(page).boundingBox()
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  await expect(heart(page).locator('svg')).toHaveAttribute('aria-hidden', 'true')
  await expect(heart(page).locator('svg')).toHaveAttribute('fill', 'currentColor')
  await expect(heart(page, 'Beta puzzle').locator('svg')).toHaveAttribute('fill', 'none')
})

test('unlike on /b/b1', async ({ page }) => {
  const seen = await open(page, '/b/b1', { likes: { GET: likesOf(['b1']), DELETE: saved } })
  await pressed(heart(page), true)
  await heart(page).click()
  await pressed(heart(page), false)
  await expect.poll(() => writes(seen).length).toBe(1)
  expect(writes(seen)[0].method).toBe('DELETE')
  expect(new URL(writes(seen)[0].url).searchParams.get('board_id')).toBe('eq.b1')
  await pressed(heart(page), false)
})

test('hearts are disabled until the likes are loaded', async ({ page }) => {
  const loading = gate(likesOf(['b1']))
  await open(page, '/play', { likes: { GET: loading.handler } })
  await expect(heart(page)).toBeDisabled()
  loading.release()
  await expect(heart(page)).toBeEnabled()
  await pressed(heart(page), true)
})

for (const path of ['/play', '/b/b1']) {
  test(`likes that fail to load are reported once on ${path}, with the hearts disabled`, async ({ page }) => {
    await open(page, path, { likes: { GET: refused(500) } })
    await expect(page.getByRole('alert')).toHaveText(TEXT.en.loadFailed)
    await expect(heart(page)).toBeDisabled()
    await expect(page.getByRole('main').getByText('Alpha puzzle', { exact: true })).toBeVisible()
  })
}

test('a duplicate like counts as success', async ({ page }) => {
  const seen = await open(page, '/play', { likes: { GET: likesOf([]), POST: refused(409, '23505'), DELETE: saved } })
  const reply = replyTo(page, 'POST')
  await heart(page).click()
  await reply
  await pressed(heart(page), true)
  await expect(page.getByRole('alert')).toHaveCount(0)
  // The next press is an unlike, so the board was still taken as liked once the reply was handled.
  // (Presses are ignored until then, hence the retry.)
  await expect(async () => {
    await heart(page).click()
    await expect.poll(() => writes(seen).length, { timeout: 1000 }).toBeGreaterThan(1)
  }).toPass()
  expect(writes(seen).map((r) => r.method)).toEqual(['POST', 'DELETE'])
  await pressed(heart(page), false)
})

for (const [action, method, start] of [
  ['like', 'POST', []],
  ['unlike', 'DELETE', ['b1']],
]) {
  test(`a failed ${action} flips back and says so`, async ({ page }) => {
    const before = start.includes('b1')
    const write = gate(refused(500))
    let failing = true
    const seen = await open(page, '/play', {
      likes: { GET: likesOf(start), [method]: (req) => (failing ? write.handler(req) : saved()) },
    })
    await pressed(heart(page), before)
    await heart(page).click()
    await pressed(heart(page), !before)
    // Ignored while this board's write is pending.
    await heart(page).click()
    await pressed(heart(page), !before)
    write.release()
    await pressed(heart(page), before)
    await expect(page.getByRole('alert')).toHaveText(TEXT.en.failed)
    expect(writes(seen).map((r) => r.method)).toEqual([method])
    // A new attempt clears the message.
    failing = false
    await heart(page).click()
    await pressed(heart(page), !before)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}

test('the 500-likes limit has its own message', async ({ page }) => {
  await open(page, '/play', { likes: { GET: likesOf([]), POST: refused(400, '54000') } })
  await heart(page).click()
  await expect(page.getByRole('alert')).toHaveText(TEXT.en.limit)
  await pressed(heart(page), false)
})

for (const path of ['/play', '/b/b1']) {
  test(`signed out on ${path}: a press offers sign-in without leaving or liking`, async ({ page }) => {
    await open(page, path, { signedIn: false })
    await expect(prompt(page)).toHaveCount(0)
    await heart(page).click()
    await expect(prompt(page)).toBeVisible()
    await expect(heart(page)).toBeFocused()
    await pressed(heart(page), false)
    await expect(page).toHaveURL(ORIGIN + path)
    await prompt(page).getByRole('button', { name: TEXT.en.close }).click()
    await expect(prompt(page)).toHaveCount(0)
    await expect(heart(page)).toBeFocused()
    await heart(page).click()
    const url = await authorizeUrl(page, prompt(page).getByRole('button', { name: TEXT.en.signIn }))
    expect(url.searchParams.get('redirect_to')).toBe(ORIGIN + path)
  })
}

test('signed out: the prompt is for the pressed board only, and nothing is applied after sign-in', async ({ page }) => {
  const seen = await open(page, '/play', { signedIn: false })
  await heart(page).click()
  await heart(page, 'Beta puzzle').click()
  await expect(prompt(page)).toHaveCount(1)
  await expect(page.getByRole('listitem').filter({ hasText: 'Beta puzzle' }).getByRole('status')).toBeVisible()
  await signInElsewhere(page, fakeSession())
  await expect(heart(page, 'Beta puzzle')).toBeEnabled()
  await expect(prompt(page)).toHaveCount(0)
  await expect.poll(() => likeRequests(seen).length).toBeGreaterThan(0)
  await page.waitForLoadState('networkidle')
  await pressed(heart(page), false)
  await pressed(heart(page, 'Beta puzzle'), false)
  expect(writes(seen)).toEqual([])
})

for (const path of ['/', '/play', '/b/b1']) {
  test(`signed out: no board_likes request on ${path}, even after a press`, async ({ page }) => {
    const seen = await open(page, path, { signedIn: false })
    await heart(page).click()
    await expect(prompt(page)).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(likeRequests(seen)).toEqual([])
  })
}

test('an unavailable board has no heart', async ({ page }) => {
  await open(page, '/b/nope')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("This puzzle isn't available right now.")
  await expect(page.locator('main [aria-pressed]')).toHaveCount(0)
})

test('signing out clears the hearts', async ({ page }) => {
  await open(page, '/play', { likes: { GET: likesOf(['b1']) } })
  await pressed(heart(page), true)
  await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click()
  await pressed(heart(page), false)
})

test("switching straight to another user never shows the previous user's hearts", async ({ page }) => {
  const second = gate(likesOf(['b2']))
  let switched = false
  await open(page, '/play', { likes: { GET: (req) => (switched ? second.handler(req) : likesOf(['b1'])(req)) } })
  await pressed(heart(page), true)
  const session = fakeSession()
  switched = true
  await signInElsewhere(page, { ...session, user: { ...session.user, id: 'test-user-2' } })
  await expect(heart(page)).toBeDisabled()
  await pressed(heart(page), false)
  second.release()
  await pressed(heart(page, 'Beta puzzle'), true)
  await pressed(heart(page), false)
})

test('keyboard: Tab goes from the card link to the heart, Space and Enter toggle it', async ({ page }) => {
  const seen = await open(page, '/play', { likes: { GET: likesOf([]), POST: saved, DELETE: saved } })
  await expect(heart(page)).toBeEnabled()
  await page
    .getByRole('main')
    .getByRole('link', { name: /Alpha puzzle/ })
    .focus()
  await page.keyboard.press('Tab')
  await expect(heart(page)).toBeFocused()
  const liked = replyTo(page, 'POST')
  await page.keyboard.press('Space')
  await pressed(heart(page), true)
  await liked
  await expect(async () => {
    await page.keyboard.press('Enter')
    await pressed(heart(page), false)
  }).toPass()
  await expect.poll(() => writes(seen).map((r) => r.method)).toEqual(['POST', 'DELETE'])
  await expect(heart(page)).toBeFocused()
})

test('Liked tab: first and selected, published boards in reply order, each a link with a sibling heart', async ({
  page,
}) => {
  const seen = await open(page, '/me', { likes: { GET: likesOf(['b1', 'b2'], [BOARDS[1], BOARDS[0]]) } })
  const tabs = page.getByRole('tablist', { name: TEXT.en.tabs }).getByRole('tab')
  await expect(tabs).toHaveText([TEXT.en.liked, TEXT.en.published])
  await expect(tab(page, TEXT.en.liked)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: TEXT.en.liked })).toBeVisible()
  await expect(cards(page)).toHaveCount(2)
  for (const [i, b] of [BOARDS[1], BOARDS[0]].entries()) {
    const card = cards(page).nth(i)
    await expect(card.getByRole('link', { name: new RegExp(b.title) })).toHaveAttribute('href', `/b/${b.id}`)
    await expect(card).toContainText('5×7')
    await pressed(card.getByRole('button', { name: TEXT.en.label(b.title) }), true)
  }
  await expect(page.locator('main a button')).toHaveCount(0)

  const request = likeRequests(seen).find((r) => new URL(r.url).searchParams.get('select').includes('boards'))
  const params = new URL(request.url).searchParams
  expect(params.get('select')).toBe('created_at,boards!inner(id,title,rows,cols)')
  expect(params.get('boards.status')).toBe('eq.published')
  expect(params.get('order')).toBe('created_at.desc')
})

test('Liked tab: a liked board missing from the published reply shows no card', async ({ page }) => {
  const seen = await open(page, '/me', { likes: { GET: likesOf(['b1', 'gone'], [BOARDS[0]]) } })
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('Alpha puzzle')
  const request = likeRequests(seen).find((r) => new URL(r.url).searchParams.get('select').includes('boards'))
  expect(new URL(request.url).searchParams.get('boards.status')).toBe('eq.published')
})

test('Liked tab: loading, then empty with a way to the puzzles', async ({ page }) => {
  const loading = gate(likesOf([]))
  await open(page, '/me', { likes: { GET: loading.handler } })
  await expect(page.getByRole('tabpanel').getByRole('status')).toHaveText('Loading…')
  loading.release()
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByText(TEXT.en.empty)).toBeVisible()
  await expect(panel.getByRole('link', { name: TEXT.en.browse })).toHaveAttribute('href', '/play')
  await expect(cards(page)).toHaveCount(0)
})

for (const [what, broken] of [
  ['boards', true],
  ['ids', false],
]) {
  test(`Liked tab: a failed load of the ${what} is announced and offers a retry`, async ({ page }) => {
    let failing = true
    await open(page, '/me', {
      likes: { GET: (req) => (failing && asksForBoards(req) === broken ? refused(500)() : likesOf(['b1'])(req)) },
    })
    await expect(page.getByRole('alert')).toContainText(TEXT.en.loadFailed)
    await expect(cards(page)).toHaveCount(0)
    failing = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(cards(page)).toHaveCount(1)
  })
}

test('Liked tab: unliking removes the card at once and moves focus to the panel', async ({ page }) => {
  const write = gate(saved)
  const seen = await open(page, '/me', { likes: { GET: likesOf(['b1', 'b2']), DELETE: write.handler } })
  await expect(cards(page)).toHaveCount(2)
  await heart(page).focus()
  await page.keyboard.press('Enter')
  await expect(cards(page)).toHaveCount(1)
  await expect(page.getByRole('tabpanel')).toBeFocused()
  write.release()
  await expect.poll(() => writes(seen).length).toBe(1)
  expect(new URL(writes(seen)[0].url).searchParams.get('board_id')).toBe('eq.b1')
  await expect(cards(page)).toHaveCount(1)
})

test('Liked tab: a failed unlike brings the card back with a message', async ({ page }) => {
  const write = gate(refused(500))
  await open(page, '/me', { likes: { GET: likesOf(['b1']), DELETE: write.handler } })
  await heart(page).click()
  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByText(TEXT.en.empty)).toBeVisible()
  write.release()
  await expect(cards(page)).toHaveCount(1)
  await pressed(heart(page), true)
  await expect(cards(page).getByRole('alert')).toHaveText(TEXT.en.failed)
})

// The unlike is still on its way while the user looks at the other tab and comes back.
for (const [outcome, reply] of [
  ['succeeds', saved],
  ['fails', refused(500)],
]) {
  for (const when of ['after coming back', 'while on the other tab']) {
    test(`Liked tab: an unlike that ${outcome} ${when} is shown for what it is`, async ({ page }) => {
      const write = gate(reply)
      const seen = await open(page, '/me', { likes: { GET: likesOf(['b1']), DELETE: write.handler } })
      await heart(page).click()
      await expect(cards(page)).toHaveCount(0)
      await expect.poll(() => writes(seen).length).toBe(1)
      await tab(page, TEXT.en.published).click()
      await expect(cards(page)).toHaveCount(3)
      const settle = async () => {
        const answered = replyTo(page, 'DELETE')
        write.release()
        await answered
      }
      if (when === 'while on the other tab') await settle()
      await tab(page, TEXT.en.liked).click()
      if (when === 'after coming back') {
        // Still on its way: the card stays away.
        await expect(page.getByRole('tabpanel').getByText(TEXT.en.empty)).toBeVisible()
        await expect(cards(page)).toHaveCount(0)
        await settle()
      }
      if (outcome === 'fails') {
        await expect(cards(page).getByRole('alert')).toHaveText(TEXT.en.failed)
        await pressed(heart(page), true)
      } else {
        await expect(page.getByRole('tabpanel').getByText(TEXT.en.empty)).toBeVisible()
        await expect(cards(page)).toHaveCount(0)
        await expect(page.getByRole('alert')).toHaveCount(0)
      }
    })
  }
}

test("Liked tab: switching to another user shows their liked boards, not the previous user's", async ({ page }) => {
  const second = gate(likesOf(['b2']))
  let switched = false
  await open(page, '/me', { likes: { GET: (req) => (switched ? second.handler(req) : likesOf(['b1'])(req)) } })
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('Alpha puzzle')
  const session = fakeSession()
  switched = true
  await signInElsewhere(page, { ...session, user: { ...session.user, id: 'test-user-2' } })
  await expect(page.getByRole('tabpanel').getByRole('status')).toHaveText('Loading…')
  await expect(page.getByText('Alpha puzzle')).toHaveCount(0)
  second.release()
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('Beta puzzle')
  await pressed(heart(page, 'Beta puzzle'), true)
  await expect(page.getByText('Alpha puzzle')).toHaveCount(0)
})

test('tabs leave modified keys to the browser', async ({ page }) => {
  await open(page, '/me')
  const liked = tab(page, TEXT.en.liked)
  await liked.focus()
  const combos = ['Alt', 'Control', 'Meta'].flatMap((m) => ['ArrowLeft', 'ArrowRight', 'End'].map((k) => `${m}+${k}`))
  for (const combo of combos) {
    // Dispatched on the tab itself, so no real browser shortcut runs.
    const [modifier, key] = combo.split('+')
    const prevented = await liked.evaluate(
      (el, init) => {
        // eslint-disable-next-line no-undef -- the callback runs in the browser
        return !el.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))
      },
      { key, [`${modifier === 'Control' ? 'ctrl' : modifier.toLowerCase()}Key`]: true }
    )
    expect(prevented, combo).toBe(false)
    await expect(liked, combo).toHaveAttribute('aria-selected', 'true')
    await expect(liked, combo).toBeFocused()
  }
})

test('forced colours: the selected tab is still marked', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page, '/me')
  const liked = tab(page, TEXT.en.liked)
  const published = tab(page, TEXT.en.published)
  await expect(liked).toHaveCSS('text-decoration-line', 'underline')
  await expect(published).toHaveCSS('text-decoration-line', 'none')
  await published.click()
  await expect(published).toHaveCSS('text-decoration-line', 'underline')
  await expect(liked).toHaveCSS('text-decoration-line', 'none')
})

// A live region has to be there before its text arrives, or screen readers may not announce it.
for (const path of ['/play', '/b/b1']) {
  test(`${path}: the prompt arrives in a status region that was already there`, async ({ page }) => {
    await open(page, path, { signedIn: false })
    await expect(heart(page)).toBeEnabled()
    const scope =
      path === '/play' ? page.getByRole('listitem').filter({ hasText: 'Alpha puzzle' }) : page.locator('main')
    const region = scope.getByRole('status')
    await expect(region).toHaveCount(1)
    await expect(region).toBeEmpty()
    const before = await region.elementHandle()
    await heart(page).click()
    await expect(region).toContainText(TEXT.en.prompt)
    expect(await before.evaluate((el) => el.textContent)).toContain(TEXT.en.prompt)
    await expect(heart(page)).toBeFocused()
    await prompt(page).getByRole('button', { name: TEXT.en.close }).click()
    await expect(region).toBeEmpty()
  })

  for (const width of [320, 1100]) {
    test(`${path}: the empty status region takes no room (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      // One board only: neighbours in a grid row would otherwise set the card's height.
      await open(page, path, { signedIn: false, list: () => ({ body: [BOARDS[0]] }) })
      await expect(heart(page)).toBeEnabled()
      // How far the box around the heart reaches below its lowest button or link, and (on a card, where the
      // heart ends the line) beyond the heart.
      const spare = await heart(page).evaluate((button) => {
        const box = button.parentElement
        // The board page's actions only grow if the region is pushed to a line of its own, so leave the heart's
        // line no room to spare.
        if (box.tagName !== 'LI') {
          box.style.width = `${Math.ceil(button.getBoundingClientRect().right - box.getBoundingClientRect().left)}px`
        }
        const outer = box.getBoundingClientRect()
        const lowest = Math.max(...[...box.querySelectorAll(':scope > a, :scope > button')].map(bottom))
        const own = button.getBoundingClientRect()
        function bottom(el) {
          return el.getBoundingClientRect().bottom
        }
        return { below: outer.bottom - lowest, after: box.tagName === 'LI' ? outer.right - own.right : 0 }
      })
      expect(spare.below).toBeLessThanOrEqual(1)
      expect(Math.abs(spare.after)).toBeLessThanOrEqual(1)
    })
  }
}

for (const lang of ['he', 'en']) {
  test(`/me tabs by keyboard (${lang})`, async ({ page }) => {
    const t = TEXT[lang]
    await setLang(page, lang)
    await open(page, '/me')
    const liked = tab(page, t.liked)
    const published = tab(page, t.published)
    await expect(page.getByRole('tablist', { name: t.tabs })).toBeVisible()
    // The first tab is at the start of the line: the right in Hebrew.
    const [first, second] = [await liked.boundingBox(), await published.boundingBox()]
    expect(first.x > second.x).toBe(lang === 'he')

    const expectSelected = async (on, off) => {
      await expect(on).toBeFocused()
      await expect(on).toHaveAttribute('aria-selected', 'true')
      await expect(on).toHaveAttribute('tabindex', '0')
      await expect(off).toHaveAttribute('aria-selected', 'false')
      await expect(off).toHaveAttribute('tabindex', '-1')
      await expect(page.getByRole('tabpanel')).toHaveAttribute('id', await on.getAttribute('aria-controls'))
    }
    await liked.focus()
    await expectSelected(liked, published)
    await page.keyboard.press(t.next)
    await expectSelected(published, liked)
    await page.keyboard.press(t.previous)
    await expectSelected(liked, published)
    await page.keyboard.press('End')
    await expectSelected(published, liked)
    await page.keyboard.press('Home')
    await expectSelected(liked, published)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('tabpanel')).toBeFocused()
    await published.click()
    await expectSelected(published, liked)
  })

  for (const path of ['/', '/play', '/b/b1']) {
    test(`320px and axe: ${path} signed out with the prompt open (${lang})`, async ({ page }) => {
      await setLang(page, lang)
      await open(page, path, { signedIn: false })
      await heart(page, 'Alpha puzzle', lang).click()
      await expect(prompt(page, lang)).toBeVisible()
      await expectAccessible(page)
    })

    test(`320px and axe: ${path} signed in, with a failed write (${lang})`, async ({ page }) => {
      await setLang(page, lang)
      await open(page, path, { likes: { GET: likesOf(['b1']), DELETE: refused(500) } })
      await pressed(heart(page, 'Alpha puzzle', lang), true)
      await heart(page, 'Alpha puzzle', lang).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expectAccessible(page)
    })
  }

  test(`320px and axe: /me both tabs (${lang})`, async ({ page }) => {
    const t = TEXT[lang]
    await setLang(page, lang)
    await open(page, '/me', { likes: { GET: likesOf(['b1', 'b3']) } })
    await expect(cards(page)).toHaveCount(2)
    await expectAccessible(page)
    await tab(page, t.published).click()
    await expect(cards(page)).toHaveCount(3)
    await expectAccessible(page)
  })

  test(`320px and axe: /me Liked tab empty (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await open(page, '/me')
    await expect(page.getByText(TEXT[lang].empty)).toBeVisible()
    await expectAccessible(page)
  })
}
