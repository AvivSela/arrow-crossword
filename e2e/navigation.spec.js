// Moving between pages: code that fails to load, the scroll position, and a "Start" that resolves late.
import { test, expect } from '@playwright/test'
import { CORS, gate, stubSupabase } from './helpers/auth.js'

const BOARD = { id: 'b1', title: 'לוח בדיקה', rows: 4, cols: 4 }
const FAILED = 'לא הצלחנו לטעון את הדף.'

const heading = (page) => page.getByRole('heading', { level: 1 })
const footerLink = (page, name) => page.getByRole('contentinfo').getByRole('link', { name })

test.beforeEach(async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: [BOARD] }) })
})

test('a page whose code cannot be loaded says so, and the other pages still work', async ({ page }) => {
  await page.route('**/pages/LegalPage.jsx*', (route) => route.abort())
  await page.goto('/')
  await footerLink(page, 'מדיניות פרטיות').click()
  await expect(page.getByRole('heading', { name: FAILED })).toBeVisible()
  await footerLink(page, 'יצירת קשר').click()
  await expect(heading(page)).toHaveText('יצירת קשר')
  await page.goBack()
  await expect(page.getByRole('heading', { name: FAILED })).toBeVisible()
  await page.goBack()
  await expect(heading(page)).toHaveText('פותרים תשבץ. ביחד.')
})

for (const [path, code] of [
  ['/b/b1/s#11111111-1111-4111-8111-111111111111', '**/src/SessionPage.jsx*'],
  ['/admin', '**/pages/admin/AdminPage.jsx*'],
  ['/author/x', '**/pages/author/AuthorRoutes.jsx*'],
]) {
  test(`${path} with code that cannot be loaded is not left blank`, async ({ page }) => {
    await page.route(code, (route) => route.abort())
    await page.goto(path)
    await expect(page.getByRole('heading', { name: FAILED })).toBeVisible()
    await expect(page.getByRole('button', { name: 'נסו שוב' })).toBeVisible()
  })
}

test('the title names the page and the site, and follows the route and the language', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page).toHaveTitle('מדיניות פרטיות – {{GAME_NAME}}')
  await footerLink(page, 'תנאי שימוש').click()
  await expect(page).toHaveTitle('תנאי שימוש – {{GAME_NAME}}')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page).toHaveTitle('Terms of use – {{GAME_NAME_EN}}')
  await page.goto('/b/b1')
  await expect(page).toHaveTitle('לוח בדיקה – {{GAME_NAME_EN}}')
  await page.goto('/no-such-page')
  await expect(page).toHaveTitle(/^.+ – \{\{GAME_NAME_EN\}\}$/)
})

test('a link opens the next page at its top', async ({ page }) => {
  await page.goto('/privacy')
  await expect(heading(page)).toHaveText('מדיניות פרטיות')
  await footerLink(page, 'תנאי שימוש').click()
  await expect(heading(page)).toHaveText('תנאי שימוש')
  await expect(heading(page)).toBeInViewport()
  expect(await page.evaluate('window.scrollY')).toBe(0)
})

test('a "Start" that resolves after the visitor left does not pull them into the game', async ({ page }) => {
  const insert = gate((route) => route.fulfill({ status: 201, headers: CORS }))
  await page.route('**/rest/v1/solver_sessions*', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : insert.handler(route)
  )
  await page.goto('/b/b1')
  await page.getByRole('button', { name: 'התחילו משחק חדש' }).click()
  await insert.asked
  await page.getByRole('link', { name: 'חזרה לתשבצים' }).click()
  await expect(page).toHaveURL(/\/play$/)
  // The URL changes before React has removed the board page; only then has the visitor really left.
  await expect(page.getByRole('link', { name: 'חזרה לתשבצים' })).toHaveCount(0)
  const answered = page.waitForResponse('**/rest/v1/solver_sessions*')
  insert.release()
  await (await answered).finished()
  // Time for the app to act on the reply: there is nothing on screen to wait for when it rightly does nothing.
  await page.evaluate('new Promise((done) => setTimeout(done, 200))')
  await expect(page).toHaveURL(/\/play$/)
})
