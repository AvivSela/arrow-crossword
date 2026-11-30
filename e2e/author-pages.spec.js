// Every author page in both languages: it sits in the site frame, reads in the chosen language,
// passes axe and fits a 320px phone.

import { test, expect } from '@playwright/test'
import { stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const DIR = { he: 'rtl', en: 'ltr' }

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test.describe(lang, () => {
    test.beforeEach(({ page }) => setLang(page, lang))

    async function expectFrame(page, heading) {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
      await expect(page.locator('html')).toHaveAttribute('dir', DIR[lang])
      await expect(page.getByRole('banner')).toBeVisible()
      await expect(page.getByRole('contentinfo')).toBeAttached()
      await expect(page.getByRole('banner').getByRole('link', { name: text('שחקו עכשיו', 'Play now') })).toHaveCount(0)
      await expectAccessible(page)
    }

    test('sign-in screen', async ({ page }) => {
      await stubSupabase(page)
      await page.goto('/author')
      await expectFrame(page, text('כדי לערוך לוחות צריך להתחבר.', 'Sign in to author boards.'))
      await expect(page.getByRole('button', { name: text('התחברות עם Google', 'Sign in with Google') })).toBeVisible()
    })
  })
}

test('the language toggle translates an author page', async ({ page }) => {
  await stubSupabase(page)
  await page.goto('/author')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})
