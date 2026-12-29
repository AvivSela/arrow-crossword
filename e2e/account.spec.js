// The optional sign-in control in the header of the public and author pages. The game page has none.

import { test, expect } from '@playwright/test'
import {
  CORS,
  fakeSession,
  fakeSignIn,
  stubSupabase,
  TEST_PROFILE,
  TEST_USER,
  authorizeUrl,
  storageKey,
} from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { SID, stubSolver } from './helpers/solver.js'
import { ORIGIN } from './env.js'

const PAGES = ['/', '/play', '/b/b1']
const GAME = `/b/b1/s#${SID}`
const TEXT = {
  he: { signIn: 'התחברות עם Google', mine: 'האזור שלי', signOut: 'התנתקות', switchTo: 'English' },
  en: { signIn: 'Sign in with Google', mine: 'My page', signOut: 'Sign out', switchTo: 'עברית' },
}

const stubBoards = (page, count = 1) => {
  const body = Array.from({ length: count }, (_, i) => ({ id: `b${i + 1}`, title: 'לוח', rows: 4, cols: 4 }))
  return stubSupabase(page, { list: () => ({ body }) })
}

const fontsReady = (page) => page.evaluate(() => document.fonts.ready.then(() => {})) // eslint-disable-line no-undef

// The board data is on screen too. The home page shows none: its heading stands for it.
const expectContentShown = (page, path) =>
  expect(
    path === '/'
      ? page.getByRole('main').getByRole('heading', { level: 1 })
      : page.getByRole('main').getByText('לוח', { exact: true }).first()
  ).toBeVisible()

function controls(page, lang = 'en') {
  const banner = page.getByRole('banner')
  const t = TEXT[lang]
  return {
    banner,
    signIn: banner.getByRole('button', { name: t.signIn }),
    mine: banner.getByRole('link', { name: t.mine }),
    signOut: banner.getByRole('button', { name: t.signOut }),
    toggle: banner.getByRole('button', { name: t.switchTo }),
  }
}

async function expectSignedOut(page, lang) {
  const c = controls(page, lang)
  await expect(c.signIn).toBeVisible()
  await expect(c.mine).toHaveCount(0)
  await expect(c.signOut).toHaveCount(0)
}

async function expectSignedIn(page, lang) {
  const c = controls(page, lang)
  await expect(c.mine).toHaveAttribute('href', '/me')
  await expect(c.signOut).toBeVisible()
  await expect(c.signIn).toHaveCount(0)
}

// A page with the board list stubbed, in this language and sign-in state, once the header shows that state.
async function openAs(page, path, lang, signedIn) {
  await setLang(page, lang)
  if (signedIn) await fakeSignIn(page)
  await stubBoards(page)
  await page.goto(path)
  await (signedIn ? expectSignedIn(page, lang) : expectSignedOut(page, lang))
}

// What is wrong with the header row(s) right now: items outside the viewport or the header's padding, or on top
// of each other. Items are measured, not their flex boxes: a squeezed logo box lets the mark stick out of it.
const headerProblems = (page) =>
  page.evaluate(async () => {
    /* eslint-disable no-undef -- the callback runs in the browser */
    // A resized viewport has been laid out once a frame has been drawn.
    await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))
    const inner = document.querySelector('.lp-header__inner')
    const style = getComputedStyle(inner)
    const box = inner.getBoundingClientRect()
    const left = Math.max(0, box.left + parseFloat(style.paddingLeft))
    const right = Math.min(document.documentElement.clientWidth, box.right - parseFloat(style.paddingRight))
    const items = [
      ...inner.querySelectorAll('.lp-logo__mark, .lp-logo__name, .lp-nav__link, .lp-lang, .lp-account > *, .lp-cta'),
    ]
      .map((el) => ({ name: `${el.className} "${el.textContent}"`, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0)
    const problems = []
    items.forEach((a, i) => {
      if (a.r.left < left - 1 || a.r.right > right + 1) problems.push(`outside: ${a.name}`)
      for (const b of items.slice(i + 1)) {
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (x > 1 && y > 1) problems.push(`overlap: ${a.name} / ${b.name}`)
      }
    })
    return problems
    /* eslint-enable no-undef */
  })

// Every test sets up its own page, so the many cases here need not run one after another.
test.describe.configure({ mode: 'parallel' })

test.beforeEach(({ page }) => setLang(page, 'en'))

for (const path of PAGES) {
  test(`signed out: ${path} offers sign-in in the header`, async ({ page }) => {
    await stubBoards(page)
    await page.goto(path)
    await expectSignedOut(page)
  })

  test(`signed in: ${path} links to /me and offers sign-out, without the email, name or photo`, async ({ page }) => {
    await fakeSignIn(page)
    await stubBoards(page)
    await page.goto(path)
    await expectSignedIn(page)
    const html = await page.content()
    for (const secret of [TEST_USER.email, TEST_PROFILE.full_name, TEST_PROFILE.avatar_url]) {
      expect(html).not.toContain(secret)
    }
  })
}

test('an anonymous session counts as signed out', async ({ page }) => {
  await fakeSignIn(page, { anonymous: true })
  await stubBoards(page)
  await page.goto('/play')
  await expectSignedOut(page)
})

test('sign-out updates the header without a reload', async ({ page }) => {
  await fakeSignIn(page)
  await stubBoards(page)
  await page.goto('/play')
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  await page.evaluate(() => (window.__marker = 1))
  await controls(page).signOut.click()
  await expectSignedOut(page)
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  expect(await page.evaluate(() => window.__marker)).toBe(1)
  await expect(page).toHaveURL(`${ORIGIN}/play`)
})

test('sign-out deletes local drafts and keeps preferences', async ({ page }) => {
  await fakeSignIn(page)
  await stubBoards(page)
  await page.goto('/play')
  await page.evaluate(() => {
    localStorage.setItem('author:draft:x', JSON.stringify({ draft: {}, dirty: false }))
    localStorage.setItem('landing:lang', 'en')
  })
  await controls(page).signOut.click()
  await expectSignedOut(page)
  const keys = await page.evaluate(() => Object.keys(localStorage))
  expect(keys.filter((k) => k.startsWith('author:draft'))).toEqual([])
  expect(keys).toContain('landing:lang')
})

for (const [from, expected] of [
  ['/', '/'],
  ['/play', '/play'],
  ['/b/b1', '/b/b1'],
  ['/play?error=x#boards', '/play'],
]) {
  test(`sign-in from ${from} asks to return to ${expected}`, async ({ page }) => {
    await stubBoards(page)
    await page.goto(from)
    const url = await authorizeUrl(page, controls(page).signIn)
    expect(url.searchParams.get('provider')).toBe('google')
    expect(url.searchParams.get('redirect_to')).toBe(ORIGIN + expected)
  })
}

for (const path of ['/author/b1', '/author/local']) {
  test(`sign-in from the ${path} prompt still returns to ${path}`, async ({ page }) => {
    await stubBoards(page)
    await page.goto(path)
    const url = await authorizeUrl(page, page.getByRole('main').getByRole('button', { name: TEXT.en.signIn }))
    expect(url.searchParams.get('redirect_to')).toBe(ORIGIN + path)
  })
}

for (const lang of ['he', 'en']) {
  for (const path of ['/', '/play']) {
    for (const [width, outcome] of [320, 640, 1280].flatMap((w) => ['in', 'out'].map((o) => [w, o]))) {
      test(`no layout shift while the session loads, then signed ${outcome}: ${path} (${lang}, ${width}px)`, async ({
        page,
      }) => {
        await setLang(page, lang)
        await page.setViewportSize({ width, height: 800 })
        await fakeSignIn(page, { expired: true })
        await stubBoards(page)
        let release
        const released = new Promise((resolve) => (release = resolve))
        let held
        const asked = new Promise((resolve) => (held = resolve))
        await page.route('**/auth/v1/token*', async (route) => {
          if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
          held()
          await released
          // A refused refresh token ends the session.
          const refused = { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }
          await route.fulfill({
            status: outcome === 'in' ? 200 : 400,
            headers: { ...CORS, 'content-type': 'application/json' },
            body: JSON.stringify(outcome === 'in' ? fakeSession() : refused),
          })
        })
        await page.goto(path)
        await asked
        const c = controls(page, lang)
        await expect(c.toggle).toBeVisible()
        await expect(c.signIn).toHaveCount(0)
        await expect(c.mine).toHaveCount(0)
        await expect(c.signOut).toHaveCount(0)
        const measure = async () => {
          await fontsReady(page)
          return { banner: await c.banner.boundingBox(), toggle: await c.toggle.boundingBox() }
        }
        const before = await measure()
        release()
        await expect(outcome === 'in' ? c.mine : c.signIn).toBeVisible()
        const after = await measure()
        expect(Math.abs(after.banner.height - before.banner.height)).toBeLessThanOrEqual(1)
        for (const side of ['x', 'y', 'width', 'height']) {
          expect(Math.abs(after.toggle[side] - before.toggle[side]), side).toBeLessThanOrEqual(1)
        }
      })
    }
  }

  for (const signedIn of [false, true]) {
    for (const path of PAGES) {
      test(`320px and axe: ${path} (${lang}, signed ${signedIn ? 'in' : 'out'})`, async ({ page }) => {
        await openAs(page, path, lang, signedIn)
        await expectContentShown(page, path)
        await expectAccessible(page)
      })
    }
  }
}

// Up to 1024px the language button and the control have a row of their own on top: one line does not fit the name,
// the buttons and the control before that.
for (const lang of ['he', 'en']) {
  for (const signedIn of [false, true]) {
    for (const path of [...PAGES, '/author/b1']) {
      test(`header items fit: ${path} (${lang}, signed ${signedIn ? 'in' : 'out'})`, async ({ page }) => {
        await openAs(page, path, lang, signedIn)
        const c = controls(page, lang)
        for (const width of [320, 639, 640, 1023, 1024]) {
          await page.setViewportSize({ width, height: 800 })
          await fontsReady(page)
          expect(await headerProblems(page), `${width}px`).toEqual([])
          const logo = await c.banner.locator('.lp-logo').boundingBox()
          const control = await (signedIn ? c.signOut : c.signIn).boundingBox()
          const ownRow = width < 1024
          expect(logo.y >= control.y + control.height, `own row at ${width}px`).toBe(ownRow)
        }
      })
    }
  }
}

// A browser without :has() drops those rules; the header must still lay out.
for (const path of ['/', '/play']) {
  test(`the header layout does not depend on :has(): ${path}`, async ({ page }) => {
    await fakeSignIn(page)
    await stubBoards(page)
    await page.goto(path)
    await expectSignedIn(page)
    await page.evaluate(() => {
      /* eslint-disable no-undef -- the callback runs in the browser */
      const strip = (list) => {
        for (let i = list.cssRules.length - 1; i >= 0; i--) {
          const rule = list.cssRules[i]
          if (rule.selectorText?.includes(':has(')) list.deleteRule(i)
          else if (rule.cssRules) strip(rule)
        }
      }
      for (const sheet of document.styleSheets) strip(sheet)
      /* eslint-enable no-undef */
    })
    for (const width of [320, 640, 1023, 1024]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await headerProblems(page), `${width}px`).toEqual([])
    }
  })
}

const headerBottom = (page) => page.locator('.lp-header').evaluate((el) => el.getBoundingClientRect().bottom)

// The target is on screen and not under the sticky header.
async function expectBelowHeader(page, target) {
  await expect(async () => {
    const box = await target.boundingBox()
    expect(box.y).toBeGreaterThanOrEqual(await headerBottom(page))
    expect(box.y).toBeLessThan(page.viewportSize().height / 2)
  }).toPass({ timeout: 3000 })
}

// How much of the header stays on screen once the page is scrolled.
const stuckHeight = async (page) => {
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }))
  return headerBottom(page)
}

for (const lang of ['he', 'en']) {
  for (const signedIn of [false, true]) {
    test(`only one row of the header stays on screen below 1024px (${lang}, signed ${signedIn ? 'in' : 'out'})`, async ({
      page,
    }) => {
      await openAs(page, '/b/b1', lang, signedIn)
      const c = controls(page, lang)
      for (const width of [320, 360, 412, 768, 1023]) {
        await page.setViewportSize({ width, height: 700 })
        await fontsReady(page)
        expect(await stuckHeight(page), `${width}px`).toBeLessThanOrEqual(66)
        // What stays is the row with the name and "play now".
        await expect(c.banner.locator('a.lp-cta')).toBeInViewport({ ratio: 1 })
        await expect(c.toggle).not.toBeInViewport()
      }
    })
  }
}

test('keyboard focus in a scrolled header brings the whole header back (360px)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await stubBoards(page, 12)
  await page.goto('/play')
  await expectSignedOut(page)
  await expect(page.getByRole('main').getByText('לוח', { exact: true })).toHaveCount(12)
  const { toggle, signIn } = controls(page)
  await page.getByRole('main').getByRole('link').first().focus()
  await stuckHeight(page)
  // Back from the first board link into the header.
  await page.keyboard.press('Shift+Tab')
  await expect(signIn).toBeFocused()
  await expect(signIn).toBeInViewport({ ratio: 1 })
  await expect(toggle).toBeInViewport({ ratio: 1 })
})

test.describe('the sticky header does not cover what the page jumps to', () => {
  // No smooth scrolling to wait for.
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }))

  for (const lang of ['he', 'en']) {
    for (const path of PAGES) {
      test(`skip link: ${path} (${lang}, 320px)`, async ({ page }) => {
        await setLang(page, lang)
        await page.setViewportSize({ width: 320, height: 640 })
        await stubBoards(page)
        await page.goto(path)
        await expectSignedOut(page, lang)
        await expectContentShown(page, path)
        await page.keyboard.press('Tab')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(/#main$/)
        await expectBelowHeader(page, page.locator(path === '/' ? 'main h1' : 'main .lp-eyebrow').first())
      })
    }
  }

  test('Shift+Tab never puts the focused element under the header (320px)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await stubBoards(page, 12)
    await page.goto('/play')
    await expectSignedOut(page)
    await page.getByRole('contentinfo').getByRole('link').last().focus()
    const covered = []
    let inHeader = false
    for (let i = 0; i < 40 && !inHeader; i++) {
      await page.keyboard.press('Shift+Tab')
      const at = await page.evaluate(() => {
        /* eslint-disable no-undef -- the callback runs in the browser */
        const el = document.activeElement
        const header = document.querySelector('.lp-header')
        const top = el.getBoundingClientRect().top
        return {
          inHeader: header.contains(el),
          top,
          under: header.getBoundingClientRect().bottom,
          text: el.textContent,
        }
        /* eslint-enable no-undef */
      })
      inHeader = at.inHeader
      if (!inHeader && at.top < at.under) covered.push(`${at.text} at ${Math.round(at.top)}`)
    }
    expect(inHeader).toBe(true)
    expect(covered).toEqual([])
  })

  test('focusing the header controls does not scroll the page (320px)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await stubBoards(page, 12)
    await page.goto('/play')
    await expectSignedOut(page)
    await expect(page.getByRole('main').getByText('לוח', { exact: true })).toHaveCount(12)
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    const scrollY = () => page.evaluate(() => window.scrollY)
    // Late layout shifts (the page grows a few px after load) would otherwise nudge the scroll position
    // through scroll anchoring, and the page scrolls smoothly (landing.css): neither is what this test guards.
    await page.addStyleTag({ content: ':root { overflow-anchor: none; scroll-behavior: auto !important; }' })
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    await page.evaluate(() => window.scrollTo(0, 400))
    const c = controls(page)
    await c.toggle.focus()
    expect(await scrollY()).toBe(400)
    await page.keyboard.press('Tab')
    await expect(c.signIn).toBeFocused()
    expect(await scrollY()).toBe(400)
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await scrollY()).toBe(400)
  })
})

for (const path of [GAME, '/author/local']) {
  test(`no room is kept for the header where it has no account control or scrolls away: ${path}`, async ({ page }) => {
    await fakeSignIn(page)
    await stubSolver(page)
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('html')).toHaveCSS('scroll-padding-top', 'auto')
    await expect(page.locator('main')).toHaveCSS('scroll-margin-top', '0px')
  })
}

for (const path of ['/privacy', '/contact', '/no-such-page']) {
  test(`the account controls work on ${path}`, async ({ page }) => {
    await fakeSignIn(page)
    await stubBoards(page)
    await page.goto(path)
    await expectSignedIn(page)
    await expect(controls(page).mine).toHaveAttribute('href', '/me')
    await controls(page).signOut.click()
    await expectSignedOut(page)
  })
}

for (const [width, height] of [
  [320, 3000],
  [1280, 1500],
]) {
  test(`the editor fills exactly the first screen under its header (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeSignIn(page)
    await stubBoards(page)
    await page.goto('/author/local')
    await expectSignedIn(page)
    await expect(page.getByRole('grid')).toBeVisible()
    const editor = await page.locator('.au-editor').boundingBox()
    expect(Math.abs(editor.y + editor.height - height)).toBeLessThanOrEqual(1)
  })
}

// The header's "play now" (not on the home page) leads to /play, where it is not shown: nothing may slide under a second click (#298).
for (const lang of ['he', 'en']) {
  for (const width of [320, 640, 1280]) {
    test(`double-clicking "play now" leaves the player signed in (${lang}, ${width}px)`, async ({ page }) => {
      let signOuts = 0
      await page.setViewportSize({ width, height: 800 })
      await openAs(page, '/b/b1', lang, true)
      page.on('request', (request) => request.url().includes('/auth/v1/logout') && signOuts++)
      // A draft with unsaved edits, so that "Sign out" would warn rather than leave.
      await page.evaluate(() => localStorage.setItem('author:draft:x', JSON.stringify({ draft: {}, dirty: true })))
      await fontsReady(page)
      const { banner, mine, signOut, toggle } = controls(page, lang)
      const boxes = () => Promise.all([mine, signOut, toggle].map((c) => c.boundingBox()))
      const before = await boxes()

      const cta = await banner.locator('a.lp-cta').boundingBox()
      const [x, y] = [cta.x + cta.width / 2, cta.y + cta.height / 2]
      // Two clicks with the next page drawn between them: `dblclick` sends the second before it is.
      await page.mouse.click(x, y)
      await expect(page).toHaveURL(`${ORIGIN}/play`)
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
      // The pointer is already there: one more press, counted as the second of a pair.
      await page.mouse.down({ clickCount: 2 })
      await page.mouse.up({ clickCount: 2 })

      await expectSignedIn(page, lang)
      await expect(banner.getByRole('alert')).toHaveCount(0)
      expect(signOuts).toBe(0)
      await expect(page.locator('.lp-page')).toHaveAttribute('lang', lang)
      const after = await boxes()
      after.forEach((box, i) => {
        expect(Math.abs(box.x - before[i].x)).toBeLessThanOrEqual(1)
        expect(Math.abs(box.y - before[i].y)).toBeLessThanOrEqual(1)
      })
    })
  }
}

test('sign-out from the header moves focus to the sign-in button', async ({ page }) => {
  await fakeSignIn(page)
  await stubBoards(page)
  await page.goto('/play')
  await controls(page).signOut.focus()
  await page.keyboard.press('Enter')
  await expect(controls(page).signIn).toBeFocused()
})

test('a signed-out load does not take focus', async ({ page }) => {
  await stubBoards(page)
  await page.goto('/play')
  await expectSignedOut(page)
  await expect(page.locator('body')).toBeFocused()
})

test('a session that ends in another tab does not take focus', async ({ page, context }) => {
  await fakeSignIn(page)
  await stubBoards(page)
  await page.goto('/play')
  // Focus is on the button that is about to disappear, but it was not pressed.
  await controls(page).signOut.focus()
  const other = await context.newPage()
  await setLang(other, 'en')
  await stubBoards(other)
  await other.goto('/play')
  await controls(other).signOut.click()
  await expectSignedOut(page)
  await expect(page.locator('body')).toBeFocused()
})

for (const signedIn of [false, true]) {
  test(`the game page has no sign-in UI (signed ${signedIn ? 'in' : 'out'})`, async ({ page }) => {
    if (signedIn) await fakeSignIn(page)
    await stubSolver(page)
    await page.goto(GAME)
    await expect(page.getByRole('button', { name: 'כוכב יום' })).toBeVisible()
    await expect(page.getByRole('button', { name: TEXT.en.signIn })).toHaveCount(0)
    await expect(page.getByRole('button', { name: TEXT.en.signOut })).toHaveCount(0)
    await expect(page.locator('a[href="/me"]')).toHaveCount(0)
  })
}

test('a signed-in player can type', async ({ page }) => {
  await fakeSignIn(page)
  await stubSolver(page)
  await page.goto(GAME)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  const write = page.waitForRequest((r) => r.url().includes('/rpc/set_cell') && r.method() === 'POST')
  await page.keyboard.type('ש')
  const headers = await (await write).allHeaders()
  expect(headers.authorization).toBe(`Bearer ${fakeSession().access_token}`)
  await expect(page.locator('.sv-letter')).toHaveText('ש')
})

test('a sign-out that fails keeps the session and says so', async ({ page }) => {
  // supabase-js retries the refresh for about half a minute before giving up; the clock skips that.
  await page.clock.install()
  await fakeSignIn(page)
  await stubBoards(page)
  await page.goto('/play')
  await expectSignedIn(page)
  // The token has expired since the page loaded, and the network is gone.
  await page.route('**/auth/v1/token*', (route) => route.abort())
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify(fakeSession({ expired: true }))]
  )
  await controls(page).signOut.click()
  const alert = page.getByRole('banner').getByRole('alert')
  await expect(async () => {
    await page.clock.runFor(5000)
    await expect(alert).toHaveText("We couldn't sign you out. Try again.", { timeout: 100 })
  }).toPass()
  await expectSignedIn(page)
})

// The name and the header links read in full: the name is not cut with an ellipsis, and no link breaks over two lines.
const headerTextProblems = (page) =>
  page.evaluate(async () => {
    /* eslint-disable no-undef -- the callback runs in the browser */
    await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))
    const problems = []
    const name = document.querySelector('.lp-logo__name')
    if (name && (name.scrollWidth > name.clientWidth + 1 || name.getBoundingClientRect().height > 50))
      problems.push(
        `the name is cut off or takes more than two lines: ${Math.round(name.getBoundingClientRect().width)}x${Math.round(name.getBoundingClientRect().height)}`
      )
    for (const link of document.querySelectorAll('.lp-nav__link')) {
      const lines = link.getClientRects().length
      const line = parseFloat(getComputedStyle(link).lineHeight) || link.getBoundingClientRect().height
      if (lines > 1 || link.getBoundingClientRect().height > Math.max(44, line * 1.5))
        problems.push(`wraps: ${link.textContent}`)
    }
    return problems
    /* eslint-enable no-undef */
  })

for (const lang of ['he', 'en']) {
  for (const path of ['/', '/me/boards']) {
    test(`signed in: the name and links stay whole from 390 to 1440px (${path}, ${lang})`, async ({ page }) => {
      await openAs(page, path, lang, true)
      for (const width of [390, 651, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        expect(await headerTextProblems(page), `${width}px`).toEqual([])
        expect(await headerProblems(page), `${width}px`).toEqual([])
      }
    })
  }
}

// The name reads on one line, whole: with the placeholder, the longest name there will be, on every width (#369).
for (const lang of ['he', 'en']) {
  for (const signedIn of [false, true]) {
    test(`the name in the header is whole from 320px (${lang}, signed ${signedIn ? 'in' : 'out'})`, async ({
      page,
    }) => {
      await openAs(page, '/', lang, signedIn)
      for (const width of [320, 360, 379, 380, 393, 412, 640, 768, 1023, 1024, 1280]) {
        await page.setViewportSize({ width, height: 700 })
        await fontsReady(page)
        const name = await page.locator('.lp-logo__name').evaluate((el) => ({
          // eslint-disable-next-line no-undef -- the callback runs in the browser
          lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
          clipped: el.scrollWidth > el.clientWidth + 1,
        }))
        expect(name, `${width}px`).toEqual({ lines: 1, clipped: false })
      }
    })
  }
}

// Below 1024px the control is above "play now": what it says must not cover it, or stay stuck to the screen (#368).
for (const lang of ['he', 'en']) {
  test(`header messages leave "play now" free (${lang}, 320px)`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await setLang(page, lang)
    await stubBoards(page, 12)
    const clear = async () => {
      const alert = page.getByRole('banner').getByRole('alert')
      await expect(alert).toBeVisible()
      const message = await alert.boundingBox()
      const cta = await page.getByRole('banner').locator('a.lp-cta').boundingBox()
      expect(message.y + message.height).toBeLessThanOrEqual(cta.y)
      await expect(page.locator('.lp-header')).toHaveCSS('position', 'static')
    }
    await page.goto('/b/b1?error=access_denied')
    await clear()

    await fakeSignIn(page)
    await page.goto('/b/b1')
    await expectSignedIn(page, lang)
    await page.evaluate(() => localStorage.setItem('author:draft:x', JSON.stringify({ draft: {}, dirty: true })))
    await controls(page, lang).signOut.click()
    await clear()
    await expectAccessible(page)
  })
}

// The home page's header: the name, the language switch, the account control and the last game, without "play now".
for (const lang of ['he', 'en']) {
  for (const signedIn of [false, true]) {
    test(`the home header holds the last game and fits (${lang}, signed ${signedIn ? 'in' : 'out'})`, async ({
      page,
    }) => {
      const game = { boardId: 'b1', sessionId: SID, title: 'לוח' }
      await page.addInitScript((v) => localStorage.setItem('solver:last-game:v1', v), JSON.stringify(game))
      await openAs(page, '/', lang, signedIn)
      const { banner } = controls(page, lang)
      const last = banner.getByRole('link', { name: lang === 'he' ? 'המשחק האחרון שלי' : 'My last game' })
      await expect(last).toHaveAttribute('href', GAME)
      await expect(banner.locator('a.lp-cta, a[href="#how"], a[href="#faq"]')).toHaveCount(0)
      for (const width of [320, 360, 390, 640, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        await fontsReady(page)
        await expect(last).toBeVisible()
        expect((await last.boundingBox()).height, `${width}px`).toBeGreaterThanOrEqual(44)
        expect(await headerProblems(page), `${width}px`).toEqual([])
        expect(await headerTextProblems(page), `${width}px`).toEqual([])
      }
    })
  }
}

test('without a last game the home header has no link to one', async ({ page }) => {
  await stubBoards(page)
  await page.goto('/')
  await expectSignedOut(page)
  await expect(page.getByRole('banner').getByRole('link')).toHaveCount(1) // the logo
})
