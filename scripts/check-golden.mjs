// Cross-platform version of `node scripts/author-golden.mjs | diff - scripts/author-golden.expected.txt`
// (npm scripts run under cmd on Windows, where `diff` is missing). Exits 1 on any difference.
//
//   node scripts/check-golden.mjs

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const norm = (s) => s.replace(/\r\n/g, '\n')
const actual = norm(execFileSync(process.execPath, ['scripts/author-golden.mjs'], { encoding: 'utf8' }))
const expected = norm(readFileSync('scripts/author-golden.expected.txt', 'utf8'))

if (actual !== expected) {
  console.error('check-golden: FAIL, author-golden output differs from author-golden.expected.txt')
  process.exit(1)
}
console.log('check-golden: ok')
