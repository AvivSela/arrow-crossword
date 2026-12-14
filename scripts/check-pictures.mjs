// Lists the files in the `board-images` bucket that are not still WebP or JPEG pictures (docs/guides/pictures.md).
//
//   VITE_SUPABASE_URL=... node scripts/check-pictures.mjs names.txt
//
// names.txt holds one object name per line, as the guide's query returns them. It reads public URLs only, with no
// key. Exits 1 if any file has a problem or cannot be read.

import { readFileSync } from 'node:fs'
import { pictureProblem } from '../src/pictureCheck.js'

const MESSAGES = { animated: 'animated', type: 'not a WebP or JPEG picture' }

const base = process.env.VITE_SUPABASE_URL
const file = process.argv[2]
if (!base || !file) {
  console.error('usage: VITE_SUPABASE_URL=... node scripts/check-pictures.mjs <names.txt>')
  process.exit(2)
}

// A CSV export quotes each name and starts with the column's title.
const names = readFileSync(file, 'utf8')
  .split('\n')
  .map((line) => line.trim().replace(/^"(.*)"$/, '$1'))
  .filter((line) => line && line !== 'name')

if (names.length === 0) {
  console.error(`no names in ${file}: nothing was checked`)
  process.exit(2)
}

async function check(name) {
  const path = name.split('/').map(encodeURIComponent).join('/')
  try {
    const response = await fetch(new URL(`/storage/v1/object/public/board-images/${path}`, base))
    if (!response.ok) return `could not be read (${response.status})`
    return MESSAGES[pictureProblem(new Uint8Array(await response.arrayBuffer()))]
  } catch (e) {
    return `could not be read (${e.message})`
  }
}

let failed = 0
for (const name of names) {
  const problem = await check(name)
  if (!problem) continue
  console.log(`${name}: ${problem}`)
  failed++
}
console.log(`${names.length} checked, ${failed} with a problem`)
if (failed) process.exit(1)
