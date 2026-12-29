import { test, expect } from '@playwright/test'
import { expectAccessible, setLang } from './helpers/a11y.js'
import AxeBuilder from '@axe-core/playwright'
import { gate, stubSupabase } from './helpers/auth.js'

const BOARDS = [{ id: 'b1', title: 'לוח בדיקה', rows: 4, cols: 4 }]
const LEGAL = [
  { path: '/privacy', heading: 'מדיניות פרטיות', link: 'מדיניות פרטיות' },
  { path: '/terms', heading: 'תנאי שימוש', link: 'תנאי שימוש' },
  { path: '/storage', heading: 'אחסון בדפדפן', link: 'אחסון בדפדפן' },
  { path: '/accessibility', heading: 'הצהרת נגישות', link: 'הצהרת נגישות' },
  { path: '/contact', heading: 'יצירת קשר', link: 'יצירת קשר' },
]
const PAGES = ['/', '/play', '/b/b1', '/no-such-page', ...LEGAL.map((l) => l.path)]

test.beforeEach(async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: BOARDS }) })
})

// Inserts answer with the given status; reads find no session.
const stubSessions = async (page, status) => {
  await page.route('**/rest/v1/rpc/get_session', (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
        'content-type': 'application/json',
      },
      body: '[]',
    })
  )
  await page.route('**/rest/v1/solver_sessions*', (route) => {
    const method = route.request().method()
    return route.fulfill({
      status: method === 'POST' ? status : 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
        'content-type': 'application/json',
      },
      body: method === 'POST' && status >= 400 ? '{"message":"stubbed failure"}' : '[]',
    })
  })
}

const root = (page) => page.locator('.lp-page')
const html = (page) => page.locator('html')

test('is Hebrew and right-to-left by default', async ({ page }) => {
  await page.goto('/')
  await expect(root(page)).toHaveAttribute('lang', 'he')
  await expect(root(page)).toHaveAttribute('dir', 'rtl')
  await expect(html(page)).toHaveAttribute('lang', 'he')
  await expect(html(page)).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('התשחץ שפותרים ביחד')
})

test('language toggle switches to English (ltr) and back, and is remembered', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(root(page)).toHaveAttribute('lang', 'en')
  await expect(root(page)).toHaveAttribute('dir', 'ltr')
  await expect(html(page)).toHaveAttribute('lang', 'en')
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The crossword we solve together')
  await page.reload()
  await expect(root(page)).toHaveAttribute('lang', 'en')
  await expect(html(page)).toHaveAttribute('lang', 'en')
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  await page.getByRole('button', { name: 'עברית' }).click()
  await expect(root(page)).toHaveAttribute('dir', 'rtl')
  await expect(html(page)).toHaveAttribute('lang', 'he')
  await expect(html(page)).toHaveAttribute('dir', 'rtl')
})

test('<html> follows the language through to the game and the author area', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  await page.getByRole('main').getByRole('link', { name: 'All puzzles' }).click()
  await expect(page).toHaveURL(/\/play$/)
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  await page.getByRole('link', { name: /לוח בדיקה/ }).click()
  await expect(page).toHaveURL(/\/b\/b1$/)
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  await stubSessions(page, 201)
  await page.getByRole('button', { name: 'Start a new game' }).click()
  await expect(page).toHaveURL(/\/b\/b1\/s#[0-9a-f-]{36}$/)
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
  // Navigate without a reload, so the old frame's cleanup and the next frame's effect both run.
  await page.evaluate(() => {
    /* eslint-disable no-undef -- the callback runs in the browser */
    history.pushState({}, '', '/author')
    dispatchEvent(new PopStateEvent('popstate'))
    /* eslint-enable no-undef */
  })
  await expect(page).toHaveURL(/\/me\/boards$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to see your boards, clues and likes.')
  await expect(html(page)).toHaveAttribute('lang', 'en')
  await expect(html(page)).toHaveAttribute('dir', 'ltr')
})

test('the board page uses the site frame and reports a failed start', async ({ page }) => {
  await stubSessions(page, 500)
  await page.goto('/b/b1')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח בדיקה')
  await expect(page.getByRole('contentinfo')).toBeVisible()
  await page.getByRole('button', { name: 'התחילו משחק חדש' }).click()
  await expect(page.getByRole('alert')).toHaveText('לא הצלחנו להתחיל משחק. נסו שוב.')
  await expect(page).toHaveURL(/\/b\/b1$/)
})

test('a start refused by the rate limit says to come back later', async ({ page }) => {
  await stubSessions(page, 429)
  await page.goto('/b/b1')
  await page.getByRole('button', { name: 'התחילו משחק חדש' }).click()
  await expect(page.getByRole('alert')).toHaveText('נפתחו הרבה משחקים בזמן קצר. נסו שוב מאוחר יותר.')
  await expect(page).toHaveURL(/\/b\/b1$/)
})

test('the board and game pages read published boards only, and a start sends only the session columns', async ({
  page,
}) => {
  await stubSessions(page, 201)
  const boardRead = () => page.waitForRequest((r) => r.url().includes('/rest/v1/boards?') && r.method() === 'GET')
  const status = (request) => new URL(request.url()).searchParams.get('status')
  const landingRead = boardRead()
  await page.goto('/b/b1')
  expect(status(await landingRead)).toBe('eq.published')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח בדיקה')
  const insert = page.waitForRequest((r) => r.url().includes('/rest/v1/solver_sessions') && r.method() === 'POST')
  const gameRead = boardRead()
  await page.getByRole('button', { name: 'התחילו משחק חדש' }).click()
  // The column grant in 0017 rejects any other column.
  expect(Object.keys((await insert).postDataJSON()).sort()).toEqual(['board_id', 'filled_cells', 'id'])
  expect(status(await gameRead)).toBe('eq.published')
})

test('an unknown URL shows the not-found page in the site frame', async ({ page }) => {
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('הדף לא נמצא.')
  await expect(page.getByRole('contentinfo')).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found.')
  await page.getByRole('main').getByRole('link', { name: 'Back to puzzles' }).click()
  await expect(page).toHaveURL(/\/play$/)
})

test('an unknown board says not found and links back to the list', async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/b/nope')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('התשבץ הזה לא נמצא.')
  await page.getByRole('link', { name: 'חזרה לתשבצים' }).click()
  await expect(page).toHaveURL(/\/play$/)
})

test('an upper-cased board or game link opens the same page', async ({ page }) => {
  await stubSessions(page, 201)
  const boardRead = () => page.waitForRequest((r) => r.url().includes('/rest/v1/boards?') && r.method() === 'GET')
  const id = (request) => new URL(request.url()).searchParams.get('id')
  const landingRead = boardRead()
  await page.goto('/B/B1')
  expect(id(await landingRead)).toBe('eq.b1')
  await expect(page).toHaveURL(/\/b\/b1$/)

  const gameRead = boardRead()
  const sessionRead = page.waitForRequest((r) => r.url().includes('/rpc/get_session') && r.method() === 'POST')
  await page.goto('/B/B1/S#ABCDEF00-0000-4000-8000-00000000000A')
  expect(id(await gameRead)).toBe('eq.b1')
  expect((await sessionRead).postDataJSON()).toEqual({ p_session_id: 'abcdef00-0000-4000-8000-00000000000a' })
  await expect(page).toHaveURL(/\/b\/b1\/s#abcdef00-0000-4000-8000-00000000000a$/)
})

test('the skip link is the first tab stop and jumps to the main content', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'דלגו לתוכן' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#main$/)
})

test('"לכל התשחצים" leads to the board list at /play', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'לכל התשחצים' }).click()
  await expect(page).toHaveURL(/\/play$/)
  await expect(page.getByRole('link', { name: /לוח בדיקה/ })).toBeVisible()
})

const HERO_BUTTONS = ['פותחים תשחץ ומזמינים', 'מתחילים לבד']
const heroButton = (page, name) => page.getByRole('main').getByRole('button', { name })
const countInserts = (page) => {
  const inserts = []
  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/solver_sessions') && r.method() === 'POST') inserts.push(r.postDataJSON())
  })
  return inserts
}

for (const name of HERO_BUTTONS) {
  test(`"${name}" creates one game on the first listed board and opens it, without an account`, async ({ page }) => {
    await stubSupabase(page, { list: () => ({ body: [...BOARDS, { id: 'b2', title: 'אחר', rows: 4, cols: 4 }] }) })
    await stubSessions(page, 201)
    const inserts = countInserts(page)
    await page.goto('/')
    await heroButton(page, name).dblclick()
    await expect(page).toHaveURL(/\/b\/b1\/s#[0-9a-f-]{36}$/)
    expect(inserts.map((body) => body.board_id)).toEqual(['b1'])
  })
}

test('the hero buttons are disabled while the list loads and while a game starts', async ({ page }) => {
  const list = gate(() => ({ body: BOARDS }))
  await stubSupabase(page, { list: list.handler })
  await stubSessions(page, 201)
  const insert = gate((route) => route.fallback())
  await page.route('**/rest/v1/solver_sessions*', (route) =>
    route.request().method() === 'POST' ? insert.handler(route) : route.fallback()
  )
  await page.goto('/')
  for (const name of HERO_BUTTONS) await expect(heroButton(page, name)).toBeDisabled()
  list.release()
  for (const name of HERO_BUTTONS) await expect(heroButton(page, name)).toBeEnabled()
  await heroButton(page, HERO_BUTTONS[0]).click()
  for (const name of HERO_BUTTONS) await expect(heroButton(page, name)).toBeDisabled()
  insert.release()
  await expect(page).toHaveURL(/\/b\/b1\/s#/)
})

for (const [status, lang, button, message] of [
  [500, 'he', 'מתחילים לבד', 'לא הצלחנו להתחיל משחק. נסו שוב.'],
  [429, 'he', 'פותחים תשחץ ומזמינים', 'נפתחו הרבה משחקים בזמן קצר. נסו שוב מאוחר יותר.'],
  [500, 'en', 'Start on your own', "We couldn't start a game. Try again."],
]) {
  test(`a start from the hero refused with ${status} says so (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await stubSessions(page, status)
    await page.goto('/')
    await heroButton(page, button).click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message)
    await expect(heroButton(page, button)).toBeEnabled()
    await expect(page).toHaveURL(/\/$/)
  })
}

for (const [lang, button, message] of [
  ['he', 'מתחילים לבד', 'אין חיבור לאינטרנט. התחברו ונסו שוב.'],
  ['en', 'Start on your own', "You're offline. Reconnect and try again."],
]) {
  test(`a start from the hero while offline says so (${lang})`, async ({ page, context }) => {
    await setLang(page, lang)
    await page.goto('/')
    await expect(heroButton(page, button)).toBeEnabled()
    await context.setOffline(true)
    await heroButton(page, button).click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message)
  })
}

test('a board list that fails while offline can still be retried', async ({ page, context }) => {
  await stubSupabase(page, {
    list: async () => {
      await context.setOffline(true)
      return { status: 400, body: { message: 'stubbed' } }
    },
  })
  await page.goto('/')
  const alert = page.getByRole('main').getByRole('alert')
  await expect(alert).toContainText('אין חיבור לאינטרנט. התחברו ונסו שוב.')
  await expect(alert.getByRole('button')).toBeVisible()
})

for (const [name, reply, message] of [
  ['is empty', { body: [] }, 'אין כרגע תשחץ לפתוח.'],
  ['fails', { status: 400, body: { message: 'stubbed' } }, 'לא הצלחנו לטעון את התשבצים. נסו שוב'],
]) {
  test(`when the board list ${name} the hero says so and its buttons are off`, async ({ page }) => {
    await stubSupabase(page, { list: () => reply })
    await page.goto('/')
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message)
    for (const button of HERO_BUTTONS) await expect(heroButton(page, button)).toBeDisabled()
    await expect(page.getByRole('link', { name: 'לכל התשחצים' })).toBeVisible()
  })
}

test('the home page holds the hero, the FAQ and the footer, without a last game', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['פותרים ביחד', 'שאלות נפוצות'])
  await expect(page.getByRole('main').locator('section')).toHaveCount(3)
  // Off until there is a number to write to.
  await expect(page.getByText('תשחץ במתנה')).toHaveCount(0)
  await expect(page.getByText('שולחים קישור בוואטסאפ ופותרים יחד, כל אחד מהטלפון שלו.')).toBeVisible()
  await expect(page.getByText('חינם, בלי הרשמה ובלי פרסומות')).toBeVisible()
  await expect(page.getByRole('link', { name: /המשחק האחרון שלי|המשיכו את המשחק/ })).toHaveCount(0)
})

test('/play uses the site frame, follows the language and drops its own CTA', async ({ page }) => {
  await page.goto('/play')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('בוחרים תשבץ')
  await expect(page.getByRole('contentinfo')).toBeVisible()
  await expect(page.getByRole('banner').getByRole('link', { name: 'שחקו עכשיו' })).toHaveCount(0)
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a board')
})

for (const [lang, questions] of [
  ['he', ['מה זה תשחץ?', 'איך מזמינים חברים?', 'צריך להירשם כדי לשחק?', 'כמה אנשים יכולים לפתור יחד?']],
  [
    'en',
    [
      'What is an arrow crossword?',
      'How do I invite friends?',
      'Do I need to sign up?',
      'How many people can solve together?',
    ],
  ],
]) {
  test(`the FAQ answers the four questions, what a תשחץ is first (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await page.goto('/')
    const summaries = page.locator('#faq summary')
    await expect(summaries.first()).toHaveText(questions[0])
    for (const question of questions) await expect(summaries.filter({ hasText: question })).toHaveCount(1)
  })
}

test('a FAQ item expands', async ({ page }) => {
  await page.goto('/')
  const item = page.locator('details', { hasText: 'צריך להירשם כדי לשחק?' })
  await expect(item).not.toHaveAttribute('open', '')
  await item.locator('summary').click()
  await expect(item).toHaveAttribute('open', '')
  await expect(item.getByText('לא. נכנסים לתשחץ ומתחילים')).toBeVisible()
})

test('an open FAQ answer stays open when the language changes', async ({ page }) => {
  await page.goto('/')
  const items = page.locator('#faq details')
  await items.nth(1).locator('summary').click()
  for (const name of ['English', 'עברית']) {
    await page.getByRole('button', { name }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', name === 'English' ? 'en' : 'he')
    await expect(items.nth(1)).toHaveAttribute('open', '')
    await expect(items.and(page.locator('[open]'))).toHaveCount(1)
  }
})

test('footer legal links and the FAQ privacy link resolve', async ({ page }) => {
  for (const { path, heading, link } of LEGAL) {
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('link', { name: link }).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    await expect(page.getByText('הדף לא נמצא.')).toHaveCount(0)
  }
  await page.goto('/')
  await page.locator('details', { hasText: 'מה קורה עם המידע שלי?' }).locator('summary').click()
  await page.locator('#faq').getByRole('link', { name: 'מדיניות הפרטיות' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('מדיניות פרטיות')
})

test('legal pages follow the language toggle', async ({ page }) => {
  await page.goto('/privacy')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy')
  await expect(root(page)).toHaveAttribute('dir', 'ltr')
})

test('the landing page does not load the solver or author code', async ({ page }) => {
  const urls = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(urls.filter((u) => /SessionPage|AuthorRoutes|author/i.test(u))).toEqual([])
})

test('icons, manifest and share image exist (no 404s), and the manifest is filled from the config', async ({
  request,
}) => {
  for (const [path, type] of [
    ['/favicon.svg', /svg/],
    ['/favicon.ico', /icon|octet-stream/],
    ['/apple-touch-icon.png', /png/],
    ['/og-image.png', /png/],
    ['/icon-192.png', /png/],
    ['/icon-512.png', /png/],
  ]) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(200)
    expect(res.headers()['content-type'], path).toMatch(type)
  }
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest.name).toBeTruthy()
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200)
  const page = await (await request.get('/')).text()
  for (const href of ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/manifest.webmanifest']) {
    expect(page).toContain(`href="${href}"`)
  }
})

test('the contact page has a mailto link and no form', async ({ page }) => {
  await page.goto('/contact')
  await expect(page.getByRole('main').getByRole('link', { name: /@|CONTACT_EMAIL/ })).toHaveAttribute(
    'href',
    /^mailto:/
  )
  await expect(page.locator('form')).toHaveCount(0)
})

for (const width of [320, 768]) {
  test(`the email address on /contact is a 44px target (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/contact')
    await page.getByRole('main').getByRole('heading', { level: 1 }).waitFor()
    const box = await page.getByRole('main').locator('a[href^="mailto:"]').boundingBox()
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
  })
}

for (const [lang, title] of [
  ['he', 'התשחץ שפותרים ביחד – {{GAME_NAME}}'],
  ['en', 'The crossword we solve together – {{GAME_NAME_EN}}'],
]) {
  test(`the home page names itself in the browser tab (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await page.goto('/')
    await expect(page).toHaveTitle(title)
  })
}

test('static meta: real title, description and Open Graph tags are in index.html', async ({ request }) => {
  const html = await (await request.get('/')).text()
  expect(html).not.toContain('Arrow Crossword MVP')
  for (const needle of ['name="description"', 'property="og:title"', 'name="twitter:card"', 'application/ld+json']) {
    expect(html).toContain(needle)
  }
  // The words for the puzzle: "תשחץ" in every title and description, and no "תשבץ" left in the file.
  for (const name of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description']) {
    expect(html, name).toMatch(new RegExp(`(property|name)="${name}"\\s+content="[^"]*תשחץ`))
  }
  expect(html).toMatch(/<title>[^<]*תשחץ[^<]*<\/title>/)
  expect(html).toMatch(/name="description"\s+content="[^"]*תשחץ/)
  expect(html).not.toMatch(/תשבץ|תשבצ/)
  // Every route is served this one file, so it can't name the address of any page.
  expect(html).not.toContain('rel="canonical"')
  expect(html).not.toContain('property="og:url"')
  const robots = await (await request.get('/robots.txt')).text()
  expect(robots).toContain('Disallow: /author')
  expect(robots).toContain('Disallow: /me\n')
  expect(robots).toContain('Disallow: /b/*/s\n')
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const path of ['/play', '/privacy', '/accessibility', '/contact']) expect(sitemap).toContain(path)
})

test('headings, paragraphs and lists keep the spacing and bullets of their classes', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#faq-title')).toHaveCSS('margin-bottom', '24px')
  await page.goto('/privacy')
  const list = page.locator('.lp-legal__list').first()
  await expect(list).toHaveCSS('list-style-type', 'disc')
  await expect(list).toHaveCSS('padding-inline-start', '24px')
})

test('the terms carry the ipuz trademark notice, word for word, in both languages', async ({ page }) => {
  // The licence fixes the wording.
  const notice = 'ipuz is a trademark of Puzzazz, Inc., used with permission'
  await page.goto('/terms')
  const section = page.locator('#ip')
  await expect(section).toContainText('ipuz הוא סימן מסחרי של Puzzazz, Inc., והשימוש בו נעשה ברשות')
  await expect(section.locator('p[lang="en"]')).toHaveText(notice)
  await expect(page.getByText('עודכן לאחרונה: 2026-12-26')).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(section.getByText(notice, { exact: true })).toHaveCount(1)
  await expect(page.getByText('Last updated: 2026-12-26')).toBeVisible()
})

for (const width of [320, 640]) {
  // 640 CSS px is what a 1280px window shows at 200% zoom; 320 is 400%.
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of PAGES) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // eslint-disable-next-line no-undef -- the callback runs in the browser
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, path).toBeLessThanOrEqual(0)
    }
  })
}

// 21 characters, and 80 with no space to break at.
for (const title of ['תשבץ סוף שבוע ארוך מא', 'א'.repeat(80)]) {
  for (const lang of ['he', 'en']) {
    test(`a ${title.length}-character game to continue fits a phone (${lang})`, async ({ page }) => {
      await setLang(page, lang)
      const game = JSON.stringify({ boardId: 'b1', sessionId: '11111111-1111-4111-8111-111111111111', title })
      await page.addInitScript((v) => localStorage.setItem('solver:last-game:v1', v), game)
      await page.goto('/')
      await expect(page.getByRole('link', { name: title })).toBeVisible()
      await expectAccessible(page) // at 320px
    })
  }
}

for (const path of PAGES) {
  for (const lang of ['he', 'en']) {
    test(`axe: ${path} (${lang}) has no violations`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
    })
  }
}

// In right-to-left text a bare path shows its slashes on the wrong side; the code style isolates it.
for (const [path, addresses] of [
  ['/privacy', ['/me/boards', '/me/clues', '/author', '/me/boards']],
  ['/accessibility', ['/play', '/author', '/me', '/me/boards', '/me/clues']],
]) {
  test(`${path} in Hebrew sets the personal-area addresses apart from the text`, async ({ page }) => {
    await setLang(page, 'he')
    await page.goto(path)
    const code = page.locator('main code').filter({ hasText: /^\/(me|author|play)/ })
    await expect(code).toHaveText(addresses)
    await expect(code.first()).toHaveCSS('unicode-bidi', 'isolate')
  })
}

for (const [lang, start, resume] of [
  ['he', 'התחילו משחק חדש', 'המשיכו את המשחק'],
  ['en', 'Start a new game', 'Continue your game'],
]) {
  test(`a started game is offered again on the board and home pages (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await stubSessions(page, 201)
    await page.goto('/b/b1')
    await expect(page.getByRole('button', { name: start })).toBeVisible()
    await expect(page.getByRole('link', { name: resume })).toHaveCount(0)
    await page.getByRole('button', { name: start }).click()
    await expect(page).toHaveURL(/\/b\/b1\/s#[0-9a-f-]{36}$/)
    const game = new URL(page.url())
    const href = game.pathname + game.hash

    await page.goto('/b/b1')
    await expect(page.getByRole('link', { name: resume })).toHaveAttribute('href', href)
    await page.goto('/')
    await expect(page.getByRole('link', { name: `${resume}: לוח בדיקה` })).toHaveAttribute('href', href)
    const { violations } = await new AxeBuilder({ page }).include('.lp-hero').analyze()
    expect(violations).toEqual([])
  })
}

const SEEDED = { boardId: 'b1', sessionId: '00000000-0000-4000-8000-000000000000', title: 'לוח בדיקה' }

// Once per tab, so that a later visit to the home page shows what the game page left.
const seedLastGame = (page) =>
  page.addInitScript((game) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('solver:last-game:v1', JSON.stringify(game))
  }, SEEDED)

// The stubbed session read finds no row, so opening the game shows it as gone.
test('a game that no longer exists is not offered again', async ({ page }) => {
  await stubSessions(page, 201)
  await seedLastGame(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'המשיכו את המשחק: לוח בדיקה' }).click()
  await expect(page.getByRole('button', { name: 'התחילו משחק חדש' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: /המשיכו את המשחק/ })).toHaveCount(0)
})

test('a game not found under another board is still offered', async ({ page }) => {
  await stubSessions(page, 201)
  await seedLastGame(page)
  await page.goto(`/b/b2/s#${SEEDED.sessionId}`)
  await expect(page.getByRole('button', { name: 'התחילו משחק חדש' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'המשיכו את המשחק: לוח בדיקה' })).toHaveAttribute(
    'href',
    `/b/b1/s#${SEEDED.sessionId}`
  )
})

test('a game left before it opened is not offered', async ({ page }) => {
  await stubSessions(page, 201)
  let release
  const held = new Promise((resolve) => (release = resolve))
  await page.route('**/rest/v1/solver_sessions*', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.fallback()
  })
  await page.goto('/b/b1')
  await page.getByRole('button', { name: 'התחילו משחק חדש' }).click()
  await page.getByRole('link', { name: 'חזרה לתשבצים' }).click()
  await expect(page).toHaveURL(/\/play$/)
  const answered = page.waitForResponse((r) => r.url().includes('solver_sessions') && r.request().method() === 'POST')
  release()
  await (await answered).finished()
  expect(await page.evaluate(() => localStorage.getItem('solver:last-game:v1'))).toBeNull()
})
