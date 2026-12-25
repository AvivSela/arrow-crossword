import { test, expect } from '@playwright/test'
import { SID, session, stubSolver } from './helpers/solver.js'

/* global document, Image, OffscreenCanvas -- the callbacks of page.evaluate run in the browser */

// One case per clue cell. Alone: every entry direction (clue to first answer cell), straight or turning either
// way. In pairs the cell is split, which moves arrows off the middle of their edge: side by side for two
// arrows on one top or bottom edge, stacked otherwise.
const STEP = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }
const SINGLES = Object.keys(STEP).flatMap((entry) =>
  Object.keys(STEP)
    .filter((next) => next === entry || STEP[next].some((v, i) => Math.abs(v) !== Math.abs(STEP[entry][i])))
    .map((next) => [[entry, next]])
)
const SPLITS = ['up', 'down'].flatMap((v) => [
  [
    [v, 'left'],
    [v, 'right'],
  ],
  ...['left', 'right'].flatMap((h) =>
    [h, 'up', 'down'].map((next) => [
      [v, v],
      [h, next],
    ])
  ),
])
const CASES = [...SINGLES, ...SPLITS]
const BLOCK = 5
const PER_ROW = 6

const placements = CASES.flatMap((arrows, i) => {
  const clue = { r: Math.floor(i / PER_ROW) * BLOCK + 2, c: (i % PER_ROW) * BLOCK + 2 }
  return arrows.map(([entry, next], j) => {
    const first = { r: clue.r + STEP[entry][0], c: clue.c + STEP[entry][1] }
    const second = { r: first.r + STEP[next][0], c: first.c + STEP[next][1] }
    return {
      id: `p${i}-${j}`,
      clueCellPos: clue,
      path: [first, second],
      snapshot: { clue: 'רמז', answer: 'אב', length: 2 },
    }
  })
})
const rows = Math.ceil(CASES.length / PER_ROW) * BLOCK
const cols = PER_ROW * BLOCK
const board = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows,
  cols,
  cells: Array.from({ length: rows }, () => Array(cols).fill({ role: 'open' })),
  placements,
}
const lettersIn = (which) => Object.fromEntries(which.map((p) => [`${p.path[0].r},${p.path[0].c}`, 'ל']))

// Pixels both the arrows and the letters paint, or paint right next to each other.
async function touching(page) {
  const grid = page.locator('.sv-grid')
  const shot = async (css) => (await grid.screenshot({ style: css })).toString('base64')
  const noArrows = '.sv-grid svg { visibility: hidden !important }'
  const noLetters = '.sv-letter, .sv-pencil { display: none !important }'
  const shots = [await shot(noArrows + noLetters), await shot(noLetters), await shot(noArrows)]
  return page.evaluate(async (pngs) => {
    const [blank, arrows, letters] = await Promise.all(
      pngs.map(async (png) => {
        const img = new Image()
        img.src = `data:image/png;base64,${png}`
        await img.decode()
        const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, img.width, img.height)
      })
    )
    const { width } = blank
    // Only darker than the blank board: repainting can leave a stray pale pixel behind.
    const inked = (image, i) => [0, 1, 2].reduce((sum, k) => sum + blank.data[i + k] - image.data[i + k], 0) > 96
    let count = 0
    for (let i = 0; i < blank.data.length; i += 4) {
      if (!inked(letters, i)) continue
      if ([0, -4, 4, -4 * width, 4 * width].some((d) => inked(arrows, i + d))) count++
    }
    return count
  }, shots)
}

for (const kind of ['filled_cells', 'pencil_cells']) {
  test(`no arrow touches a letter at any cell size (${kind})`, async ({ page }) => {
    test.slow()
    await stubSolver(page)
    await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: board }))
    await page.route('**/rest/v1/rpc/get_session', (route) =>
      route.fulfill({ json: [{ ...session, [kind]: lettersIn(placements) }] })
    )
    await page.setViewportSize({ width: 3300, height: 2800 })
    await page.goto(`/b/b1/s#${SID}`)
    const letters = page.locator('.sv-letter, .sv-pencil')
    await expect(letters).toHaveCount(Object.keys(lettersIn(placements)).length)
    await page.evaluate(() => document.fonts.ready)
    const found = []
    // From a many-column board fitted on a phone to the largest zoom level.
    for (const cell of [24, 29, 44, 104]) {
      await page.locator('.sv-frame').evaluate((el, width) => (el.style.width = `${width}px`), cell * cols + cols + 7)
      // The tallest letter, the deepest and the widest.
      for (const letter of ['ל', 'ק', 'ש']) {
        await letters.evaluateAll((els, l) => els.forEach((el) => (el.textContent = l)), letter)
        const pixels = await touching(page)
        if (pixels) found.push(`${cell}px ${letter}: ${pixels}`)
      }
    }
    expect(found).toEqual([])
  })
}
