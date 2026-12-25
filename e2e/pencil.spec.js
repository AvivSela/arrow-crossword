import { test, expect } from '@playwright/test'
import { SID, session, stubSolver } from './helpers/solver.js'

/* global getComputedStyle -- the callback of evaluate runs in the browser */

// Big enough to read in a phone's cells, and still not a pen letter.
test('a pencil letter is large, centred and unlike a pen letter', async ({ page }) => {
  await stubSolver(page)
  await page.route('**/rest/v1/rpc/get_session', (route) =>
    route.fulfill({ json: [{ ...session, filled_cells: { '0,1': 'ש' }, pencil_cells: { '0,2': 'ש' } }] })
  )
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto(`/b/b1/s#${SID}`)

  const style = (el) => {
    const { fontSize, fontWeight, color } = getComputedStyle(el)
    return { size: parseFloat(fontSize), weight: Number(fontWeight), color }
  }
  const pen = await page.locator('.sv-letter').evaluate(style)
  const pencil = await page.locator('.sv-pencil').evaluate(style)
  expect(pencil.size / pen.size).toBeCloseTo(0.8, 2)
  expect(pencil.weight).toBeLessThan(pen.weight)
  expect(pencil.color).not.toBe(pen.color)

  // The text itself, not its box, sits in the middle of the cell and below its centre.
  const off = await page.locator('.sv-pencil').evaluate((el) => {
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    const text = range.getBoundingClientRect()
    const cell = el.parentElement.getBoundingClientRect()
    return {
      x: text.x + text.width / 2 - (cell.x + cell.width / 2),
      y: text.y + text.height / 2 - (cell.y + cell.height / 2),
    }
  })
  expect(Math.abs(off.x)).toBeLessThan(1)
  expect(off.y).toBeGreaterThan(0)
})
