import { test, expect } from '@playwright/test'
import { SID, stubSolver } from './helpers/solver.js'

async function typeOneLetter(page) {
  await page.locator('.sv-grid > div').nth(2).click()
  await page.keyboard.type('ש')
}

test('a failed set_cell shows a message instead of failing silently', async ({ page }) => {
  await stubSolver(page, { setCellStatus: 400 })
  await page.goto(`/b/b1/s/${SID}`)
  await typeOneLetter(page)
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לשמור')
})

test('no message when set_cell succeeds', async ({ page }) => {
  await stubSolver(page, { setCellStatus: 200 })
  await page.goto(`/b/b1/s/${SID}`)
  await typeOneLetter(page)
  await page.waitForTimeout(500)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
