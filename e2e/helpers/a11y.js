import { expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

export const setLang = (page, lang) => page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)

// The page as it is now, on a 320px phone: nothing sticks out sideways, and axe finds nothing.
// .lp-page clips overflow, so element boxes are checked too; the editor grid scrolls inside its own box.
export async function expectAccessible(page) {
  await page.setViewportSize({ width: 320, height: 700 })
  const sticking = await page.evaluate(() => {
    /* eslint-disable no-undef -- the callback runs in the browser */
    const wide = [...document.querySelectorAll('.lp-page *')].filter((el) => {
      if (el.parentElement.closest('.au-gridscroll')) return false
      const box = el.getBoundingClientRect()
      return box.width > 0 && (box.left < -1 || box.right > window.innerWidth + 1)
    })
    const scroll = document.documentElement.scrollWidth - window.innerWidth
    return [...(scroll > 0 ? [`page scrolls ${scroll}px`] : []), ...wide.map((el) => `${el.tagName} ${el.className}`)]
    /* eslint-enable no-undef */
  })
  expect(sticking).toEqual([])
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}
