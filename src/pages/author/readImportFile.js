// @ts-check
// A file chosen for import, as the preview shows it. Nothing is saved.

import { imageSrc } from '../../boardImages'
import { checkClueInput } from '../../clueBankRules'
import { bankPairs, cleanTitle, parseIpuz } from '../../ipuz'

const MAX_FILE_BYTES = 1024 * 1024

/** @param {File} file */
export async function readImportFile(file) {
  if (file.size > MAX_FILE_BYTES) return { error: { key: 'ipuzTooBig' } }
  let text
  try {
    text = await file.text()
  } catch {
    return { error: { key: 'fileUnreadable' } }
  }
  const { draft, leftOut, error } = parseIpuz(text, { imageSrc })
  if (error) return { error }
  // Clues whose picture was left out are reported on their own.
  const noPicture = new Set(leftOut.pictures)
  return {
    title: draft.title ?? cleanTitle(file.name.replace(/\.[^.]*$/, '')),
    draft,
    leftOut,
    bankCount: bankPairs(draft.placements, leftOut.pictures).length,
    pendingCount: draft.placements.filter((p, i) => !noPicture.has(i + 1) && checkClueInput(p.snapshot).error).length,
  }
}
