// @ts-check
// Saving text the browser holds as a file.

import { hasVisibleText } from '../../clueBankRules'
import { cleanTitle } from '../../ipuz'

// Safari can cancel a download whose URL is revoked straight after the click.
const REVOKE_DELAY = 40_000

/** @param {string} filename @param {string} text @param {string} type */
export function downloadText(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY)
}

/** The name of a board's ipuz file: its title without what file systems refuse. @param {string} title */
export function ipuzFileName(title) {
  const name = cleanTitle(title)
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/^[.\s]+|[.\s]+$/g, '')
  return `${hasVisibleText(name) ? name : 'board'}.ipuz`
}
